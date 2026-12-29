import {
  Body,
  ContactMaterial,
  ConvexPolyhedron,
  Material,
  Narrowphase,
  Plane,
  Sphere,
  Vec3,
  World,
} from 'cannon-es';
import { MathUtils, Quaternion, Vector3 } from 'three';
import { topSite } from './numbering';
import { seededRandom } from './seeded-random';
import { solidOf, type SolidKind } from './solids';

/** The table is always this big, whatever the window, so that everyone sees the same throw. */
export const ARENA = { width: 24, depth: 16, height: 8 } as const;
export const STEP_SECONDS = 1 / 60;
/** Position x, y, z and orientation x, y, z, w. */
export const POSE_SIZE = 7;
export const ORIENTATION_OFFSET = 3;

const TIPPING_STEPS = 15;
const MAX_STEPS = 135;
export const MAX_FRAMES = MAX_STEPS + TIPPING_STEPS;
const MAX_ATTEMPTS = 8;

const MAX_RADIUS = 1.5;
const DIE_AREA = ARENA.width * ARENA.depth * 0.105;
const CELL_PER_RADIUS = 2.1;
const GRAVITY = 70;
const SLICE_MS = 40;
const SLOW_SPEED = 1.5;
const CALM_STEPS = 4;
const PROPPED_SLOPE = 0.6;
const LIFT_TOLERANCE = 0.06;
const UP = new Vector3(0, 0, 1);

/** Without friction a die slides off its neighbours instead of coming to rest on top of them. */
const SLIPPERY = new Material({ friction: 0 });

const GROUP = { floor: 1, wall: 2, hull: 4, ball: 8 } as const;

export interface Simulation {
  readonly radius: number;
  readonly frameCount: number;
  /** Poses of every die, frame after frame. */
  readonly poses: Float32Array;
  readonly attempts: number;
  readonly settled: boolean;
}

interface Attempt {
  readonly settled: boolean;
  readonly frameCount: number;
  readonly poses: Float32Array;
}

export const radiusFor = (count: number): number =>
  Math.min(MAX_RADIUS, Math.sqrt(DIE_AREA / Math.max(1, count)));

function buildWalls(): readonly Body[] {
  const { width, depth, height } = ARENA;
  const plane = (
    group: number,
    position: Vec3,
    axis: Vec3 = new Vec3(1, 0, 0),
    angle = 0,
  ): Body => {
    const body = new Body({ mass: 0, position });
    body.addShape(new Plane());
    body.quaternion.setFromAxisAngle(axis, angle);
    for (const shape of body.shapes) {
      shape.collisionFilterGroup = group;
      if (group === GROUP.wall) shape.material = SLIPPERY;
    }
    return body;
  };
  const x = new Vec3(1, 0, 0);
  const y = new Vec3(0, 1, 0);
  return [
    plane(GROUP.floor, new Vec3()),
    plane(GROUP.wall, new Vec3(0, 0, height), x, Math.PI),
    plane(GROUP.wall, new Vec3(-width / 2, 0, 0), y, Math.PI / 2),
    plane(GROUP.wall, new Vec3(width / 2, 0, 0), y, -Math.PI / 2),
    plane(GROUP.wall, new Vec3(0, -depth / 2, 0), x, -Math.PI / 2),
    plane(GROUP.wall, new Vec3(0, depth / 2, 0), x, Math.PI / 2),
  ];
}

/**
 * The hull touches only the table. Dice meet each other and the walls as balls around their corners:
 * that is many times cheaper than hull against hull, and dice at rest can neither overlap nor lean on each other.
 */
