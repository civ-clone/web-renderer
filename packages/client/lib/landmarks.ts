import { Player, PlayerLandmark } from '@civ-clone/ui-protocol/types';
import { Notification } from '../game/NotificationQueue';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { tilesKey } from './landmarkLabels';

// The named parts of a game's map (#2124), as any plugin defines them with core-landmark: a river, a mountain range, a
//  plain, a sea. The page knows of each only what the player's own data holds: those they have seen any of, and of
//  each only the tiles they have seen. It words each by its id, from whichever package brings the text
//  (`Landmarks.<id>.name`), and says the same of them whoever defined them. Nothing here draws: which landmarks a tile
//  is part of, and the notices for those newly found, as data, which each interface shows its own way.

/** Where a tile is. */
export type LandmarkPlace = { x: number; y: number };

const isPlace = (tile: unknown): tile is LandmarkPlace =>
  Number.isInteger((tile as LandmarkPlace | null)?.x) &&
  Number.isInteger((tile as LandmarkPlace | null)?.y);

/**
 * A player's landmarks as they were sent, or `null` where they were sent none at all, which is not the same as having
 *  seen none (an empty list): a game whose map has no landmarks, or a player whose data hasn't come yet. Anything
 *  that isn't a landmark is left out, and so is a landmark's tile that isn't one.
 */
export const landmarksOf = (
  player: Pick<Player, 'landmarks'> | null | undefined
): PlayerLandmark[] | null =>
  Array.isArray(player?.landmarks)
    ? player!.landmarks.flatMap((landmark): PlayerLandmark[] =>
        typeof landmark?.id === 'string' &&
        landmark.id !== '' &&
        Array.isArray(landmark.tiles)
          ? [
              {
                id: landmark.id,
                kind: typeof landmark.kind === 'string' ? landmark.kind : '',
                ...(typeof landmark.name === 'string' && landmark.name !== ''
                  ? { name: landmark.name }
                  : {}),
                // As they were sent where every one is a tile, which they are unless something is wrong: there can
                //  be thousands, and this is read with each update of the game's data.
                tiles: (landmark.tiles as unknown[]).every(isPlace)
                  ? landmark.tiles
                  : (landmark.tiles as unknown[]).filter(isPlace),
              },
            ]
          : []
      )
    : null;

/**
 * An id as words, for a landmark nothing words: `three-kingdoms-yellow-river` is "Three Kingdoms Yellow River". Never
 *  shown where its plugin brings its name.
 */
export const readableId = (id: string): string =>
  id
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '')
    .map((word) => word.charAt(0).toLocaleUpperCase() + word.slice(1))
    .join(' ') || id;

// One of a landmark's own texts, from whichever package brings it, or '' where none does. An id is one part of the
//  key and never names a namespace.
const ownText = (id: string, part: string, values: object = {}): string =>
  plainText(`Landmarks.${id}.${part}`, {
    ...values,
    defaultValue: '',
    ns: 'default',
    nsSeparator: false,
  });

/**
 * What a landmark is called. One named during play says so itself (`name`): that is read as a translation's key
 *  first, and is otherwise the name as it stands. Any other is its plugin's `Landmarks.<id>.name`, or without that
 *  its id as words (`readableId`): a key is never shown.
 */
export const landmarkName = ({
  id,
  name,
}: Pick<PlayerLandmark, 'id' | 'name'>): string => {
  if (typeof name === 'string' && name !== '') {
    // A name may have anything in it ("Lake: Tai"), so it never names a namespace either. A key that holds other
    //  keys rather than words isn't a name's.
    const translated: unknown = plainText(name, {
      defaultValue: name,
      nsSeparator: false,
      returnObjects: true,
    });

    return typeof translated === 'string' && translated !== ''
      ? translated
      : name;
  }

  return ownText(id, 'name') || readableId(id);
};

/**
 * A landmark's name as it stands in a sentence, "the Yellow River": for one that carries a name of its own (named
 *  during play), that name as it stands, as nothing says how it reads in a sentence; otherwise its plugin's own
 *  (`Landmarks.<id>.named`), which a plugin gives wherever the page's pattern is wrong ("Lake Tai" takes no
 *  article); or the page's pattern ("the {{name}}").
 */
export const landmarkNamed = (
  landmark: Pick<PlayerLandmark, 'id' | 'name'>
): string => {
  const name = landmarkName(landmark);

  if (typeof landmark.name === 'string' && landmark.name !== '') {
    return name;
  }

  return (
    ownText(landmark.id, 'named', { name }) ||
    plainText('Landmarks.named', { name })
  );
};

// Which sorts come first where a tile is in several: what runs through before what it runs through, the river before
//  the plain it crosses. A sort that isn't listed goes between the two.
const THROUGH = ['river', 'strait', 'pass', 'canal', 'wall', 'road'],
  AROUND = ['sea', 'ocean', 'gulf', 'bay'],
  kindRank = (kind: string): number =>
    THROUGH.includes(kind) ? 0 : AROUND.includes(kind) ? 2 : 1;

