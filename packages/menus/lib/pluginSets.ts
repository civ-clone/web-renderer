import plainText from '@civ-clone/ui-platform/lib/plainText';
import PluginSets, {
  AddOnOption,
  PluginSetOption,
  PluginSetsAnswer,
} from '@civ-clone/ui-protocol/Requests/PluginSets';
import {
  bundledTilesets,
  installedTilesets,
  interfaceTileset,
  isHosted,
  setRuleSetTileset,
} from '@civ-clone/ui-assets/lib/tilesets';
import {
  MapArt,
  retryHostedTilesets,
} from '@civ-clone/ui-assets/lib/installPacks';
import {
  GameChoice,
  GameSetupPreset,
  gameOf,
  SetupData,
  requestSetupData,
} from '@civ-clone/ui-client/lib/gameSetup';
import { setRuleSetMap } from '@civ-clone/ui-client/lib/map3dChoice';
import { lastNewGame } from '@civ-clone/ui-client/lib/lastNewGame';
import ChoosePluginSet from '@civ-clone/ui-protocol/Requests/ChoosePluginSet';
import WorldSizes from '@civ-clone/ui-protocol/Requests/WorldSizes';
import { TopologyId } from '@civ-clone/ui-client/lib/topologyFor';
import Transport from '@civ-clone/ui-client/Transport';
import { isReplaceable } from '@civ-clone/ui-client/ReplaceableTransport';
import { tell } from '@civ-clone/ui-client/lib/messages';
import { RequestFailed } from '@civ-clone/core-data-client/AbstractTransport';
import { gameName } from './gameNames';
import { unsupportedGridMessage } from './savedGame';
import { t } from 'i18next';

// Which game a new game is (#668): civ.one's own rules, or another game's, drawn with that game's art where the player
//  has imported it from their own copy (Civ2's), and otherwise with civ.one's own pixel art. The worker says which sets
//  there are; the page says which art it has, and offers a set that needs art once some of it is there. With nothing
//  more to offer than the default, New Game asks nothing more than it always has.

/** The games New Game offers, and the set the worker has fixed already, if any. */
export type GameChoices = {
  /** The default set first, then each set with some of its art here. One game means nothing to choose. */
  games: PluginSetOption[];
  /**
   * Every set the worker offers that New Game does (#2352), in its order: the games, and the original rules of a game
   *  that has them beside its own (#1248), which the setup offers as that game's Original rules rather than as a game
   *  of its own.
   */
  sets: PluginSetOption[];
  default: string;
  /** The set the worker has fixed, which may be one New Game doesn't offer (#2352): it is then none of `sets`. */
  chosen: string | null;
  /** The add-ons a game can be played with on top of a set (#1817), none from a worker or a build that has none. */
  addOns: AddOnOption[];
  /** The add-ons fixed with `chosen`, and the plugins that came with them: none until something fixes a game. */
  chosenAddOns: string[];
  chosenAlso: string[];
};

// The add-ons the build has (`src/js/addOns.ts`, written by `buildPluginList.js`), by id: the page can't ask the worker
//  which there are without asking it which games there are, which `mayOfferOtherGames` is there to avoid.
let installedAddOns: string[] = [];

/** Says which add-ons are installed (#1817): the page's entry gives the ones the build has. None, unless it does. */
export const setInstalledAddOns = (ids: string[]): void => {
  installedAddOns = [...ids];
};

// The game a new game is unless another is chosen, which needs no art of its own: a build that doesn't say has none.
let defaultPluginSet: string | null = null;

/** Says which set is the default game's (`civ-clone.defaultSet`), which the page's entry has from the build. */
export const setDefaultPluginSet = (id: string): void => {
  defaultPluginSet = id;
};

// The sets the build has that New Game doesn't offer (`src/js/addOns.ts`), by id, known here for the same reason.
let unofferedSets: string[] = [];

/**
 * Says which sets New Game doesn't offer (#2352): the page's entry gives the ones the build has. None, unless it does.
 *  While there is one, the worker may have played it, so it is asked what it has before a new game (`mayOfferOtherGames`).
 */
export const setUnofferedSets = (ids: string[]): void => {
  unofferedSets = [...ids];
};