function buildDie(kind: SolidKind, radius: number): Body {
  const { vertices, faces } = solidOf(kind);
  const hull = new ConvexPolyhedron({
    vertices: vertices.map(({ x, y, z }) => new Vec3(x * radius, y * radius, z * radius)),
    faces: faces.map(({ corners }) => [...corners]),
  });
  hull.collisionFilterGroup = GROUP.hull;
  hull.collisionFilterMask = GROUP.floor;
  const ball = new Sphere(radius);
  ball.collisionFilterGroup = GROUP.ball;
  ball.collisionFilterMask = GROUP.wall | GROUP.ball;
  ball.material = SLIPPERY;
  const body = new Body({ mass: 1 });
  body.addShape(hull);
  body.addShape(ball);
  // Cannon estimates inertia from the bounding box of the first pose; a die is close to a uniform ball.
  const inertia = 0.3 * radius * radius;
  body.inertia.set(inertia, inertia, inertia);
  body.invInertia.set(1 / inertia, 1 / inertia, 1 / inertia);
  body.updateInertiaWorld(true);
  return body;
}

/** Lines the dice up along one side of the table and throws them towards the other. */
function throwDice(bodies: readonly Body[], radius: number, random: () => number): void {
  const spread = (size: number): number => (random() * 2 - 1) * size;
  const cell = radius * CELL_PER_RADIUS;
  const rows = Math.min(
    Math.floor(ARENA.depth / cell),
    Math.ceil(Math.sqrt(bodies.length) * 1.2 - 0.2),
  );
  const direction = random() < 0.5 ? 1 : -1;
  const freeSpace = ARENA.width - Math.ceil(bodies.length / rows) * cell;
  bodies.forEach((body, index) => {
    const column = Math.floor(index / rows);
    const inColumn = Math.min(rows, bodies.length - column * rows);
    const x = ARENA.width / 2 - cell * (column + 0.5);
    const y = ((index % rows) - (inColumn - 1) / 2) * cell;
    body.position.set(-direction * x, y, 3.5 + random() * 2.5);
    body.quaternion.set(spread(1), spread(1), spread(1), spread(1) || 1);
    body.quaternion.normalize();
    body.velocity.set(direction * freeSpace * (0.6 + random() * 0.6), spread(7), -random() * 6);
    body.angularVelocity.set(spread(16), direction * (8 + random() * 14), spread(10));
  });
}

const orientationOf = ({ quaternion: { x, y, z, w } }: Body): Quaternion =>
  new Quaternion(x, y, z, w);

/** Height at which a die in this orientation just touches the table, for a radius of 1. */
const supportHeight = (kind: SolidKind, orientation: Quaternion): number =>
  Math.max(
    ...solidOf(kind).vertices.map((vertex) => -vertex.clone().applyQuaternion(orientation).z),
  );

/** Slow and touching the table: from here the die can only tip onto its nearest face. */
function isDone(body: Body, kind: SolidKind, radius: number): boolean {
  const speed = body.velocity.length() + body.angularVelocity.length() * radius;
  if (speed > SLOW_SPEED || body.position.z > radius * (1 + LIFT_TOLERANCE)) return false;
  const lift = body.position.z / radius - supportHeight(kind, orientationOf(body));
  return lift < LIFT_TOLERANCE;
}

/** The orientation in which a die that has almost stopped lies exactly flat. */
function flatOrientation(kind: SolidKind, orientation: Quaternion): Quaternion {
  const site = solidOf(kind).sites[topSite(kind, orientation).index] ?? UP;
  return new Quaternion()
    .setFromUnitVectors(site.clone().applyQuaternion(orientation), UP)
    .multiply(orientation)
    .normalize();
}

/**
 * Makes nearly level contacts between dice exactly level. A tilted die has its centre higher than its neighbours';
 * with the true normal their balls would prop it up and it would never fall onto a face.
 */
class LevelNarrowphase extends Narrowphase {
  override getContacts(...args: Parameters<Narrowphase['getContacts']>): void {
    super.getContacts(...args);
    for (const { ni, ri, rj, bi, bj } of this.result) {
      if (!bi.mass || !bj.mass || Math.abs(ni.z) > PROPPED_SLOPE) continue;
      ni.z = 0;
      ni.normalize();
      ni.scale(bi.boundingRadius, ri);
      ni.scale(-bj.boundingRadius, rj);
    }
  }
}

