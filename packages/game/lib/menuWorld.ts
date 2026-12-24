// A game of computer players behind the main menu, on a random world, watched as
//  its civilisations find it. It runs in a worker of its own, which the page's own game never sees. What it sends is
//  queued and played back at a pace the eye can follow, holding the game's turns while there's plenty left to show,
//  and the camera goes from one happening to the next: drawing out as it pans, then slowly closing in. It's drawn flat,
//  in the map's pixel art, or in 3D where the 3D map's files are already in the browser's cache (`menuScene.ts`).

import { DataPatch, Tile } from '@civ-clone/ui-protocol/types';
import DataChanges from '@civ-clone/ui-client/lib/DataChanges';
import { GameState } from '@civ-clone/ui-client/game/GameState';
import { MapEvent } from '@civ-clone/ui-protocol/mapEvents';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import { ObserverState } from '@civ-clone/ui-protocol/observer';
import Request from '@civ-clone/core-data-client/Request';
import Transport from '@civ-clone/ui-client/Transport';
import {
  HEIGHT,
  MenuScene,
  PlanSceneFactory,
  Point,
  View,
  WIDTH,
  ground,
  planScenes,
} from './menuScene';

/** A worker to play the game in, and what ends it. */
export type MenuWorker = () => { transport: Transport; end: () => void };

const LESS_MOTION = '(prefers-reduced-motion: reduce)';

// Who's on the world.
const PLAYERS = 5,
  // How far round the world is, north to south, on the ground.
  DEPTH = (HEIGHT * Math.sqrt(3)) / 2,
  // The camera: how far off it starts, and closes to on arriving. How far it draws out on its way is the scene's.
  DISTANCE = 9,
  CLOSE = 5,
  // How long it takes to get somewhere (at least, at most, and for each tile of the way), and to close in once there.
  TRAVEL_LEAST = 3500,
  TRAVEL_MOST = 6000,
  TRAVEL_TILE = 200,
  CLOSING = 8000,
  // How long it rests, still, once close, before looking for something else.
  REST = 6000,
  // How often it turns on its way, where it can, and by how much at least and at most.
  TURNS = 0.65,
  TURN_LEAST = 0.5,
  TURN_MOST = 1.4,
  // How much it drifts round as it closes in, either way.
  DRIFT = 0.2,
  // What's this close together is one happening, to go and look at.
  SEEN = 6,
  // How far through its way there the camera counts as arrived.
  ARRIVED = 0.85,
  // The time between one unit's step and another's, between a unit's own steps, for a fight, and for a turn: the
  //  game plays no faster than this, so the worker's mostly idle.
  STAGGER = 350,
  STEP = 1100,
  FIGHT = 2200,
  TURN = 500,
  // The longest playing waits for the camera to get there.
  ARRIVE = TRAVEL_MOST + 1000,
  // The game's held with this much waiting to be shown, and let go with this little.
  HELD = 150,
  LET_GO = 30,
  // How often the camera's moved, at most.
  FRAME = 1000 / 30 - 2,
  // How long the art is given to arrive before the world's shown.
  SETTLE = 3500;

type Queued =
  | { kind: 'data'; data: ObjectMap }
  | { kind: 'patch'; patches: DataPatch[] }
  | { kind: 'event'; event: MapEvent }
  // The game's ending, once everything before it has been shown.
  | { kind: 'over' };

// A move of the camera's, `elapsed` of the way through `duration`.
type Shot = {
  from: View;
  to: View;
  elapsed: number;
  duration: number;
  // Whether it's on its way somewhere, to close in once there.
  travelling: boolean;
};

const wrap = (value: number, span: number): number =>
  ((value % span) + span) % span;

// The way from `from` to `to`, each way the short way round the world.
const towards = (from: Point, to: Point): Point => [
  wrap(to[0] - from[0] + WIDTH / 2, WIDTH) - WIDTH / 2,
  wrap(to[1] - from[1] + DEPTH / 2, DEPTH) - DEPTH / 2,
];

const apart = (from: Point, to: Point): number =>
  Math.hypot(...towards(from, to));