// Those of them this page offers all the same, as its address asks for them (`?civ3=1`).
let askedForSets: string[] = [];

/** Says which of the sets New Game doesn't offer this page does. None, unless it says so. */
export const setAskedForSets = (ids: string[]): void => {
  askedForSets = [...ids];
};

/**
 * The ids of every art pack that is installed: those imported, and those that ship with civ.one, which are installed
 *  until their sheet fails to load (`installPacks`), whether or not it has been fetched yet.
 */
export const presentTilesets = (): string[] =>
  installedTilesets().map(({ id }) => id);

/**
 * Whether there can be another game to offer: once there is art beyond the interface's, which every game has, as a
 *  game that needs art of its own is drawn with another game's (Civ2's, imported) or civ.one's own isometric pixel art,
 *  which ships with it (#1063), or while an add-on is installed (#1817), whose tickbox the worker has to be asked for,
 *  or a set New Game doesn't offer (#2352), which the worker may have played: asked, it says so, and is replaced for an
 *  ordinary game. Until then, nothing is asked of the worker, and nothing has been chosen there, so New Game, Earth and
 *  the setup go on as they always have.
 */
export const mayOfferOtherGames = (): boolean =>
  installedAddOns.length > 0 ||
  unofferedSets.length > 0 ||
  installedTilesets().some((tileset) => tileset.id !== interfaceTileset().id);

/**
 * What New Game offers, from the worker's answer: the default, then the sets drawn with art of their own. A set that is
 *  another's original rules (#1248) isn't a game of its own: it's offered beneath that game in the setup, so New Game
 *  offers each game once, with its enhanced rules, as every new game has been played with (the first part of #1247).
 *  A set New Game doesn't offer (#2352) is left out of both, so nothing made from these lists it, preselects it or
 *  plays it: a worker that has it fixed (`chosen`) is replaced for whichever game is played, the default unless another
 *  is picked.
 */
export const gameChoices = ({
  sets: every,
  default: defaultSet,
  chosen,
  addOns,
  chosenAddOns,
  chosenAlso,
}: PluginSetsAnswer): GameChoices => {
  const sets = every.filter(
      ({ id, offered }) => offered !== false || askedForSets.includes(id)
    ),
    originals = new Set(
      sets.flatMap(({ original }) =>
        typeof original === 'string' ? [original] : []
      )
    ),
    games = sets.filter(({ id }) => !originals.has(id) || id === defaultSet);

  return {
    sets,
    games: [
      ...games.filter(({ id }) => id === defaultSet),
      ...games.filter(
        ({ id, tileset }) => id !== defaultSet && tileset !== null
      ),
    ],
    default: defaultSet,
    chosen,
    addOns: addOns ?? [],
    chosenAddOns: chosenAddOns ?? [],
    chosenAlso: chosenAlso ?? [],
  };
};

/**
 * Asks the worker which games there are, for the art here. Loads nothing. Art that ships but couldn't be loaded as the
 *  page started is tried again first (#1193), so a game drawn with it is offered once it can be.
 */
export const askGameChoices = async (
  transport: Transport
): Promise<GameChoices> => {
  await Promise.all(
    [...new Set(bundledTilesets().map(({ grid }) => grid))].map((grid) =>
      retryHostedTilesets(grid)
    )
  );

  return gameChoices(
    await transport.request(new PluginSets(presentTilesets()))
  );
};

/**
 * A save refused as none of the art its map is drawn with is here: going back to the menu, to import some or to load it
 *  again once online, helps, where trying again at once may only refuse it again (#1193).
 */
export class SaveArtMissing extends Error {}

/**
 * Has a saved game's map drawn with the art its rule set names (`setRuleSetTileset`), as a new game with it is
 *  (`playGame`), before it loads (#1114): `pluginSet` is the set the save names, if any, and `topologyId` its map's
 *  grid. The worker is asked with the art here, and names the set's own it has (Civ2's, or else the pixel art). Asking
 *  loads nothing. A save whose rules have art of their own for its grid, none of which is here (whatever there is for
 *  other grids, #1266), is refused, saying which to import and what couldn't be loaded, as the worker says when
 *  asked as if every pack there is were here: unless `retry`, given, installs some of it first, as `prepareSavedMapArt`
 *  has it try again the sheets of the art that ships which failed as the page started, and the worker is asked again.
 *  With a worker that can't say, a save of the default game, whose rules need no art of their own, is drawn with the
 *  player's choice for its grid, and any other is refused.
 */
