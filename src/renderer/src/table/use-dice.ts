import { useEffect, useRef, useState, type RefObject } from 'react';
import { activeScene, type GameState, type Roll } from '@shared/game/state';
import { WHOLE_VIEW, type DiceView } from '../dice/camera';
import { DiceStage } from '../dice/DiceStage';
import { anchorDice } from '../dice/map-anchor';
import type { GameClient } from '../game/game-client';
import type { MapView } from '../view/map-view';
import { DEFAULT_FRAME_COLOR } from './new-token';

/** Dice that wait longer than this are not worth watching; only their result is shown. */
const LONGEST_QUEUE = 2;
const DICE_STAY_MS = 5000;
const RESULT_STAYS_MS = 8000;

/**
 * Shows the dice of everyone's rolls one after another. The result of a roll appears only when its
 * dice have come to rest, or the ending would be given away.
 */
export function useDice(
  client: GameClient,
  state: GameState,
  view: MapView | undefined,
  animated: boolean,
): readonly [host: RefObject<HTMLDivElement | null>, settled: readonly Roll[]] {
  const hostRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ state, view, animated });
  /** Keeps the dice where they fell while the map moves beneath them. */
  const follow = useRef<() => void>(undefined);
  const [settled, setSettled] = useState<readonly Roll[]>([]);

  useEffect(() => {
    latest.current = { state, view, animated };
  }, [state, view, animated]);

  useEffect(() => view?.watch(() => follow.current?.()), [view]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const stage = DiceStage.create(host);
    const queue: Roll[] = [];
    const timers = new Set<number>();
    let isRunning = false;
    let disposed = false;
    let clearing: number | undefined;

    const later = (work: () => void, delay: number): number => {
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        work();
      }, delay);
      timers.add(timer);
      return timer;
    };
    const announce = (roll: Roll): void => {
      setSettled((rolls) => [...rolls, roll]);
      later(() => {
        setSettled((rolls) => rolls.filter(({ id }) => id !== roll.id));
      }, RESULT_STAYS_MS);
    };
    const show = async (roll: Roll): Promise<void> => {
      window.clearTimeout(clearing);
      const { view: map } = latest.current;
      const scene = activeScene(latest.current.state);
      const whole = (): DiceView => WHOLE_VIEW;
      const place = map && scene ? anchorDice(map, scene.grid.size) : whole;
      follow.current = () => {
        stage.setView(place());
      };
      stage.clear();
      follow.current();
      const color = latest.current.state.players[roll.userId]?.color ?? DEFAULT_FRAME_COLOR;
      try {
        await stage.roll({ id: roll.id, dice: roll.dice, color, skin: roll.skin });
      } catch (error) {
        console.error('The dice could not be shown', error);
      }
    };
    const run = async (): Promise<void> => {
      if (isRunning) return;
      isRunning = true;
      for (let roll = queue.shift(); roll && !disposed; roll = queue.shift()) {
        if (latest.current.animated && queue.length < LONGEST_QUEUE) await show(roll);
        // Leaving the table stops the dice in the middle of a roll.
        if (hostRef.current) announce(roll);
      }
      isRunning = false;
      if (!disposed) {
        clearing = later(() => {
          stage.clear();
        }, DICE_STAY_MS);
      }
    };
    const unsubscribe = client.on('roll', (roll) => {
      queue.push(roll);
      void run();
    });
    return () => {
      disposed = true;
      follow.current = undefined;
      unsubscribe();
      timers.forEach((timer) => {
        window.clearTimeout(timer);
      });
      stage.destroy();
    };
  }, [client]);

  return [hostRef, settled];
}