/**
 * A landmark as the page holds it: what it is called, where each tile of it the player has seen is, and what says
 *  which tiles those are (`tilesKey`), for what is laid out along them to know when they are others.
 */
export type KnownLandmark = {
  id: string;
  kind: string;
  name: string;
  tiles: readonly LandmarkPlace[];
  seen: string;
};

const placeKey = (x: number, y: number): string => `${x},${y}`,
  // What changes when a player's landmarks do: which there are, what each is called, and which tiles are seen of
  //  each (`tilesKey`, a sum over them, which thousands of tiles cost little).
  fingerprint = (landmarks: PlayerLandmark[]): string =>
    landmarks
      .map(
        ({ id, kind, name, tiles }) =>
          `${id}:${kind}:${name ?? ''}:${tilesKey(tiles)}`
      )
      .join('|'),
  none: readonly KnownLandmark[] = Object.freeze([]);

/**
 * A player's landmarks, to ask about by tile: put together when it is given a list that differs from the last
 *  (`update`), and only read in between, so asking which landmarks a tile is part of costs one lookup however many
 *  tiles they cover.
 *
 * Where a tile is in several they come in a set order: what runs through (a river) first, then land (a plain, a
 *  mountain range), then water around it (a sea); within those, the one the player has seen less of first, as the
 *  smaller is the more particular; then by id.
 */
export class LandmarkModel {
  #at = new Map<string, KnownLandmark[]>();
  #byId = new Map<string, KnownLandmark>();
  #known: string | null = null;
  #version = 0;
  #whose = '';
  #offered = false;

  /**
   * Takes a player's landmarks as they are now (`landmarksOf`), or none. Whether anything had changed, so that it
   *  was put together again.
   */
  update(landmarks: PlayerLandmark[] | null, whose = ''): boolean {
    const known = `${whose}|${landmarks === null ? 'none' : ''}|${fingerprint(
      landmarks ?? []
    )}`;

    if (known === this.#known) {
      return false;
    }

    this.#known = known;
    this.#whose = whose;
    this.#offered = landmarks !== null;
    this.#version++;
    this.#at = new Map();
    this.#byId = new Map();

    const sorted = (landmarks ?? [])
      .map(
        (landmark): KnownLandmark => ({
          id: landmark.id,
          kind: landmark.kind,
          name: landmarkName(landmark),
          tiles: landmark.tiles,
          seen: tilesKey(landmark.tiles),
        })
      )
      // One sent twice is taken once.
      .filter(({ id }, index, all) =>
        all.slice(0, index).every((other) => other.id !== id)
      )
      .sort(
        (a, b) =>
          kindRank(a.kind) - kindRank(b.kind) ||
          a.tiles.length - b.tiles.length ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      );

    // In order, so each tile's list is in order too.
    sorted.forEach((landmark): void => {
      this.#byId.set(landmark.id, landmark);

      landmark.tiles.forEach(({ x, y }): void => {
        const key = placeKey(x, y),
          there = this.#at.get(key);

        if (there === undefined) {
          this.#at.set(key, [landmark]);
        } else if (!there.includes(landmark)) {
          there.push(landmark);
        }
      });
    });

    return true;
  }

  /** Goes up each time it is put together again: for what is worked out from it, to know when to work it out again. */
  get version(): number {
    return this.#version;
  }

  /** Whose landmarks these are: the player's id, as `update` was last given it. */
  get whose(): string {
    return this.#whose;
  }

  /**
   * Whether the player's data says anything of landmarks at all, even that they have seen none: so whether the
   *  game's map has any.
   */
  get offered(): boolean {
    return this.#offered;
  }

  /** How many landmarks the player has seen any of. */
  get size(): number {
    return this.#byId.size;
  }