export const followSavedRuleSet = async (
  transport: Transport,
  pluginSet: unknown,
  topologyId: string,
  retry: () => Promise<MapArt['failed']> = async () => []
): Promise<void> => {
  setRuleSetTileset(null);
  setRuleSetMap(null);

  if (typeof pluginSet !== 'string') {
    return;
  }

  const ask = async (
    tilesets: string[]
  ): Promise<PluginSetOption | undefined> =>
    (await transport.request(new PluginSets(tilesets))).sets.find(
      ({ id }) => id === pluginSet
    );

  const onItsGrid = (ids: string[]): string[] =>
      ids.filter((id) => gridOf(id) === topologyId),
    // Rules that need no art, or have some here for the save's grid.
    drawable = (option: PluginSetOption | undefined): boolean =>
      option !== undefined &&
      (gameTilesets(option).length === 0 ||
        onItsGrid(gameTilesets(option)).length > 0);

  let here: PluginSetOption | undefined,
    // The set's art for the save's grid, were every pack here: asked only when there's none of it.
    wanted: string[] = [],
    failed: MapArt['failed'] = [];

  try {
    here = await ask(presentTilesets());

    // None of its art for that grid here: the art that ships tried again, and the worker asked again if any is now.
    if (!drawable(here)) {
      const before = presentTilesets().join();

      failed = await retry();

      if (presentTilesets().join() !== before) {
        here = await ask(presentTilesets());
      }
    }

    if (!drawable(here)) {
      wanted = onItsGrid(
        gameTilesets(await ask(bundledTilesets().map(({ id }) => id)))
      );
    }
  } catch (error) {
    console.error(error);

    if (pluginSet === defaultPluginSet) {
      return;
    }

    throw new Error(
      t('SavedGame.rules-art-unknown', {
        game: gameName(pluginSet),
        error: (error as Error)?.message ?? String(error),
      })
    );
  }

  // Rules with no art of their own for the grid leave it to the player's choice.
  if (wanted.length > 0) {
    throw savedArtMissing(pluginSet, topologyId, wanted, failed);
  }

  // Every pack of its own here, for the save's grid's to be found among them (#1249).
  setRuleSetTileset(gameTilesets(here));
  // And on the map they start on, for a player who has chosen none.
  setRuleSetMap(here?.map ?? null);
};

// Why a save of `pluginSet` on `topologyId`'s grid is refused, when none of `wanted`, its rules' art, is here: which of
//  them can be imported, and which that ships couldn't be loaded, and why, of those `failed`.
const savedArtMissing = (
  pluginSet: string,
  topologyId: string,
  wanted: string[],
  failed: MapArt['failed']
): Error => {
  const imported = bundledTilesets().find(
      (tileset) => wanted.includes(tileset.id) && !isHosted(tileset)
    ),
    [unloaded] = failed.filter(({ tileset }) => wanted.includes(tileset.id));

  if (unloaded === undefined) {
    return new SaveArtMissing(
      t('SavedGame.needs-rules-art', {
        game: gameName(pluginSet),
        tileset: imported?.name ?? wanted[0],
      })
    );
  }

  const said = {
    grid: t(`Grid.${topologyId}`, { defaultValue: topologyId }),
    art: unloaded.tileset.name,
    reason: unloaded.reason,
  };

  return new SaveArtMissing(
    imported === undefined
      ? t('SavedGame.art-not-loaded', said)
      : t('SavedGame.art-not-loaded-or-import', {
          ...said,
          tileset: imported.name,
        })
  );
};

/**
 * Why a save of `pluginSet` on `topologyId`'s grid is refused once the art its map would be drawn with couldn't be
 *  loaded, `failed`: said as for a save none of whose rules' art is here (`followSavedRuleSet`), or, for rules with
 *  none of their own for the grid, as any map on it.
 */
