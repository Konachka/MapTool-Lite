import type { DiceSkin } from '@shared/rules/dice-skin';
import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
  type WebGLRenderTarget,
  type BufferGeometry,
} from 'three';
import { applyView, FIELD_OF_VIEW, WHOLE_VIEW, type DiceView } from './camera';
import { buildDieGeometry } from './die-geometry';
import { paintDieTexture } from './die-texture';
import { buildMetalEnvironment } from './metal-environment';
import { solidKindOf, type DieFaces } from './numbering';
import type { PlannedDie, RollPlan } from './plan';
import { ARENA, ORIENTATION_OFFSET, POSE_SIZE } from './simulate';
import type { SolidKind } from './solids';

const DROPPED_OPACITY = 0.35;
const APPEAR_FRAMES = 6;
const SHADOW_MAP = 2048;

function buildScene(): { readonly scene: Scene; readonly dispose: () => void } {
  const scene = new Scene();
  const light = new DirectionalLight('#fff4e0', 2.4);
  light.position.set(-9, 10, 22);
  light.castShadow = true;
  light.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  light.shadow.radius = 4;
  light.shadow.normalBias = 0.03;
  const { camera } = light.shadow;
  camera.left = -ARENA.width * 0.6;
  camera.right = ARENA.width * 0.6;
  camera.top = ARENA.depth * 0.75;
  camera.bottom = -ARENA.depth * 0.75;
  camera.far = 50;
  const table = new Mesh(
    new PlaneGeometry(ARENA.width * 2, ARENA.depth * 2),
    new ShadowMaterial({ opacity: 0.4 }),
  );
  table.receiveShadow = true;
  scene.add(new HemisphereLight('#ffffff', '#8a8378', 1.7), light, table);
  return {
    scene,
    dispose: () => {
      light.dispose();
      table.geometry.dispose();
      table.material.dispose();
    },
  };
}

interface ShownDie {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  readonly planned: PlannedDie;
}

/** Everything WebGL: draws recorded throws and owns all GPU resources. */
export class DiceScene {
  readonly #renderer: WebGLRenderer;
  readonly #camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, 400);
  readonly #table = buildScene();
  readonly #geometries = new Map<SolidKind, BufferGeometry>();
  #dice: readonly ShownDie[] = [];
  #plan: RollPlan | undefined;
  #view = WHOLE_VIEW;
  #size = { width: 1, height: 1 };
  /** Reflections for metal dice, built when the first of them is thrown. */
  #environment: WebGLRenderTarget | undefined;

  /** Throws when WebGL is not available. */
  constructor(canvas: HTMLCanvasElement) {
    this.#renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.shadowMap.type = PCFShadowMap;
    // Shadows change only when dice move, not when the view does.
    this.#renderer.shadowMap.autoUpdate = false;
  }

  show(plan: RollPlan, color: string, skin: DiceSkin | null): void {
    this.clear();
    this.#plan = plan;
    const materials = new Map<DieFaces, MeshStandardMaterial>();
    this.#dice = plan.dice.map((planned) => {
      const material =
        materials.get(planned.faces) ?? this.#createMaterial(planned.faces, color, skin);
      materials.set(planned.faces, material);
      const mesh = new Mesh(this.#geometryOf(solidKindOf(planned.faces)), material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.#table.scene.add(mesh);
      return { mesh, planned };
    });
  }

  /** `time` counts recorded frames and may fall between two of them. */
  drawFrame(time: number): void {
    const plan = this.#plan;
    if (!plan) return;
    const { frameCount, poses, radius } = plan;
    const frame = Math.min(Math.floor(time), frameCount - 1);
    const next = Math.min(frame + 1, frameCount - 1);
    const share = Math.min(time - frame, 1);
    const size = radius * Math.min(1, (time + 1) / APPEAR_FRAMES);
    const position = new Vector3();
    const orientation = new Quaternion();
    this.#dice.forEach(({ mesh, planned: { turn } }, die) => {
      const from = (frame * this.#dice.length + die) * POSE_SIZE;
      const to = (next * this.#dice.length + die) * POSE_SIZE;
      mesh.position.fromArray(poses, from).lerp(position.fromArray(poses, to), share);
      mesh.quaternion
        .fromArray(poses, from + ORIENTATION_OFFSET)
        .slerp(orientation.fromArray(poses, to + ORIENTATION_OFFSET), share)
        .multiply(turn);
      mesh.scale.setScalar(size);
    });
    this.#renderer.shadowMap.needsUpdate = true;
    this.render();
  }

  /** The last frame, with the discarded dice faded. */
  drawResult(): void {
    const faded = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    for (const { mesh, planned } of this.#dice) {
      if (!planned.dropped) continue;
      const solid = mesh.material;
      const material = faded.get(solid) ?? solid.clone();
      faded.set(solid, material);
      material.transparent = true;
      material.opacity = DROPPED_OPACITY;
      mesh.material = material;
      mesh.castShadow = false;
    }
    // Never so early that the dice are still growing.
    this.drawFrame(Math.max(this.#plan?.frameCount ?? 0, APPEAR_FRAMES));
  }

  resize(width: number, height: number, pixelRatio: number): void {
    if (!width || !height) return;
    this.#renderer.setPixelRatio(pixelRatio);
    this.#renderer.setSize(width, height, false);
    this.#size = { width, height };
    applyView(this.#camera, this.#view, this.#size);
    this.render();
  }

  /** Returns whether the picture has to be drawn again. */
  setView(view: DiceView): boolean {
    const { zoom, x, y } = this.#view;
    if (view.zoom === zoom && view.x === x && view.y === y) return false;
    this.#view = view;
    applyView(this.#camera, view, this.#size);
    return this.#dice.length > 0;
  }

  render(): void {
    // Hidden rather than cleared: a canvas cleared before its first scene is black, not transparent.
    this.#renderer.domElement.style.visibility = this.#dice.length ? 'visible' : 'hidden';
    if (!this.#dice.length) return;
    this.#renderer.render(this.#table.scene, this.#camera);
  }

  /** Removes the dice and frees what belongs to this roll; the picture changes with the next render. */
  clear(): void {
    const materials = new Set(this.#dice.map(({ mesh }) => mesh.material));
    for (const { mesh } of this.#dice) this.#table.scene.remove(mesh);
    for (const material of materials) {
      material.map?.dispose();
      material.dispose();
    }
    this.#dice = [];
    this.#plan = undefined;
  }

  destroy(): void {
    this.clear();
    for (const geometry of this.#geometries.values()) geometry.dispose();
    this.#table.dispose();
    this.#environment?.dispose();
    this.#renderer.dispose();
    // Browsers keep only a few contexts alive; waiting for garbage collection could cost the map its own.
    this.#renderer.forceContextLoss();
  }

  #geometryOf(kind: SolidKind): BufferGeometry {
    const geometry = this.#geometries.get(kind) ?? buildDieGeometry(kind);
    this.#geometries.set(kind, geometry);
    return geometry;
  }

  #createMaterial(faces: DieFaces, color: string, skin: DiceSkin | null): MeshStandardMaterial {
    const map = paintDieTexture(faces, color, skin);
    map.anisotropy = this.#renderer.capabilities.getMaxAnisotropy();
    if (skin?.pattern !== 'metal') return new MeshStandardMaterial({ map, roughness: 0.42 });
    this.#environment ??= buildMetalEnvironment(this.#renderer);
    return new MeshStandardMaterial({
      map,
      metalness: 0.9,
      roughness: 0.34,
      envMap: this.#environment.texture,
    });
  }
}
