import { useEffect } from 'react';
import { canMoveToken, type User } from '@shared/game/apply-command';
import type { GameState, Scene } from '@shared/game/state';
import type { Point } from '@shared/geometry';
import type { GameClient } from '../game/game-client';

interface ShortcutsOptions {
  readonly client: GameClient;
  readonly state: GameState;
  readonly user: User;
  readonly scene: Scene | undefined;
  readonly selection: ReadonlySet<string>;
  readonly onDuplicate: (ids: readonly string[]) => void;
  readonly onEscape: () => void;
}

const STEPS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

const TYPING = 'input, textarea, select, [contenteditable="true"]';

const isTyping = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && target.matches(TYPING);

/** Keys belong to whatever is being typed into or lies on top of the table. */
const isElsewhere = ({ target }: KeyboardEvent): boolean =>
  isTyping(target) || document.querySelector('dialog[open], :popover-open') !== null;

export function useShortcuts(options: ShortcutsOptions): void {
  useEffect(() => {
    const { client, state, user, scene, selection, onDuplicate, onEscape } = options;
    const ids = [...selection];

    const move = ({ x, y }: Point): void => {
      if (!scene) return;
      const { size } = scene.grid;
      const moves = ids
        .map((id) => state.tokens[id])
        .filter((token) => token !== undefined)
        .filter((token) => canMoveToken(state, user, token))
        .map((token) => ({ id: token.id, x: token.x + x * size, y: token.y + y * size }));
      if (moves.length) client.run({ type: 'token.move', moves });
    };
    // By the place of the key, so that they work in the Russian layout too.
    const withControl: Readonly<Record<string, (event: KeyboardEvent) => void>> = {
      KeyZ: ({ shiftKey }) => {
        if (shiftKey) client.redo();
        else client.undo();
      },
      KeyY: () => {
        client.redo();
      },
      KeyD: () => {
        onDuplicate(ids);
      },
    };
    const plain: Readonly<Record<string, () => void>> = {
      Escape: onEscape,
      Delete: () => {
        if (ids.length && user.role === 'master') client.run({ type: 'token.delete', ids });
      },
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      if (isElsewhere(event)) {
        // Out of the field first; the next press is for the table.
        if (event.key === 'Escape' && isTyping(event.target)) event.target.blur();
        return;
      }
      const step = STEPS[event.key];
      const action =
        event.ctrlKey || event.metaKey
          ? withControl[event.code]
          : (plain[event.key] ??
            (step && ids.length
              ? () => {
                  move(step);
                }
              : undefined));
      if (!action) return;
      event.preventDefault();
      action(event);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [options]);
}