export const savedArtFailed = async (
  transport: Transport,
  pluginSet: unknown,
  topologyId: string,
  failed: MapArt['failed']
): Promise<Error> => {
  let wanted: string[] = [];

  if (typeof pluginSet === 'string') {
    try {
      const { sets } = await transport.request(
        new PluginSets(bundledTilesets().map(({ id }) => id))
      );

      wanted = gameTilesets(sets.find(({ id }) => id === pluginSet)).filter(
        (id) => gridOf(id) === topologyId
      );
    } catch (error) {
      // Which art to import can't be said for its rules; what couldn't be loaded still can.
      console.error(error);
    }
  }

  return wanted.length > 0
    ? savedArtMissing(pluginSet as string, topologyId, wanted, failed)
    : new SaveArtMissing(unsupportedGridMessage(topologyId, failed));
};

// Named here too for what has always imported it from here.
export { gameName };

/** The art packs a game is drawn with on this page, first first: every one of its own (#1249), or, from an older worker, the one. */
export const gameTilesets = (
  game: Pick<PluginSetOption, 'tileset' | 'tilesets'> | undefined
): string[] =>
  game?.tilesets ??
  (game?.tileset === null || game?.tileset === undefined ? [] : [game.tileset]);

const gridOf = (id: string): TopologyId | null =>
  (bundledTilesets().find((tileset) => tileset.id === id)?.grid ??
    null) as TopologyId | null;

/**
 * The grid a game with `game` starts on: its first art pack's, when it has art of its own (Civ2's isometric grid), or
 *  null for one played on whatever grid the player picks.
 */
export const gameGrid = (
  game: Pick<PluginSetOption, 'tileset' | 'tilesets'> | undefined
): TopologyId | null => {
  const [first] = gameTilesets(game);

  return first === undefined ? null : gridOf(first);
};

/**
 * The grids a game with `game` can be played on (#1249): those its art packs here are for, its own first (Civ2's
 *  isometric, then the pixel art's square and hex), or null for any.
 */
export const gameGrids = (
  game: Pick<PluginSetOption, 'tileset' | 'tilesets'> | undefined
): TopologyId[] | null => {
  const ids = gameTilesets(game);

  if (ids.length === 0) {
    return null;
  }

  return ids.reduce((grids: TopologyId[], id) => {
    const grid = gridOf(id);

    return grid === null || grids.includes(grid) ? grids : [...grids, grid];
  }, []);
};

/** The add-ons the set `id` is played with, which can't be cleared: none for a set there isn't, or from an older worker. */
export const coreAddOnsOf = (
  { sets }: Partial<Pick<GameChoices, 'sets'>>,
  id: string
): string[] => (sets ?? []).find((set) => set.id === id)?.coreAddOns ?? [];

/**
 * The add-ons a new game of the set `id` has ticked unless the player clears them (#2298): none for a set there isn't,
 *  or from an older worker.
 */
export const defaultAddOnsOf = (
  { sets }: Partial<Pick<GameChoices, 'sets'>>,
  id: string
): string[] => (sets ?? []).find((set) => set.id === id)?.defaultAddOns ?? [];

/**
 * The add-ons of `wanted` that a game with the set `id` can have (#1817): the set's core add-ons first, then its
 *  default add-ons but those the player has cleared (`cleared`, #2298), then the rest in the order asked for, those
 *  offered for the set, and not one that can't be ticked with another kept before it.
 */
export const usableAddOns = (
  choices: Pick<GameChoices, 'addOns'> & Partial<Pick<GameChoices, 'sets'>>,
  id: string,
  wanted: string[] = [],
  cleared: string[] = []
): string[] => {
  const { addOns } = choices,
    kept: AddOnOption[] = [];

  [
    ...new Set([
      ...coreAddOnsOf(choices, id),
      ...defaultAddOnsOf(choices, id).filter(
        (addOn) => !cleared.includes(addOn)
      ),
      ...wanted,
    ]),
  ].forEach((addOn) => {
    const offered = addOns.find(
      (option) => option.id === addOn && option.sets.includes(id)
    );

    if (
      offered !== undefined &&
      !kept.some(
        (other) =>
          other.conflictsWith.includes(addOn) ||
          offered.conflictsWith.includes(other.id)
      )
    ) {
      kept.push(offered);
    }
  });

  return kept.map(({ id }) => id);
};