  /** Every landmark the player has seen any of, in order. */
  all(): KnownLandmark[] {
    return [...this.#byId.values()];
  }

  /** The landmark called `id`, or `null` where the player has seen none of it. */
  landmark(id: string): KnownLandmark | null {
    return this.#byId.get(id) ?? null;
  }

  /** The tiles of landmark `id` the player has seen, in the order it was defined: none where they have seen none. */
  tilesOf(id: string): readonly LandmarkPlace[] {
    return this.#byId.get(id)?.tiles ?? [];
  }

  /** The landmarks the tile at `x`, `y` is part of, in order: none, for most tiles. */
  at(x: number, y: number): readonly KnownLandmark[] {
    return this.#at.get(placeKey(x, y)) ?? none;
  }

  /** What they are called, in the same order. */
  namesAt(x: number, y: number): string[] {
    return this.at(x, y).map(({ name }) => name);
  }
}

/**
 * The landmarks of the game on the page, where it has any: its player's, as `followLandmarks` keeps them, under
 *  `GAME_LANDMARKS`. There for what draws the game without being handed them, the map's layer above all, and gone
 *  with the game.
 */
export const landmarkModels = new Registry<LandmarkModel>(
  'landmarks',
  (model, id): void => {
    if (!(model instanceof LandmarkModel)) {
      throw new TypeError(`${id} must be a LandmarkModel.`);
    }
  }
);

export const GAME_LANDMARKS = 'game';

/** The landmarks of the game on the page, or `null` in a game with none. */
export const shownLandmarks = (): LandmarkModel | null =>
  landmarkModels.get(GAME_LANDMARKS) ?? null;

/**
 * Whether the game on the page is one whose map has landmarks: its player's data says which they have seen, even
 *  where that is none yet. So true from a game's start, and what hides and shows their names (Options, `n`, How to
 *  play) is there throughout it, not from the first one found.
 */
export const hasLandmarks = (): boolean => shownLandmarks()?.offered ?? false;

const changeListeners = new Set<() => void>();

/**
 * Calls `changed` whenever the landmarks of the game on the page have: one found, more of one seen, or the game's
 *  gone. Returns what stops it.
 */
export const onLandmarksChanged = (changed: () => void): (() => void) => {
  changeListeners.add(changed);

  return (): void => void changeListeners.delete(changed);
};

/** Says the landmarks of the game on the page have changed. One told that fails is logged, and the rest still told. */
export const landmarksChanged = (): void =>
  changeListeners.forEach((changed) => {
    try {
      changed();
    } catch (error) {
      console.error('Something following the landmarks failed:', error);
    }
  });

landmarkModels.onChange(landmarksChanged);

/** A tile's landmarks' names as one line, "Yellow River, North China Plain", or `null` for a tile in none. */
export const landmarksLine = (names: string[]): string | null =>
  names.length === 0 ? null : plainText('Landmarks.list', { names });

/**
 * Follows a page's players' landmarks from one update to the next, and says which are new since the last. Each
 *  player's are kept apart, by the player's id: a game passed from hand to hand shows one player's and then
 *  another's, and neither is told of what the other has found.
 *
 * The first list seen of a player is only taken note of: what they know as a game starts, as a save loads, or as they
 *  join part of the way through, they have found already. A player with no list at all (`null`) hasn't been seen
 *  yet; unless the game has `begun` for the page, when their data has come and says nothing of landmarks: then
 *  they have found none, so the first to be named during play is said.
 */
export class LandmarkWatch {
  #found = new Map<string, Set<string>>();

  next(
    player: string,
    landmarks: PlayerLandmark[] | null,
    begun = false
  ): PlayerLandmark[] {
    if (landmarks === null) {
      if (begun && !this.#found.has(player)) {
        this.#found.set(player, new Set());
      }

      return [];
    }

    const before = this.#found.get(player);

    if (before === undefined) {
      this.#found.set(player, new Set(landmarks.map(({ id }) => id)));

      return [];
    }

    const found = landmarks.filter(({ id }) => !before.has(id));

    found.forEach(({ id }) => before.add(id));

    // One sent twice is found once.
    return found.filter(
      ({ id }, index) => found.findIndex((other) => other.id === id) === index
    );
  }
}

/** The notice about a landmark found, by key. */
export const LANDMARK_FOUND = 'Landmark.found';

/** How many found together are each said on their own: any more are said as one. */
export const LANDMARKS_SAID_APART = 3;

// A tile of it the player has seen, for the notice's "Show on map": the middle one of those sent, which for a river
//  is part of the way along what they have seen of it rather than its end.
const placeOf = ({ tiles }: PlayerLandmark): { at?: LandmarkPlace } => {
  const tile = tiles[Math.floor((tiles.length - 1) / 2)];

  return tile === undefined ? {} : { at: { x: tile.x, y: tile.y } };
};

/**
 * The notices for landmarks newly found, as data, each held for the player to open: one each for up to three, which
 *  says the landmark's own words (`Landmarks.<id>.found`) or the page's ("You have found the Yellow River.") and
 *  can show a tile of it on the map; and for more than that one for them all, which names the first two and counts
 *  the rest, and shows the first.
 */
export const landmarkNotices = (found: PlayerLandmark[]): Notification[] => {
  if (found.length === 0) {
    return [];
  }

  if (found.length <= LANDMARKS_SAID_APART) {
    return found.map((landmark) => {
      const name = landmarkName(landmark),
        named = landmarkNamed(landmark);

      return {
        bubble: true,
        key: LANDMARK_FOUND,
        data: {
          landmark: landmark.id,
          landmarks: [landmark.id],
          title: name,
          text:
            ownText(landmark.id, 'found', { name, named }) ||
            plainText('Landmarks.found', { name, named }),
          ...placeOf(landmark),
        },
      };
    });
  }

  const [first, second] = found;

  if (first === undefined || second === undefined) {
    return [];
  }

  return [
    {
      bubble: true,
      key: LANDMARK_FOUND,
      data: {
        landmark: first.id,
        landmarks: found.map(({ id }) => id),
        title: plainText('Landmarks.found-several.title', {
          count: found.length,
        }),
        text: plainText('Landmarks.found-several', {
          first: landmarkNamed(first),
          second: landmarkNamed(second),
          count: found.length - 2,
        }),
        ...placeOf(first),
      },
    },
  ];
};

export default LandmarkModel;