// Where `shot` has got to, easing off from where it was and into where it's going.
const along = ({ from, to, elapsed, duration }: Shot): View => {
  const t = Math.min(1, elapsed / duration),
    eased = t * t * (3 - 2 * t),
    by = towards(from.focus, to.focus);

  return {
    focus: [
      wrap(from.focus[0] + by[0] * eased, WIDTH),
      wrap(from.focus[1] + by[1] * eased, DEPTH),
    ],
    yaw: from.yaw + (to.yaw - from.yaw) * eased,
    distance: from.distance + (to.distance - from.distance) * eased,
  };
};

const either = (): number => (Math.random() < 0.5 ? -1 : 1);

const placeOf = (event: MapEvent): Point =>
  ground(event.kind === 'moved' ? event.to : event.defender.tile);

const watch = (
  createScene: PlanSceneFactory,
  worker: MenuWorker,
  menu: HTMLElement,
  // Told when the game's ending has been shown.
  over: () => void
): (() => void) => {
  const holder = document.createElement('div'),
    style = document.createElement('style'),
    { transport, end: endWorker } = worker(),
    changes = new DataChanges(),
    queue: Queued[] = [],
    // When each unit last stepped, so its next step waits for the walk.
    stepped = new Map<string, number>(),
    motion = window.matchMedia(LESS_MOTION);

  // Behind the menu by coming first in the document, and the menu's panel, not otherwise positioned, is over it.
  //  The classic menu has no panel, only its text, so the picture's dimmed behind it.
  style.textContent = `#mainmenu.has-battle { position: relative; }
#mainmenu > .menu-battle { position: absolute; inset: 0; overflow: hidden; pointer-events: none; opacity: 0; transition: opacity 3s; }
#mainmenu > .menu-battle canvas { display: block; }
#mainmenu.has-battle > .ui-title-menu-panel { position: relative; }
#mainmenu:not(.ui-title-menu) > .menu-battle { filter: brightness(0.45); }`;
  holder.className = 'menu-battle';
  holder.setAttribute('aria-hidden', 'true');
  menu.classList.add('has-battle');
  menu.prepend(style, holder);

  let scene: MenuScene | null = null,
    state: GameState | null = null,
    disposed = false,
    held = false,
    // Whether the view asked for, everyone's together, is the one being sent.
    together = false,
    asked = '',
    view: View = { focus: [0, 0], yaw: 0, distance: DISTANCE },
    shot: Shot | null = null,
    rested = 0,
    ready = 0,
    turn = 0,
    frame = 0,
    last = 0,
    shown = 0,
    waited = 0;

  const end = (): void => {
    if (disposed) {
      return;
    }

    disposed = true;
    gone.disconnect();
    motion.removeEventListener('change', stilled);
    cancelAnimationFrame(frame);
    window.clearTimeout(shown);
    endWorker();
    state?.dispose();
    scene?.dispose();
    queue.length = 0;
    holder.remove();
    style.remove();
    menu.classList.remove('has-battle');
  };

  // Gone with the menu as soon as it is, which a hidden tab's frames wouldn't say.
  const gone = new MutationObserver((): void => {
    if (!menu.isConnected) {
      end();
    }
  });

  gone.observe(document.body, { childList: true, subtree: true });

  // Less motion, asked for while it's playing.
  const stilled = (): void => {
    if (motion.matches) {
      end();
    }
  };

  motion.addEventListener('change', stilled);

  // A picture isn't worth leaving half-made: the menu's own comes back.
  const failed = (error: unknown): void => {
    console.warn(error);
    end();
  };

  const hold = (): void => {
    if (!held && queue.length >= HELD) {
      held = true;
      transport.send('pause', null);
    } else if (held && queue.length <= LET_GO) {
      held = false;
      transport.send('resume', null);
    }
  };

  const build = (data: ObjectMap): void => {
    const current = (state = new GameState(data, {
        changes,
        tiles: {
          queueTile: (tile: Tile): void => scene?.queueTile(tile),
          setTiles: (tiles: Tile[], changed: boolean): void =>
            scene?.setTiles(tiles, changed),
        },
      })),
      { player } = current.data(),
      first = player.units[0]?.tile;

    view = {
      focus: ground(first ?? { x: WIDTH / 2, y: HEIGHT / 2 }),
      yaw: 0,
      distance: DISTANCE,
    };
    scene = createScene({
      holder,
      transport,
      world: player.world,
      playerId: () => current.data().player.id,
    });
    redraw();
    scene.show(view);
    shown = window.setTimeout(() => {
      holder.style.opacity = '1';
    }, SETTLE);
  };

  // Every tile drawn again, as a whole game's data calls for.
  const redraw = (): void => {
    state!.data().player.world.tiles.forEach((tile) => scene!.queueTile(tile));
    scene!.releaseTiles();
  };

  // Where the most's about to happen: a fight counts for more than a step, what's close together adds up, and somewhere
  //  new for more than where the camera already is.
  const look = (): Point | null => {
    const coming = queue.slice(0, HELD).flatMap((item) =>
      item.kind === 'event'
        ? [
            {
              at: placeOf(item.event),
              worth: item.event.kind === 'battle' ? 8 : 1,
            },
          ]
        : []
    );

    let best: Point | null = null,
      most = 0;

    coming.forEach(({ at }) => {
      const worth = coming.reduce(
        (total, other) =>
          apart(at, other.at) <= SEEN / 2 ? total + other.worth : total,
        0
      );

      const weighted = apart(view.focus, at) <= SEEN ? worth * 0.5 : worth;

      if (weighted > most) {
        best = at;
        most = weighted;
      }
    });

    return best;
  };

  // The camera sets off for somewhere else, drawing out and perhaps turning as it goes; or, with nowhere else to go,
  //  closes in where it is.
  const leave = (): void => {
    const at = look();

    if (at === null) {
      return;
    }

    const far = apart(view.focus, at),
      yaw = wrap(view.yaw, Math.PI * 2);

    view = { ...view, yaw };
    waited = 0;

    if (far <= SEEN / 2) {
      // Already here: in closer, if it isn't.
      if (view.distance > CLOSE) {
        shot = closing({ ...view, focus: at });
      } else {
        rested = 0;
      }

      return;
    }

    shot = {
      from: view,
      to: {
        focus: at,
        yaw:
          scene!.turns && Math.random() < TURNS
            ? yaw +
              either() * (TURN_LEAST + Math.random() * (TURN_MOST - TURN_LEAST))
            : yaw,
        distance: scene!.furthest,
      },
      elapsed: 0,
      duration: Math.min(
        TRAVEL_MOST,
        Math.max(TRAVEL_LEAST, far * TRAVEL_TILE)
      ),
      travelling: true,
    };
  };

  const closing = (to: View): Shot => ({
    from: view,
    to: {
      focus: to.focus,
      yaw: view.yaw + (scene!.turns ? either() * DRIFT : 0),
      distance: CLOSE,
    },
    elapsed: 0,
    duration: CLOSING,
    travelling: false,
  });

  // The camera's moved on by `by`: along its shot, or resting until it's time for the next.
  const direct = (by: number): void => {
    if (shot === null) {
      rested += by;

      if (rested >= REST) {
        leave();
      }

      return;
    }

    shot.elapsed += by;
    view = along(shot);
    scene!.show(view);

    if (shot.elapsed >= shot.duration) {
      shot = shot.travelling ? closing(view) : null;
      rested = 0;
    }
  };

  // What's next is shown, as far as the next thing seen that has to be waited for.
  const play = (now: number): void => {
    while (queue.length > 0 && now >= ready) {
      const item = queue[0]!;

      if (item.kind === 'event') {
        const at = placeOf(item.event);

        // Where the camera's on its way to waits until it's nearly there, though not for ever.
        if (
          shot?.travelling &&
          shot.elapsed < shot.duration * ARRIVED &&
          apart(shot.to.focus, at) <= SEEN
        ) {
          waited ||= now;

          if (now - waited < ARRIVE) {
            return;
          }
        }

        // What's in view is given time; the rest passes at once.
        if (apart(view.focus, at) <= scene!.inView(view)) {
          const unit =
              item.event.kind === 'moved' ? item.event.unit.id : undefined,
            free = unit === undefined ? 0 : (stepped.get(unit) ?? -STEP) + STEP;

          if (now < free) {
            ready = free;

            return;
          }

          waited = 0;
          scene!.mapEvent(item.event);

          if (unit === undefined) {
            ready = now + FIGHT;
          } else {
            stepped.set(unit, now);
            ready = now + STAGGER;
          }
        }

        waited = 0;
        queue.shift();

        continue;
      }

      queue.shift();

      if (item.kind === 'over') {
        over();

        return;
      }

      if (item.kind === 'data') {
        state!.replace(item.data);
        redraw();
      } else {
        state!.applyPatches(item.patches);
        scene!.releaseTiles();
      }

      const playing = Number(state!.data().turn?.value ?? 0);

      if (playing !== turn) {
        turn = playing;
        stepped.clear();
        changes.notify(state!.data());
        ready = now + TURN;
      }
    }
  };

  const tick = (now: number): void => {
    frame = requestAnimationFrame(tick);

    // Another screen's up: nothing's shown, so the game's left held.
    if (scene === null || !menu.classList.contains('active')) {
      return;
    }

    if (now - last < FRAME) {
      return;
    }

    // No more than a tenth of a second at once, so it doesn't leap after time away.
    const by = Math.min(now - last, 100);

    last = now;

    try {
      direct(by);
      play(now);
      hold();
      scene.draw();
    } catch (error) {
      failed(error);
    }
  };

  const queued = (item: Queued): void => {
    queue.push(item);
    hold();
  };

  transport.receive('observer', ({ players, view }: ObserverState): void => {
    const all = players.map(({ id }) => id),
      seen = view.kind === 'players' ? view.playerIds : [];

    together = all.length > 0 && all.every((id) => seen.includes(id));

    // Everyone's knowledge together, so the fog draws back as any of them explores; asked for again only as who's
    //  playing changes.
    if (!together && asked !== all.join()) {
      asked = all.join();
      transport.send('observe', {
        view: { kind: 'players', playerIds: all },
      });
    }
  });
  transport.receive('gameData', (data: ObjectMap): void => {
    if (state !== null) {
      queued({ kind: 'data', data });

      return;
    }

    // Not once the menu's on its way out: the haze the map sets is the page's one, which the game's map has by then.
    if (together && menu.isConnected && menu.classList.contains('active')) {
      try {
        build(data);
      } catch (error) {
        failed(error);
      }
    }
  });
  transport.receive('gameDataPatch', (patches: DataPatch[]): void => {
    if (state !== null) {
      queued({ kind: 'patch', patches });
    }
  });
  transport.receive('mapEvent', (event: MapEvent): void => {
    if (state !== null) {
      queued({ kind: 'event', event });
    }
  });
  transport.receive('gameOver', (): void => {
    if (state !== null) {
      queued({ kind: 'over' });
    }
  });
  transport.receive('workerError', ({ message }): void => failed(message));

  transport
    .request(
      new Request('setOptions', {
        topologyId: 'hex-odd-r',
        earth: false,
        width: WIDTH,
        height: HEIGHT,
        ruleSets: [],
        seats: Array.from({ length: PLAYERS }, () => ({ kind: 'computer' })),
      })
    )
    .then(() => {
      if (!disposed) {
        transport.send('start', null);
      }
    })
    .catch(failed);

  frame = requestAnimationFrame(tick);

  return end;
};

/**
 * The game behind the `menu`, or nothing where less motion's asked for: the menu's picture stays. Resolves how to
 *  take it down.
 */
export const menuWorld = async (
  menu: HTMLElement,
  worker: MenuWorker
): Promise<() => void> => {
  const motion = window.matchMedia(LESS_MOTION);

  if (motion.matches) {
    return () => {};
  }

  const nextScene = await planScenes();

  // Asked for, or the menu left, while the art was on its way.
  if (
    motion.matches ||
    !menu.isConnected ||
    !menu.classList.contains('active')
  ) {
    return () => {};
  }

  // One world after another, each new game in a worker of its own.
  let end: () => void = () => {};

  const begin = (): void => {
    end = watch(nextScene(), worker, menu, (): void => {
      end();
      begin();
    });
  };

  begin();

  return (): void => end();
};

export default menuWorld;
