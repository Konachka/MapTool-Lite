/** Clockwise turn of a page as the reader sees it, from its /Rotate entry. */
export type Rotation = 0 | 90 | 180 | 270;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect extends Point, Size {}

/** The visible part of a page (its CropBox) in PDF units, before the page is turned. */
export interface PageGeometry {
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
  readonly top: number;
  readonly rotation: Rotation;
}

const FULL_TURN = 360;
const QUARTER_TURN = 90;
const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];

/** Files may hold -90 or 450, and broken ones 45: those are taken to the nearest quarter below. */
export function toRotation(degrees: number): Rotation {
  const turned = ((degrees % FULL_TURN) + FULL_TURN) % FULL_TURN;
  return ROTATIONS[Math.floor(turned / QUARTER_TURN)] ?? 0;
}

export const isSideways = (rotation: Rotation): boolean => rotation === 90 || rotation === 270;

/** Page size as the reader sees it. */
export function viewSize({ left, bottom, right, top, rotation }: PageGeometry): Size {
  const width = right - left;
  const height = top - bottom;
  return isSideways(rotation) ? { width: height, height: width } : { width, height };
}

// "View" coordinates are PDF units counted from the top left corner of the page as it is seen,
// so notes do not depend on the zoom and read upright whatever the page rotation is.

const TO_VIEW: Readonly<Record<Rotation, (page: PageGeometry, point: Point) => Point>> = {
  0: ({ left, top }, { x, y }) => ({ x: x - left, y: top - y }),
  90: ({ left, bottom }, { x, y }) => ({ x: y - bottom, y: x - left }),
  180: ({ right, bottom }, { x, y }) => ({ x: right - x, y: y - bottom }),
  270: ({ right, top }, { x, y }) => ({ x: top - y, y: right - x }),
};

const TO_PDF: Readonly<Record<Rotation, (page: PageGeometry, point: Point) => Point>> = {
  0: ({ left, top }, { x, y }) => ({ x: left + x, y: top - y }),
  90: ({ left, bottom }, { x, y }) => ({ x: left + y, y: bottom + x }),
  180: ({ right, bottom }, { x, y }) => ({ x: right - x, y: bottom + y }),
  270: ({ right, top }, { x, y }) => ({ x: right - y, y: top - x }),
};

export const pdfToView = (page: PageGeometry, point: Point): Point =>
  TO_VIEW[page.rotation](page, point);

export const viewToPdf = (page: PageGeometry, point: Point): Point =>
  TO_PDF[page.rotation](page, point);

/** Turns a PDF rectangle, given by any two opposite corners, into a view one. */
export function pdfRectToView(
  page: PageGeometry,
  [x1, y1, x2, y2]: readonly [number, number, number, number],
): Rect {
  const a = pdfToView(page, { x: x1, y: y1 });
  const b = pdfToView(page, { x: x2, y: y2 });
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

/** Finds the view point under the mouse; `box` is where the page is on screen. */
export function screenToView(page: PageGeometry, box: Rect, point: Point): Point {
  const { width, height } = viewSize(page);
  return {
    x: ((point.x - box.x) / box.width) * width,
    y: ((point.y - box.y) / box.height) * height,
  };
}

export function distanceToSegment(point: Point, from: Point, to: Point): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  const along =
    lengthSquared === 0 ? 0 : ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared;
  const clamped = Math.min(1, Math.max(0, along));
  return Math.hypot(point.x - from.x - clamped * dx, point.y - from.y - clamped * dy);
}