/** Gives the window a chance to draw and react whenever the work has gone on for a while. */
function createBreather(): () => Promise<void> {
  let sliceStart = performance.now();
  return async () => {
    if (performance.now() - sliceStart < SLICE_MS) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
    sliceStart = performance.now();
  };
}

async function attemptThrow(
  kinds: readonly SolidKind[],
  radius: number,
  seed: string,
  breathe: () => Promise<void>,
): Promise<Attempt> {
  const world = new World({ gravity: new Vec3(0, 0, -GRAVITY) });
  world.narrowphase = new LevelNarrowphase(world);
  world.defaultContactMaterial.friction = 0.35;
  world.defaultContactMaterial.restitution = 0.35;
  world.addContactMaterial(
    new ContactMaterial(SLIPPERY, SLIPPERY, { friction: 0, restitution: 0.4 }),
  );
  for (const wall of buildWalls()) world.addBody(wall);
  const dice = kinds.map((kind) => ({ kind, body: buildDie(kind, radius) }));
  const bodies = dice.map(({ body }) => body);
  for (const body of bodies) world.addBody(body);
  throwDice(bodies, radius, seededRandom(seed));

  const poses = new Float32Array(MAX_FRAMES * kinds.length * POSE_SIZE);
  const write = (frame: number, die: number, pose: readonly number[]): void => {
    poses.set(pose, (frame * kinds.length + die) * POSE_SIZE);
  };
  let step = 0;
  let calm = 0;
  while (step < MAX_STEPS && calm < CALM_STEPS) {
    await breathe();
    bodies.forEach(({ position, quaternion }, die) => {
      write(step, die, [...position.toArray(), ...quaternion.toArray()]);
    });
    // Nearly round dice would roll for too long, so the table grows stickier towards the time limit.
    const damping = 0.25 + 0.72 * (step / MAX_STEPS);
    for (const body of bodies) {
      body.linearDamping = damping;
      body.angularDamping = damping;
    }
    world.step(STEP_SECONDS);
    step += 1;
    calm = dice.every(({ kind, body }) => isDone(body, kind, radius)) ? calm + 1 : 0;
  }

  dice.forEach(({ kind, body: { position, quaternion } }, die) => {
    const start = new Quaternion(...quaternion.toArray());
    const end = flatOrientation(kind, start);
    const lift = position.z - supportHeight(kind, start) * radius;
    for (let index = 0; index < TIPPING_STEPS; index += 1) {
      const share = MathUtils.smoothstep(index, 0, TIPPING_STEPS - 1);
      const orientation = start.clone().slerp(end, share);
      const height = supportHeight(kind, orientation) * radius + lift * (1 - share);
      write(step + index, die, [position.x, position.y, height, ...orientation.toArray()]);
    }
  });
  return { settled: calm >= CALM_STEPS, frameCount: step + TIPPING_STEPS, poses };
}

/**
 * Throws the dice without drawing them. The same kinds and seed always give the same motion:
 * pauses depend on the clock, the motion does not.
 */
export async function simulate(kinds: readonly SolidKind[], seed: string): Promise<Simulation> {
  const radius = radiusFor(kinds.length);
  const breathe = createBreather();
  let attempts = 1;
  let attempt = await attemptThrow(kinds, radius, seed, breathe);
  // Dice that keep moving or land on top of others are thrown again. Whatever the last attempt gives, the tipping
  // frames still leave every die flat.
  while (!attempt.settled && attempts < MAX_ATTEMPTS) {
    attempt = await attemptThrow(kinds, radius, `${seed}/${attempts}`, breathe);
    attempts += 1;
  }
  const { frameCount, poses, settled } = attempt;
  return { radius, frameCount, poses, attempts, settled };
}
