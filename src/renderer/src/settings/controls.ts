/** The texts are `settings.controls.<id>.keys` and `settings.controls.<id>.action`. */
export const CONTROL_GROUPS = [
  { who: 'master', ids: ['frame', 'masterPan', 'duplicate', 'delete'] },
  { who: 'player', ids: ['playerPan'] },
  {
    who: 'everyone',
    ids: [
      'zoom',
      'add',
      'free',
      'waypoint',
      'menu',
      'open',
      'step',
      'undo',
      'escape',
      'fullscreen',
    ],
  },
] as const;
