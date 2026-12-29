import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { PdfIcon, PdfMark, PdfPageText, PdfRect, PdfTextItem } from '@shared/rules/pdf-page';

/** Numbers of the drawing operations; they come from the same build of pdf.js as the document. */
type DrawingOperations = Readonly<
  Record<
    | 'save'
    | 'restore'
    | 'transform'
    | 'setFillRGBColor'
    | 'setStrokeRGBColor'
    | 'constructPath'
    | 'fill'
    | 'eoFill'
    | 'stroke'
    | 'closeStroke'
    | 'paintFormXObjectBegin'
    | 'paintFormXObjectEnd',
    number
  >
>;

type Matrix = readonly [number, number, number, number, number, number];

interface GraphicsState {
  readonly matrix: Matrix;
  readonly fill: string;
  readonly stroke: string;
}

interface Shape extends PdfRect {
  readonly stroked: boolean;
  readonly color: string;
  /** How many numbers describe the outline. */
  readonly outlineLength: number;
}

const WHITE = '#ffffff';
const BLACK = '#000000';
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

const toNumbers = (value: unknown): readonly number[] => {
  const isList = Array.isArray(value) || value instanceof Float32Array;
  const list: readonly unknown[] = isList ? Array.from<unknown>(value) : [];
  return list.every((entry) => typeof entry === 'number') ? list : [];
};

const toMatrix = (value: unknown): Matrix => {
  const [a, b, c, d, e, f] = toNumbers(value);
  if (a === undefined || b === undefined || c === undefined) return IDENTITY;
  if (d === undefined || e === undefined || f === undefined) return IDENTITY;
  return [a, b, c, d, e, f];
};

const multiply = (outer: Matrix, inner: Matrix): Matrix => [
  outer[0] * inner[0] + outer[2] * inner[1],
  outer[1] * inner[0] + outer[3] * inner[1],
  outer[0] * inner[2] + outer[2] * inner[3],
  outer[1] * inner[2] + outer[3] * inner[3],
  outer[0] * inner[4] + outer[2] * inner[5] + outer[4],
  outer[1] * inner[4] + outer[3] * inner[5] + outer[5],
];

