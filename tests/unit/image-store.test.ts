import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { imagePath, saveHandoutImage, saveImage } from '../../src/main/image-store';

const RED = { r: 255, g: 0, b: 0 };
const plain = (width: number, height: number): Sharp =>
  sharp({ create: { width, height, channels: 3, background: RED } });

const redCircle = (side: number): Promise<Buffer> =>
  sharp(
    Buffer.from(
      `<svg width="${side}" height="${side}"><circle cx="50%" cy="50%" r="50%" fill="red"/></svg>`,
    ),
  )
    .png()
    .toBuffer();

describe('image store', () => {
  let directory = '';

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'maptool-lite-images-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true });
  });

  const stored = async (data: Uint8Array): Promise<Sharp> =>
    sharp(await readFile(imagePath(directory, await saveImage(directory, data))));

  test('a transparent PNG becomes a small WebP that is still transparent', async () => {
    const image = await stored(await redCircle(800));
    expect(await image.metadata()).toMatchObject({
      format: 'webp',
      width: 512,
      height: 512,
      hasAlpha: true,
    });
    const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number): readonly number[] => {
      const start = (y * info.width + x) * info.channels;
      return [...data.subarray(start, start + info.channels)];
    };
    expect(pixel(0, 0)[3]).toBe(0);
    const [red = 0, green = 255, , alpha] = pixel(256, 256);
    expect(red).toBeGreaterThan(240);
    expect(green).toBeLessThan(15);
    expect(alpha).toBe(255);
  });

  test('a photo stored sideways is saved upright and without its metadata', async () => {
    // Red on the left half; orientation 6 turns the left side to the top.
    const photo = await sharp({
      create: { width: 600, height: 300, channels: 3, background: { r: 0, g: 0, b: 255 } },
    })
      .composite([{ input: await plain(300, 300).png().toBuffer(), left: 0, top: 0 }])
      .withExif({ IFD0: { Copyright: 'Secret place' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect((await sharp(photo).metadata()).exif).toBeDefined();

    const image = await stored(photo);
    const metadata = await image.metadata();
    expect(metadata).toMatchObject({ width: 256, height: 512 });
    expect(metadata.exif).toBeUndefined();
    expect(metadata.orientation).toBeUndefined();
    const { data } = await image.raw().toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(240);
    expect(data.at(-1)).toBeGreaterThan(240);
  });

  test('a picture to show keeps enough detail to fill a screen', async () => {
    const result = await saveHandoutImage(directory, await plain(3000, 1500).jpeg().toBuffer());
    if (result.status !== 'stored') throw new Error(`Not stored: ${result.reason}`);
    const image = sharp(await readFile(imagePath(directory, result.imageId)));
    expect(await image.metadata()).toMatchObject({ format: 'webp', width: 2048, height: 1024 });
  });

  test('says why a picture to show was not stored', async () => {
    expect(await saveHandoutImage(directory, Buffer.from('not an image'))).toEqual({
      status: 'failed',
      reason: 'unsupported',
    });
    expect(await saveHandoutImage(directory, new Uint8Array(10 * 1024 ** 2 + 1))).toEqual({
      status: 'failed',
      reason: 'tooLarge',
    });
    const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const file = join(directory, 'file');
    await writeFile(file, '');
    expect(await saveHandoutImage(file, await plain(9, 9).png().toBuffer())).toEqual({
      status: 'failed',
      reason: 'unknown',
    });
    expect(report).toHaveBeenCalledOnce();
    report.mockRestore();
  });

  test('a small picture is not enlarged', async () => {
    const image = await stored(await plain(40, 30).webp().toBuffer());
    expect(await image.metadata()).toMatchObject({ width: 40, height: 30 });
  });

  test('only the first frame of an animation is kept', async () => {
    const frames = await Promise.all(
      ['red', 'blue'].map((background) =>
        sharp({ create: { width: 60, height: 60, channels: 3, background } })
          .png()
          .toBuffer(),
      ),
    );
    const animation = await sharp(frames, { join: { animated: true } })
      .webp()
      .toBuffer();
    expect((await sharp(animation).metadata()).pages).toBe(2);

    const image = await stored(animation);
    const metadata = await image.metadata();
    expect(metadata).toMatchObject({ width: 60, height: 60 });
    expect(metadata.pages ?? 1).toBe(1);
    expect((await image.raw().toBuffer())[0]).toBeGreaterThan(240);
  });

  test('rejects what is not a PNG, JPEG or WebP picture and writes nothing', async () => {
    const png = await redCircle(300);
    const rejected: readonly Uint8Array[] = [
      new Uint8Array(),
      Buffer.from('not an image'),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'),
      await plain(20, 20).gif().toBuffer(),
      await plain(20, 20).tiff().toBuffer(),
      png.subarray(0, 8),
      png.subarray(0, png.length / 2),
    ];
    for (const data of rejected) {
      await expect(saveImage(directory, data)).rejects.toMatchObject({ reason: 'unsupported' });
    }
    expect(await readdir(directory)).toEqual([]);
  });

  test('rejects too many bytes and too many pixels', async () => {
    const bytes = new Uint8Array(10 * 1024 ** 2 + 1);
    await expect(saveImage(directory, bytes)).rejects.toMatchObject({ reason: 'tooLarge' });
    const pixels = await plain(8001, 5000).png().toBuffer();
    await expect(saveImage(directory, pixels)).rejects.toMatchObject({ reason: 'tooLarge' });
    expect(await readdir(directory)).toEqual([]);
  });

  test('the same picture is stored once, one after another or at the same time', async () => {
    const data = await redCircle(300);
    const parallel = await Promise.all(Array.from({ length: 8 }, () => saveImage(directory, data)));
    const ids = new Set([...parallel, await saveImage(directory, data)]);
    expect(ids.size).toBe(1);
    const [id = ''] = ids;
    expect(await readdir(directory)).toEqual([`${id}.webp`]);
    const file = await readFile(imagePath(directory, id));
    expect(createHash('sha256').update(file).digest('hex')).toBe(id);
  });

  test('a file cut short by a power failure is repaired by the next save', async () => {
    const data = await redCircle(300);
    const id = await saveImage(directory, data);
    await writeFile(imagePath(directory, id), '');
    await saveImage(directory, data);
    expect((await readFile(imagePath(directory, id))).length).toBeGreaterThan(0);
  });

  test.each(['../settings', '', 'a'.repeat(63), `${'a'.repeat(64)}/..`])(
    'refuses "%s" as an id',
    (id) => {
      expect(() => imagePath(directory, id)).toThrow();
    },
  );
});
