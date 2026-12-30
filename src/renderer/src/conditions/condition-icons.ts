import type { Condition } from '@shared/rules/conditions';

/** One stroke or shape of an icon, in a square of ICON_GRID units. */
export interface IconLayer {
  readonly path: string;
  /** Of the line; without it the path is filled. */
  readonly width?: number;
  /** Painted with the background of the icon, to cut a gap into what lies below. */
  readonly isGap?: boolean;
}

export interface ConditionIconLook {
  readonly background: string;
  readonly layers: readonly IconLayer[];
}

export const ICON_GRID = 24;
export const ICON_INK = '#fffaf0';
export const ICON_EDGE = { color: '#101816', width: 1.5, radius: 11.25 } as const;

const LINE = 2;

const disc = (x: number, y: number, radius: number): string =>
  `M${x - radius} ${y}a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 ${-2 * radius} 0Z`;

/** "Does not work": a slash with a gap around it, so that it stays apart from the drawing. */
const crossedOut = (slash: string): readonly IconLayer[] => [
  { path: slash, width: 4.4, isGap: true },
  { path: slash, width: 1.8 },
];

export const CONDITION_ICONS: Readonly<Record<Condition, ConditionIconLook>> = {
  // A crossed-out eye.
  blinded: {
    background: '#56657a',
    layers: [
      { path: 'M3.8 12Q12 3 20.2 12Q12 21 3.8 12Z', width: 1.8 },
      { path: disc(12, 12, 3) },
      ...crossedOut('M7 18L17 6'),
    ],
  },
  // A heart.
  charmed: {
    background: '#cf3a85',
    layers: [
      {
        path: 'M12 19C3 13 4.5 6 8.6 6C10.4 6 11.5 7.1 12 8.6C12.5 7.1 13.6 6 15.4 6C19.5 6 21 13 12 19Z',
      },
    ],
  },
  // A crossed-out ear.
  deafened: {
    background: '#8f5a2a',
    layers: [
      { path: 'M7.4 10a5 5 0 0 1 10 0c0 3.8-3.6 4-3.6 7a2.7 2.7 0 0 1-5.2 .9', width: 2.1 },
      { path: 'M10.8 10.6a1.8 1.8 0 0 1 3.4 0', width: 1.7 },
      ...crossedOut('M5.8 7.4L18.2 17.4'),
    ],
  },
  // A face with wide eyes and an open mouth.
  frightened: {
    background: '#7a45b8',
    layers: [
      {
        path: 'M12 4.2C7.6 4.2 5.4 7.4 5.6 11.2C5.8 16 8.8 20 12 20S18.2 16 18.4 11.2C18.6 7.4 16.4 4.2 12 4.2Z',
      },
      { path: disc(9.2, 10, 1.7), isGap: true },
      { path: disc(14.8, 10, 1.7), isGap: true },
      { path: 'M12 13a1.9 2.6 0 1 0 .01 0Z', isGap: true },
    ],
  },
  // An open hand.
  grappled: {
    background: '#bf5a1d',
    layers: [
      { path: 'M9 12V7.2M11.6 11V5.6M14.2 11V6.2M16.8 12V8.4', width: 2 },
      { path: 'M9 14.5L6.2 12', width: 2.2 },
      { path: 'M8 11.4H17.8V14.5Q17.8 19.4 13 19.4Q10.4 19.4 8.8 16.6Z' },
    ],
  },
  // A prohibition sign.
  incapacitated: {
    background: '#b02c2c',
    layers: [
      { path: disc(12, 12, 6.8), width: 2.4 },
      { path: 'M7.4 7.4L16.6 16.6', width: 2.4 },
    ],
  },
  // A person fading away in stripes.
  invisible: {
    background: '#2485a0',
    layers: [
      { path: disc(12, 8, 4) },
      { path: 'M4.8 19.4a7.2 6.4 0 0 1 14.4 0Z' },
      { path: 'M4 8.4H20M4 16.4H20', width: 1.7, isGap: true },
    ],
  },
  // A lightning bolt.
  paralyzed: {
    background: '#a18200',
    layers: [{ path: 'M14.2 3.8L6.6 13.2H11L9.6 20.2L17.4 10.4H12.8Z' }],
  },
  // A cracked boulder.
  petrified: {
    background: '#77776d',
    layers: [
      { path: 'M4.8 17.6L6.4 10.6L11 6L16.4 7.6L19.4 13L18.6 17.6Z' },
      { path: 'M12.4 6L10.8 10.4L13.8 12.6L12.4 17.6M10.8 10.4L7.4 12.4', width: 1.5, isGap: true },
    ],
  },
  // A flask.
  poisoned: {
    background: '#3a8a30',
    layers: [
      {
        path: 'M9 5H15M10.4 5V9.6L6.6 16.6Q5.8 18.8 8 18.8H16Q18.2 18.8 17.4 16.6L13.6 9.6V5',
        width: 1.8,
      },
      { path: 'M8.6 13.6H15.4L17.4 17.4L16 18.8H8L6.6 17.4Z' },
    ],
  },
  // A person lying on the ground.
  prone: {
    background: '#3568c4',
    layers: [
      { path: disc(6.6, 11.6, 2.3) },
      { path: 'M10.8 13H14.4L18.6 13.4', width: 3.2 },
      { path: 'M4.8 17.8H19.2', width: 1.8 },
    ],
  },
  // Links of a chain.
  restrained: {
    background: '#5f7420',
    layers: [
      { path: disc(7.2, 12, 3.4), width: 1.9 },
      { path: disc(16.8, 12, 3.4), width: 1.9 },
      { path: 'M8.6 12H15.4', width: 4.2, isGap: true },
      { path: 'M8.6 12H15.4', width: 1.9 },
    ],
  },
  // Stars before the eyes.
  stunned: {
    background: '#cc7a0c',
    layers: [
      {
        path: 'M9.6 7.4L11.2 11.2L15.3 11.5L12.2 14.2L13.1 18.2L9.6 16L6.1 18.2L7 14.2L3.9 11.5L8 11.2Z',
      },
      {
        path: 'M16.4 3.8L17.3 6L19.6 6.2L17.8 7.7L18.4 10L16.4 8.7L14.4 10L15 7.7L13.2 6.2L15.5 6Z',
      },
      { path: disc(17.8, 14.8, 1.3) },
    ],
  },
  // Zz.
  unconscious: {
    background: '#3a4a9c',
    layers: [
      { path: 'M5.8 10.4H12.4L5.8 18.4H12.4', width: 2.3 },
      { path: 'M14.2 5.4H18.4L14.2 10.6H18.4', width: 1.9 },
    ],
  },
  // A target.
  concentration: {
    background: '#0f8f74',
    layers: [{ path: disc(12, 12, 6.8), width: LINE }, { path: disc(12, 12, 2.7) }],
  },
  // A skull.
  dead: {
    background: '#33302e',
    layers: [
      {
        path: 'M12 4.4C7.6 4.4 5 7.2 5 10.8C5 13.2 6.2 14.8 8 15.6V19H16V15.6C17.8 14.8 19 13.2 19 10.8C19 7.2 16.4 4.4 12 4.4Z',
      },
      { path: disc(9.2, 11, 1.9), isGap: true },
      { path: disc(14.8, 11, 1.9), isGap: true },
      { path: 'M10.7 16.6V19.4M13.3 16.6V19.4', width: 1.1, isGap: true },
    ],
  },
};