/**
 * Makes the worker's game, the set `id` with the add-ons ticked on it (#1817), before anything is asked of it. A worker
 *  that has fixed another game (another set, or the same with other add-ons) is replaced with a new one, as plugins
 *  can't be unloaded (`ReplaceableTransport`); one that hasn't fixed any is told which, unless it is the default
 *  without add-ons, and with none of its own (#2298), which the setup's first question loads as it always has. The request is the first the new worker
 *  gets: any other would fix the default.
 */
export const playGame = async (
  transport: Transport,
  id: string,
  choices: Pick<GameChoices, 'default' | 'chosen'> &
    Partial<Pick<GameChoices, 'games' | 'sets' | 'chosenAddOns'>>,
  addOns: string[] = []
): Promise<void> => {
  // Its map drawn with the art its rule set names, when it names some (#1063, decision 2 of docs/asset-library.md).
  const set = (choices.sets ?? choices.games)?.find((game) => game.id === id);

  setRuleSetTileset(gameTilesets(set));
  // And on the map they start on, for a player who has chosen none.
  setRuleSetMap(set?.map ?? null);

  // What a set is played with when it's asked for alone: its core and default add-ons (#2298).
  const unaskedFor = (set: string): string =>
      JSON.stringify(
        [
          ...new Set([
            ...coreAddOnsOf(choices, set),
            ...defaultAddOnsOf(choices, set),
          ]),
        ].sort()
      ),
    wanted = [...new Set(addOns)].sort(),
    fixed = [...(choices.chosenAddOns ?? [])].sort(),
    // A worker that has fixed no game plays the default when asked nothing, as it always has, but is told the default
    //  is wanted when it has add-ons of its own, so that it is the setup that fixes them.
    asksNothing =
      id === choices.default &&
      wanted.length === 0 &&
      unaskedFor(choices.default) === '[]';

  if (
    choices.chosen === null
      ? asksNothing
      : choices.chosen === id &&
        JSON.stringify(wanted) === JSON.stringify(fixed)
  ) {
    return;
  }

  if (choices.chosen !== null) {
    if (!isReplaceable(transport)) {
      throw new Error(
        `The ${choices.chosen} rules are loaded already, and this page can't start a new worker for the ${id} rules.`
      );
    }

    transport.replace();
  }

  if (!asksNothing) {
    // A set alone, as it always was, where none is wanted and it has none of its own; otherwise exactly those wanted,
    //  none included, as a set alone would have its default ones.
    await transport.request(
      new ChoosePluginSet(
        id,
        wanted.length === 0 && unaskedFor(id) === '[]' ? undefined : wanted
      )
    );
  }
};

/**
 * The game to preselect: the one asked for, or the one chosen last on this page, while it is still one to choose, or
 *  the default. Among New Game's games, a game's original rules (#1248) are that game, by the set it is offered as: a
 *  save of Civ2's original rules, or its Original rules picked in the setup, starts New Game on Civilization II. The
 *  setup, among every set, keeps the set itself.
 */
export const preselectedGame = (
  choices: GameChoices,
  asked?: string,
  // What it may be: the games, as New Game asks, or every set, as the setup offers a game's original rules too.
  among: PluginSetOption[] = choices.games
): string =>
  [asked, choices.chosen]
    .flatMap((id) =>
      id == null
        ? []
        : [
            id,
            ...choices.sets
              .filter(({ original }) => original === id)
              .map(({ id }) => id),
          ]
    )
    .find((id) => among.some((game) => game.id === id)) ?? choices.default;

/**
 * The games the setup offers (#1248), from what the worker offers: each by the set its card plays (a game with
 *  original rules beside its own, by its own), and each game's original rules by its set. A set that is a game's
 *  original isn't a game of its own.
 */
export const setupGames = ({
  games,
  sets,
}: Pick<GameChoices, 'games' | 'sets'>): Pick<
  GameChoice,
  'games' | 'originals'
> => {
  const originals: { [set: string]: string } = {};

  sets.forEach(({ id, original }) => {
    if (typeof original === 'string') {
      originals[id] = original;
    }
  });

  const isOriginal = (id: string): boolean =>
    Object.values(originals).includes(id);

  return {
    games: games.map(({ id }) => id).filter((id) => !isOriginal(id)),
    originals,
  };
};

