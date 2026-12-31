import { Container, Graphics } from 'pixi.js';
import type { Drawing } from '@shared/game/state';

/** What everyone has drawn on the map. Lies under the fog, so the dark hides lines as well. */
export class DrawingLayer {
  readonly container = new Container();
  readonly #lines = new Map<string, Graphics>();

  update(drawings: readonly Drawing[]): void {
    const present = new Set(drawings.map(({ id }) => id));
    this.#lines.forEach((line, id) => {
      if (present.has(id)) return;
      line.destroy();
      this.#lines.delete(id);
    });
    // A line never changes once drawn, so only new ones cost anything.
    drawings
      .filter(({ id }) => !this.#lines.has(id))
      .forEach((drawing) => {
        const line = drawLine(drawing);
        this.#lines.set(drawing.id, line);
        this.container.addChild(line);
      });
  }

  destroy(): void {
    this.container.destroy({ children: true });
    this.#lines.clear();
  }
}

function drawLine({ points, color, width }: Drawing): Graphics {
  const line = new Graphics();
  const [first, ...rest] = points;
  if (!first) return line;
  if (!rest.length) return line.circle(first.x, first.y, width / 2).fill(color);
  line.moveTo(first.x, first.y);
  rest.forEach(({ x, y }) => {
    line.lineTo(x, y);
  });
  return line.stroke({ width, color, cap: 'round', join: 'round' });
}