function boundingBox(matrix: Matrix, box: readonly number[]): PdfRect | undefined {
  const [left, top, right, bottom] = box;
  if (left === undefined || top === undefined || right === undefined || bottom === undefined) {
    return undefined;
  }
  const corners = [
    [left, top],
    [right, top],
    [left, bottom],
    [right, bottom],
  ] as const;
  const xs = corners.map(([x, y]) => matrix[0] * x + matrix[2] * y + matrix[4]);
  const ys = corners.map(([x, y]) => matrix[1] * x + matrix[3] * y + matrix[5]);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Follows the drawing operations just far enough to know where each outline lands on the page. */
async function readShapes(
  page: PDFPageProxy,
  operations: DrawingOperations,
  toPage: Matrix,
): Promise<readonly Shape[]> {
  const { fnArray, argsArray } = await page.getOperatorList();
  const shapes: Shape[] = [];
  const saved: GraphicsState[] = [];
  let state: GraphicsState = { matrix: toPage, fill: BLACK, stroke: BLACK };
  const restore = (): void => {
    state = saved.pop() ?? state;
  };
  const move = (matrix: unknown): void => {
    state = { ...state, matrix: multiply(state.matrix, toMatrix(matrix)) };
  };

  const handlers = new Map<number, (args: readonly unknown[]) => void>([
    [operations.save, () => saved.push(state)],
    [operations.restore, restore],
    [operations.transform, move],
    [
      operations.paintFormXObjectBegin,
      ([matrix]) => {
        saved.push(state);
        if (matrix) move(matrix);
      },
    ],
    [operations.paintFormXObjectEnd, restore],
    [
      operations.setFillRGBColor,
      ([color]) => {
        state = { ...state, fill: String(color) };
      },
    ],
    [
      operations.setStrokeRGBColor,
      ([color]) => {
        state = { ...state, stroke: String(color) };
      },
    ],
    [
      operations.constructPath,
      ([paint, path, box]) => {
        const stroked = paint === operations.stroke || paint === operations.closeStroke;
        if (!stroked && paint !== operations.fill && paint !== operations.eoFill) return;
        const bounds = boundingBox(state.matrix, toNumbers(box));
        if (!bounds) return;
        const outline: unknown = Array.isArray(path) ? path[0] : undefined;
        shapes.push({
          ...bounds,
          stroked,
          color: stroked ? state.stroke : state.fill,
          outlineLength: toNumbers(outline).length,
        });
      },
    ],
  ]);
  fnArray.forEach((operation, index) => {
    const args: unknown = argsArray[index];
    handlers.get(operation)?.(Array.isArray(args) ? args : []);
  });
  return shapes;
}

/** Move, three lines and the closing: a plain rectangle. */
const RECTANGLE_OUTLINE = 13;
const FRAME_SIZE = { width: 25, height: 15 } as const;
const MARK_SIZE = { min: 5, max: 14 } as const;
const MARK_DISTORTION = 1;
/** The filling of a mark is a little smaller than its outline. */
const FILLING_RATIO = 0.95;

const isFrame = ({ stroked, outlineLength, width, height }: Shape): boolean =>
  stroked &&
  outlineLength === RECTANGLE_OUTLINE &&
  width >= FRAME_SIZE.width &&
  height >= FRAME_SIZE.height;

const isSmallSquare = ({ width, height }: PdfRect): boolean =>
  Math.abs(width - height) < MARK_DISTORTION && width >= MARK_SIZE.min && width <= MARK_SIZE.max;

const liesWithin = (inner: PdfRect, outer: PdfRect): boolean =>
  inner.width < outer.width * FILLING_RATIO &&
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

const toRect = ({ x, y, width, height }: PdfRect): PdfRect => ({ x, y, width, height });

function readMarks(shapes: readonly Shape[]): readonly PdfMark[] {
  const dark = shapes.filter(({ color }) => color !== WHITE);
  const outlines = dark.filter(
    (shape) => shape.stroked && shape.color === BLACK && isSmallSquare(shape),
  );
  return outlines
    .filter((outline) => !outlines.some((other) => liesWithin(outline, other)))
    .map((outline) => ({
      ...toRect(outline),
      checked: dark.some((shape) => liesWithin(shape, outline)),
    }));
}

const readIcons = (shapes: readonly Shape[], marks: readonly PdfMark[]): readonly PdfIcon[] =>
  shapes
    .filter(({ stroked, color, outlineLength }) => {
      return !stroked && color !== WHITE && outlineLength > RECTANGLE_OUTLINE;
    })
    .filter((shape) => isSmallSquare(shape) && !marks.some((mark) => liesWithin(shape, mark)))
    .map((shape) => ({ ...toRect(shape), outlineLength: shape.outlineLength }));

const BOLD_FONT = 'bold';

/** pdf.js keeps the names of fonts only in objects it loads for drawing. */
function isBoldFont(page: PDFPageProxy, id: string): boolean {
  if (!page.commonObjs.has(id)) return false;
  const font: unknown = page.commonObjs.get(id);
  const name = typeof font === 'object' && font !== null && 'name' in font ? font.name : undefined;
  return typeof name === 'string' && name.toLowerCase().includes(BOLD_FONT);
}

async function readText(page: PDFPageProxy, toPage: Matrix): Promise<readonly PdfTextItem[]> {
  const { items } = await page.getTextContent();
  return items.flatMap((item) => {
    if (!('str' in item) || !item.str) return [];
    const [, , , , x, y] = multiply(toPage, toMatrix(item.transform));
    const { str: text, width, height, fontName } = item;
    return [{ text, x, y, width, height, bold: isBoldFont(page, fontName) }];
  });
}

async function readPage(page: PDFPageProxy, operations: DrawingOperations): Promise<PdfPageText> {
  const { width, height, transform } = page.getViewport({ scale: 1 });
  const toPage = toMatrix(transform);
  // The drawing goes first: it is what loads the fonts that readText() asks about.
  const shapes = await readShapes(page, operations, toPage);
  const items = await readText(page, toPage);
  const marks = readMarks(shapes);
  return {
    width,
    height,
    items,
    frames: shapes.filter(isFrame).map(toRect),
    marks,
    icons: readIcons(shapes, marks),
  };
}

/** Works with any build of pdf.js, so that tests in Node run the same code as the window. */
export async function readPages(
  document: PDFDocumentProxy,
  operations: DrawingOperations,
): Promise<readonly PdfPageText[]> {
  const pages: PdfPageText[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    pages.push(await readPage(await document.getPage(number), operations));
  }
  return pages;
}