/**
 * What the game setup needs for the game `preset` names, or the one preselected (`preselectedGame`): the worker made
 *  that game's first (`playGame`), then asked what it offers. With more than one game to choose, which it is and the
 *  others there are, and the grid its games are on when it has one of its own.
 */
export const requestGameSetupData = async (
  transport: Transport,
  preset: GameSetupPreset = {}
): Promise<SetupData> => {
  if (!mayOfferOtherGames()) {
    return requestSetupData(transport, preset.ruleSetChoices);
  }

  const choices = await askGameChoices(transport),
    id = preselectedGame(choices, preset.pluginSet, choices.sets),
    game = gameOf(setupGames(choices), id),
    // The add-ons a setup before this one had for the game, where these rules offer them (#1817), as the worker plays
    //  them. A game none had any for, as when the setup is opened afresh or another game is looked at, has what it
    //  was last started with, as quick start has: not none, which starting from it would then remember.
    //  Its rules' default add-ons are ticked too, but those cleared (#2298).
    addOns = usableAddOns(
      choices,
      id,
      preset.addOns?.[game] ?? lastNewGame(game).addOns,
      preset.clearedAddOns?.[game] ?? lastNewGame(game).clearedAddOns
    ),
    offered = choices.addOns.filter(({ sets }) => sets.includes(id));

  await playGame(transport, id, choices, addOns);

  // The game's own world sizes (#1175), asked for only here, where there can be another game to play: the default's
  //  rules (Civ1's) offer none.
  const [data, worldSizes] = await Promise.all([
    requestSetupData(transport, preset.ruleSetChoices),
    transport.request(new WorldSizes()),
  ]);

  const { games, originals } = setupGames(choices);

  // One game, without original rules beside its own or add-ons to tick, is nothing to choose.
  return games.length < 2 &&
    originals[gameOf({ originals }, id)] === undefined &&
    offered.length === 0
    ? { ...data, worldSizes }
    : {
        ...data,
        worldSizes,
        game: {
          id,
          games,
          originals,
          grid: gameGrid(choices.sets.find((game) => game.id === id)),
          grids: gameGrids(choices.sets.find((game) => game.id === id)),
          addOns: offered.map(({ id: addOn, conflictsWith }) => ({
            id: addOn,
            ticked: addOns.includes(addOn),
            ...(coreAddOnsOf(choices, id).includes(addOn)
              ? { core: true }
              : {}),
            ...(defaultAddOnsOf(choices, id).includes(addOn)
              ? { default: true }
              : {}),
            conflictsWith,
          })),
        },
      };
};

/**
 * The setup for another game (#668), in place of the one open (`close`): `open` asks for it and shows it. Should that
 *  fail, the setup for the game it was is opened again, with the worker put back to that game, so the player isn't left
 *  with nothing; should that fail too, the setup is closed and the player is told why (a request the worker couldn't
 *  answer has been said already, #470). The open setup is closed once, whatever happens, after the new one is open.
 */
export const switchSetupGame = async (
  open: (pluginSet: string, addOns?: string[]) => Promise<unknown>,
  current: string,
  next: string,
  close: () => void,
  // The add-ons the setup for `next` is to have (#1817), when the switch is a tick: what is asked of the one it was
  //  switched from is left as it was.
  nextAddOns?: string[]
): Promise<void> => {
  let failure: unknown = null;

  for (const [pluginSet, addOns] of [
    [next, nextAddOns],
    [current, undefined],
  ] as const) {
    try {
      await open(pluginSet, addOns);

      failure = null;

      break;
    } catch (error) {
      failure = error;
    }
  }

  // A setup that won't close is said in the console: the one now open is the player's.
  try {
    close();
  } catch (error) {
    console.error(error);
  }

  if (failure !== null) {
    gameFailed(failure);
  }
};

/**
 * What a game that couldn't be chosen says (#668): nothing more for a request the worker couldn't answer, which the
 *  player has been told of (#470), and why, in a window, for anything else, rather than leaving New Game with nothing
 *  open.
 */
export const gameFailed = (error: unknown): void => {
  if (error instanceof RequestFailed) {
    return;
  }

  tell({
    title: plainText('GameSetup.game-failed-title'),
    text: plainText('GameSetup.game-failed', {
      error: (error as Error)?.message ?? String(error),
    }),
  });
};
