import './dice-stage.css';
import type { DiceView } from './camera';
import { DiceScene } from './dice-scene';
import { planRoll, type DiceRoll } from './plan';
import { STEP_SECONDS } from './simulate';

const FRAME_MS = STEP_SECONDS * 1000;

function createScene(canvas: HTMLCanvasElement): DiceScene | undefined {
  try {
    return new DiceScene(canvas);
  } catch {
    // Without WebGL the table works as before; the result of a roll is also shown as text.
    return undefined;
  }
}

const wantsMotion = (): boolean =>
  !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Shows rolls whose results are already known as 3D dice on a transparent canvas over `host`. */
export class DiceStage {
  readonly #canvas: HTMLCanvasElement;
  readonly #scene: DiceScene | undefined;
  readonly #resizeObserver: ResizeObserver;
  /** Ends the current animation at its last frame. */
  #finish: (() => void) | undefined;
  /** Tells a roll that was still being computed that something newer has replaced it. */
  #latest = 0;

  private constructor(host: HTMLElement) {
    this.#canvas = document.createElement('canvas');
    this.#canvas.className = 'dice-canvas';
    this.#canvas.setAttribute('aria-hidden', 'true');
    this.#scene = createScene(this.#canvas);
    this.#resizeObserver = new ResizeObserver(() => {
      this.#scene?.resize(host.clientWidth, host.clientHeight, devicePixelRatio);
    });
    if (!this.#scene) return;
    host.append(this.#canvas);
    this.#resizeObserver.observe(host);
    document.addEventListener('visibilitychange', this.#onVisibility);
  }

  static create(host: HTMLElement): DiceStage {
    return new DiceStage(host);
  }

  /** Resolves when the dice have come to rest, or at once when there is nothing to show. Replaces the previous roll. */
  async roll(roll: DiceRoll): Promise<void> {
    if (!this.#scene) return;
    this.clear();
    const ticket = this.#latest;
    const plan = await planRoll(roll);
    if (!plan || ticket !== this.#latest) return;
    this.#scene.show(plan, roll.color, roll.skin);
    if (wantsMotion()) await this.#play(this.#scene, plan.frameCount);
    // Whoever cleared the stage meanwhile has already removed these dice.
    if (ticket === this.#latest) this.#scene.drawResult();
  }

  /** Lets the dice follow the map. Cheap enough to call on every frame of its motion. */
  setView(view: DiceView): void {
    const isStale = this.#scene?.setView(view) === true;
    // Dice in motion are drawn on the next frame anyway.
    if (isStale && !this.#finish) this.#scene.render();
  }

  clear(): void {
    this.#latest += 1;
    this.#finish?.();
    this.#scene?.clear();
    this.#scene?.render();
  }

  destroy(): void {
    this.#latest += 1;
    this.#finish?.();
    this.#resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.#onVisibility);
    this.#scene?.destroy();
    this.#canvas.remove();
  }

  /** A hidden window gets no animation frames, so a roll would otherwise never end there. */
  readonly #onVisibility = (): void => {
    if (document.hidden) this.#finish?.();
  };

  #play(scene: DiceScene, frameCount: number): Promise<void> {
    // The first draw compiles shaders and uploads textures; the clock starts after it.
    scene.drawFrame(0);
    return new Promise((resolve) => {
      let start: number | undefined;
      let request = 0;
      const finish = (): void => {
        cancelAnimationFrame(request);
        this.#finish = undefined;
        resolve();
      };
      const tick = (now: number): void => {
        start ??= now;
        const time = (now - start) / FRAME_MS;
        if (time >= frameCount - 1) {
          finish();
          return;
        }
        scene.drawFrame(time);
        request = requestAnimationFrame(tick);
      };
      this.#finish = finish;
      request = requestAnimationFrame(tick);
    });
  }
}
