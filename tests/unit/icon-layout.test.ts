import { describe, expect, it } from 'vitest';
import { layOutIcons } from '../../src/renderer/src/view/icon-layout';

describe('layOutIcons', () => {
  it('puts a few icons into one row', () => {
    expect(layOutIcons(4, 140)).toMatchObject({ size: 18, places: 4, rest: 0, height: 19 });
  });

  it('takes a second row before it leaves anything out', () => {
    expect(layOutIcons(4, 60)).toMatchObject({ perRow: 3, places: 4, rest: 0, height: 38 });
  });

  it('counts the icon that gave its place to "+N"', () => {
    // Six places: five icons and "+3".
    expect(layOutIcons(8, 60)).toMatchObject({ places: 6, rest: 3 });
  });

  it('makes icons smaller on a small token and takes no room without any', () => {
    expect(layOutIcons(1, 34).size).toBe(14);
    expect(layOutIcons(0, 100)).toMatchObject({ places: 0, rest: 0, height: 0 });
  });
});
