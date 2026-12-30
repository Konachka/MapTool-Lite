import {
  BackSide,
  BoxGeometry,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Scene,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';

const ROOM = 20;
const BLUR = 0.03;

type Triple = readonly [number, number, number];

interface Lamp {
  readonly at: Triple;
  readonly size: Triple;
  readonly brightness: number;
}

/** Brightness above 1 makes a lamp; positions and sizes are in the units of the room. */
const LAMPS: readonly Lamp[] = [
  { at: [-6, 5, 9.5], size: [7, 5, 0.2], brightness: 7 },
  { at: [7, -3, 9.5], size: [3, 9, 0.2], brightness: 4 },
  { at: [-9.5, 0, 2], size: [0.2, 12, 4], brightness: 3 },
  { at: [3, 9.5, 3], size: [12, 0.2, 3], brightness: 4 },
  { at: [4, -9.5, 2], size: [8, 0.2, 3], brightness: 2.5 },
];

/** A dim room with lamps. Metal shows only what it reflects and would be black without one. */
export function buildMetalEnvironment(renderer: WebGLRenderer): WebGLRenderTarget {
  const scene = new Scene();
  const box = new BoxGeometry();
  const wall = new MeshBasicMaterial({ side: BackSide });
  wall.color.setScalar(0.28);
  const room = new Mesh(box, wall);
  room.scale.setScalar(ROOM);
  scene.add(room);
  const lamps = LAMPS.map(({ at, size, brightness }) => {
    const material = new MeshBasicMaterial();
    material.color.setScalar(brightness);
    const lamp = new Mesh(box, material);
    lamp.position.set(...at);
    lamp.scale.set(...size);
    scene.add(lamp);
    return material;
  });
  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(scene, BLUR);
  generator.dispose();
  box.dispose();
  wall.dispose();
  for (const material of lamps) material.dispose();
  return target;
}
