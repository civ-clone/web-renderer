import { newGameStarting, whileOpen } from '@civ-clone/ui-client/lib/mainMenu';
import prepareStart, {
  worldBuilding,
} from '@civ-clone/ui-client/lib/startPreparation';
import {
  WorldSize,
  defaultCityStates,
  defaultWorldSize,
  earthWorldSizesFor,
  mostCityStates,
  playerCounts,
  ruleWorldSizes,
  worldSizes,
  withinPlayers,
  worldSizesFor,
} from '@civ-clone/ui-client/lib/worldSizes';
import {
  difficultyLabels,
  difficultyName,
  preselectedDifficulty,
  rememberDifficulty,
} from '@civ-clone/ui-client/lib/difficulty';
import Difficulties from '@civ-clone/ui-protocol/Requests/Difficulties';
import WorldSizes, {
  WorldChoiceOption,
} from '@civ-clone/ui-protocol/Requests/WorldSizes';
import {
  offeredWorldChoices,
  worldChoiceOptions,
} from '@civ-clone/ui-client/lib/worldChoices';
import Request from '@civ-clone/core-data-client/Request';
import { TopologyId } from '@civ-clone/ui-client/lib/topologyFor';
import Transport from '@civ-clone/ui-client/Transport';
import { ListRow, openChoice } from '@civ-clone/ui-client/lib/choiceList';
import supportedTopologies from '@civ-clone/ui-map/lib/supportedTopologies';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import { unlessRequestFailed } from '@civ-clone/ui-client/lib/unlessRequestFailed';
import {
  askGameChoices,
  defaultAddOnsOf,
  gameFailed,
  gameGrid,
  gameGrids,
  mayOfferOtherGames,
  playGame,
  preselectedGame,
  usableAddOns,
} from '../lib/pluginSets';
import { gameTitle } from '../lib/gameNames';
import {
  LastNewGame,
  addOnsToKeep,
  lastNewGame,
  rememberNewGame,
} from '@civ-clone/ui-client/lib/lastNewGame';

// New Game (#1247): which game, each started as it was last time, after the difficulty level (#173), or Customise… for
//  the game setup. Play Earth asks each question in turn (#745): which game, once there is more than one to play
//  (#668), how big a world, the difficulty level, then how many civilizations (#55). Each is over everything else, and
//  Cancel or Escape backs out.

export type FinishedHandler = () => void;

/**
 * The add-ons the game `id` was last started with (#1817), where it still offers them, and its rules' default ones
 *  but those cleared (#2298): quick start and Earth play the game as it was last, as they keep its other enhanced
 *  options.
 */
const lastAddOns = (
  choices: Parameters<typeof usableAddOns>[0],
  id: string
): string[] =>
  usableAddOns(
    choices,
    id,
    lastNewGame(id).addOns,
    lastNewGame(id).clearedAddOns
  );

/** The game setup, for the game chosen last, or the default, as Customise… opens it (#1247). */
export type CustomiseHandler = () => void;

/**
 * Which game (#668): civ.one's own, or another game's rules (Civ2's), drawn with that game's art where the player has
 *  imported it and otherwise with civ.one's isometric pixel art. With only one game to play, nothing is asked. The
 *  worker plays the game chosen from then on, a new worker if it had another loaded already, and `onChoose` is told the
 *  grid that game is played on, or null for one on any.
 */
export const askGame = (
  transport: Transport,
  onChoose: (pluginSet: string | undefined, grid: TopologyId | null) => void
): void => {
  // Without art for another game there's none to offer, and nothing to ask the worker: the default it is.
  if (!mayOfferOtherGames()) {
    onChoose(undefined, null);

    return;
  }

  askGameChoices(transport)
    .then((choices) => {
      const play = (id: string): void => {
        playGame(transport, id, choices, lastAddOns(choices, id))
          .then(() =>
            onChoose(id, gameGrid(choices.games.find((game) => game.id === id)))
          )
          // Not answered, the player has been told (#580); anything else is said: nothing more is asked.
          .catch(gameFailed);
      };

      if (choices.games.length < 2) {
        play(choices.default);

        return;
      }

      ask(
        t('NewGameWindow.game'),
        // Each game by its card's title in the setup (#1248).
        choices.games.map(({ id }) => ({ label: gameTitle(id), value: id })),
        preselectedGame(choices),
        play
      );
    })
    .catch(unlessRequestFailed);
};

const ask = (
  title: string,
  rows: ListRow[],
  chosen: string | null,
  onChoose: (value: string) => void,
  plainLabel?: (row: ListRow) => string
): void => {
  openChoice(title, rows, onChoose, {
    chosen,
    modal: true,
    plainIntro: t('MandatorySelection.default-body'),
    ...(plainLabel === undefined ? {} : { plainLabel }),
  });
};

/**
 * Which grid the map is on: square, isometric or hex (#89). The first question of New Game and Customize World, and
 *  fixed for the rest of the game. Only the grids that can be drawn are offered: square, isometric and hex, each with
 *  the pixel art that ships (#97, #1063). Where only one can be, the question answers itself and is
 *  never shown (#148). Earth asks it only between the grids Civilization's Earth is on, square and hex (#1555).
 */
export const askMapGrid = (
  onChoose: (grid: TopologyId) => void,
  grids: TopologyId[] = supportedTopologies()
): void =>
  ask(
    t('NewGameWindow.map-grid'),
    grids.map((grid) => ({ label: t(`Grid.${grid}`) as string, value: grid })),
    // The first there is: square, whose art ships with civ.one, so there is one unless that art isn't registered.
    grids[0] ?? null,
    (selection) => onChoose(selection as TopologyId)
  );

/**
 * The difficulty level, asked after the size of the world and before the number of civilizations, as Civ1 asks it
 *  (#173). The levels come from the rules, easiest first, and the list starts on the player's last choice, or Prince.
 */
export const askDifficulty = (
  transport: Transport,
  onChoose: (difficulty: string) => void
): void => {
  transport
    .request(new Difficulties())
    .then((levels) => {
      if (levels.length === 0) {
        // Rules with no levels: there's nothing to ask.
        onChoose('');

        return;
      }

      ask(
        t('DifficultyWindow.title'),
        difficultyLabels(levels).map(({ label, value }) => ({
          label,
          value,
          primary: plainText(
            'ChoiceWindow.ChooseFromList.choose-difficulty.primary',
            {
              choice: difficultyName(value),
            }
          ),
        })),
        preselectedDifficulty(levels),
        (selection) => {
          rememberDifficulty(selection);

          onChoose(selection);
        }
      );
    })
    // Not answered: the player has been told, and nothing more is asked (#580).
    .catch(unlessRequestFailed);
};

// Whether a new game is on its way to starting, its options sent and its map's art perhaps being fetched (#1063): a
//  second one chosen meanwhile is left out, rather than send its options under the first's start.
let starting = false;

/**
 * How many civilizations to play with, the last question before a new game starts. `worldOptions` (the world's size,
 *  or Earth) go to the engine with the answer.
 */
export const askPlayerCount = (
  transport: Transport,
  worldOptions: { [key: string]: any },
  counts: number[],
  selected: number,
  onFinished?: FinishedHandler
): void =>
  ask(
    t('NewGameWindow.number-of-players'),
    counts.map((value) => {
      const label = t('NewGameWindow.civilizations', { count: value });

      return {
        label,
        value: String(value),
        primary: plainText('ChoiceWindow.NewGame.start', {
          players: label,
        }),
      };
    }),
    String(selected),
    (selection) =>
      void startNewGame(
        transport,
        { ...worldOptions, players: parseInt(selection, 10) },
        onFinished
      )
  );

/**
 * Starts a new game with `options` (the world's grid and size, or Earth, the difficulty and how many civilizations),
 *  with every rule set as it starts (#158). Resolves whether the game went ahead: not if one is starting already, if
 *  the engine didn't answer (the player has been told, and the main menu is still there, #580), or if the art its map
 *  is drawn with couldn't be fetched (#1063).
 */
export const startNewGame = async (
  transport: Transport,
  options: { [key: string]: any },
  onFinished?: FinishedHandler,
  // The grid its map is on, for the art to be readied: the one asked for, unless the game fixes its own and is asked
  //  for none (a scenario, #2353).
  grid: string = options.topologyId ?? 'square'
): Promise<boolean> => {
  if (starting) {
    return false;
  }

  starting = true;
  newGameStarting(true);

  try {
    try {
      await transport.request(
        new Request('setOptions', {
          // Nor its seats or its Earth, if the worker was sent them and the game was refused.
          seats: undefined,
          earth: undefined,
          // Nor is it the campaign's chapter such a game was.
          campaign: undefined,
          ...options,
          // Every rule set as it starts (#158), whatever a game setup that was opened first, and not started, chose.
          ruleSets: [],
        })
      );
    } catch (error) {
      unlessRequestFailed(error);

      return false;
    }

    // The page may have gone on to something else while the art was fetched (a save loaded, #673): nothing starts.
    const stillOpen = whileOpen();

    if (!(await prepareStart(grid)) || !stillOpen()) {
      return false;
    }

    if (onFinished) {
      await onFinished();
    }

    // Before it's told to, so that however soon its game comes, the wait began first.
    worldBuilding();
    transport.send('start', null);

    return true;
  } finally {
    starting = false;
    newGameStarting(false);
  }
};

/**
 * The size of the world, then the difficulty level, then how many civilizations to play with. `sizes` are the sizes
 *  to offer, and `worldOptions` go to the engine with the answers (Earth offers only the sizes it has a map for, and
 *  adds `earth`).
 */
export const askWorldSize = (
  transport: Transport,
  onFinished?: FinishedHandler,
  sizes: WorldSize[] = worldSizes,
  worldOptions: { [key: string]: any } = {}
): void => {
  // The size New Game selects, in `sizes`' own dimensions.
  const defaultSize =
    // Its callers offer at least one size.
    sizes.find(({ key }) => key === defaultWorldSize.key) ?? sizes[0]!;

  ask(
    t('NewGameWindow.world-size'),
    sizes.map(({ key, width, height }) => ({
      label: t(`NewGameWindow.WorldSize.${key}`, { width, height }) as string,
      value: key,
    })),
    defaultSize.key,
    (selection) => {
      const size = sizes.find(({ key }) => key === selection) ?? defaultSize;

      askDifficulty(transport, (difficulty) =>
        askPlayerCount(
          transport,
          {
            ...worldOptions,
            width: size.width,
            height: size.height,
            difficulty,
            cityStates: defaultCityStates(size),
          },
          playerCounts(size),
          size.players,
          onFinished
        )
      );
    }
  );
};

// The New Game window's row for the game setup: not a game's set.
const customiseValue = '#customise';

/**
 * The grid a new game is on: the one it was last started on, where it can still be played and drawn, or else the game's
 *  own (Civ2's), or else the first that can be: square, whose art ships with civ.one. `grids` are those it can be on.
 */
export const newGameGrid = (
  own: TopologyId | null,
  last: LastNewGame,
  grids: TopologyId[] = supportedTopologies()
): TopologyId =>
  last.topologyId !== undefined && grids.includes(last.topologyId)
    ? last.topologyId
    : own !== null && (grids.length === 0 || grids.includes(own))
    ? own
    : grids[0] ?? own ?? 'square';

/**
 * What a game was last started with, as far as it still goes for a new one on `grid`: a game back on its own grid
 *  (Civ2's), as the one it was last on can't be drawn now, has the size and the civilizations of its own there, as the
 *  other grid's may not be among them (#1266).
 */
const lastOnGrid = (
  own: TopologyId | null,
  last: LastNewGame,
  grid: TopologyId
): LastNewGame => {
  if (
    grid !== own ||
    last.topologyId === undefined ||
    last.topologyId === grid
  ) {
    return last;
  }

  const { size, players, cityStates, ...rest } = last;

  return rest;
};

/** Of the grids a map can be drawn on, those a game with `game` can be played on (#1249): Civ2's, those its art is for. */
const playableGrids = (game: Parameters<typeof gameGrids>[0]): TopologyId[] => {
  const drawable = supportedTopologies(),
    grids = gameGrids(game);

  return grids === null
    ? drawable
    : grids.filter((grid) => drawable.includes(grid));
};

/**
 * The sizes a new game on `topologyId` is offered, from the rules' answer: their own, on their own grid (Civ2's
 *  isometric); on any other, Civilization's for that grid (#1249), with as many civilizations as the rules have room
 *  for; and Civilization's for rules with none (Civ1's).
 */
export const sizesForGrid = (
  topologyId: TopologyId,
  answer: Parameters<typeof ruleWorldSizes>[0]
): WorldSize[] => {
  const rules = ruleWorldSizes(answer);

  if (rules === null) {
    return worldSizesFor(topologyId);
  }

  if (answer!.sizes[0]!.topologyId === topologyId) {
    return rules;
  }

  return withinPlayers(
    worldSizesFor(topologyId),
    Math.min(...rules.map(({ minPlayers }) => minPlayers)),
    Math.max(...rules.map(({ maxPlayers }) => maxPlayers))
  );
};

/** The size a new game is: the one it was last started at, where it's still offered, or Normal, or the first there is. */
export const newGameSize = (sizes: WorldSize[], last: LastNewGame): WorldSize =>
  sizes.find(({ key }) => key === last.size) ??
  sizes.find(({ key }) => key === defaultWorldSize.key) ??
  // Its callers offer at least one size.
  sizes[0]!;

/** How many civilizations a new game has: as many as it last had, where `size` has room for them, or `size`'s own. */
export const newGamePlayers = (size: WorldSize, last: LastNewGame): number =>
  Math.min(
    size.maxPlayers,
    Math.max(size.minPlayers, last.players ?? size.players)
  );

/**
 * How many city states a new game has, where its rules have any (#2299): as many as it last had, where `size` has room
 *  for them, or `size`'s own.
 */
export const newGameCityStates = (size: WorldSize, last: LastNewGame): number =>
  Math.min(mostCityStates(size), last.cityStates ?? defaultCityStates(size));

/**
 * What a game will start with, said under it in New Game (#1247): "A normal world on the square grid, 7 civilizations".
 *  Before its rules are loaded its sizes aren't known, so the size is said by the page's own of that name. A game played
 *  on those sizes (Civ1's, or Civ2's off its own grid, #1249) has its civilizations held to their range, as it will
 *  start; a game on its own sizes (Civ2's isometric) has them as it last started, which its own sizes had room for, or
 *  the page's size's own.
 */
export const newGameSummary = (
  own: TopologyId | null,
  before: LastNewGame,
  grids: TopologyId[] = supportedTopologies()
): string => {
  const grid = newGameGrid(own, before, grids),
    last = lastOnGrid(own, before, grid),
    size = newGameSize(worldSizes, last);

  return plainText('NewGameWindow.game-meta', {
    size: t(`NewGameWindow.size-name.${size.key}`, { defaultValue: size.key }),
    grid: t(`NewGameWindow.grid-name.${grid}`),
    civilizations: t('NewGameWindow.civilizations', {
      count:
        own === null || grid !== own
          ? newGamePlayers(size, last)
          : last.players ?? size.players,
    }),
  });
};

/**
 * Starts the game chosen in New Game (#1247), whose worker has its rules (`playGame`): on its own grid, or else the one
 *  it was last started on, at the size and with as many civilizations as last time, or Normal and that size's own,
 *  after asking the difficulty (until #1246, it can't be changed once the game has started). What it started with is
 *  kept for next time. `game` is its set, or `''` for the only game there is.
 */
const startChosenGame = (
  transport: Transport,
  game: string,
  own: TopologyId | null,
  grids: TopologyId[],
  rulesKnown: boolean,
  onFinished?: FinishedHandler,
  // The add-ons the game is played with (#1817), when it offers any: kept for next time as they were.
  addOns?: string[]
): void => {
  const before = lastNewGame(game),
    topologyId = newGameGrid(own, before, grids),
    last = lastOnGrid(own, before, topologyId);

  const start = (
    topologyId: TopologyId,
    sizes: WorldSize[],
    // What the rules offer about the world, each left random whatever was last picked: nothing here says what it is.
    choices: WorldChoiceOption[] = []
  ): void => {
    const size = newGameSize(sizes, last),
      players = newGamePlayers(size, last);

    askDifficulty(transport, (difficulty) =>
      startNewGame(
        transport,
        {
          topologyId,
          width: size.width,
          height: size.height,
          difficulty,
          players,
          cityStates: newGameCityStates(size, last),
          ...worldChoiceOptions(choices),
        },
        onFinished
      )
        .then((started) => {
          if (started) {
            rememberNewGame(game, {
              topologyId,
              size: size.key,
              players,
              ...(last.cityStates === undefined
                ? {}
                : { cityStates: last.cityStates }),
              ...(addOns === undefined ? {} : { addOns }),
              // The default add-ons cleared (#2298) stay cleared: quick start clears none.
              ...(last.clearedAddOns === undefined
                ? {}
                : { clearedAddOns: last.clearedAddOns }),
            });
          }
        })
        // The art fetched or the game's own start failing: said, rather than left unhandled.
        .catch(gameFailed)
    );
  };

  // The only game there is asks nothing more of the worker than it always has.
  if (!rulesKnown) {
    start(topologyId, worldSizesFor(topologyId));

    return;
  }

  // The game's own sizes (#1175) on their own grid (Civ2's), or Civilization's on another (#1249) and for rules that
  //  offer none (Civ1's).
  transport
    .request(new WorldSizes())
    .then((answer) =>
      start(
        topologyId,
        sizesForGrid(topologyId, answer),
        offeredWorldChoices(answer)
      )
    )
    // Not answered: the player has been told (#580), and nothing more is asked.
    .catch(unlessRequestFailed);
};

/**
 * New Game (#1247): one window with each game there is to play, each with its enhanced rules, and Customise…, which
 *  opens the game setup (`customise`), where the original rules are, and everything else. Choosing a game starts it, as
 *  it was last started (`startChosenGame`), each saying beneath it what that is. With only the one game, it's still
 *  offered beside Customise…, and nothing is asked of the worker.
 */
export const askNewGame = (
  transport: Transport,
  onFinished?: FinishedHandler,
  customise: CustomiseHandler | null = null
): void => {
  const open = (
    games: { id: string; own: TopologyId | null; grids: TopologyId[] }[],
    chosen: string | null,
    onGame: (id: string) => void
  ): void =>
    ask(
      t('NewGameWindow.game'),
      [
        ...games.map(({ id, own, grids }) => {
          const label =
            id === '' ? t('NewGameWindow.default-game') : gameTitle(id);

          return {
            label,
            value: id,
            meta: newGameSummary(own, lastNewGame(id), grids),
            primary: plainText('NewGameWindow.play', {
              game: label,
            }),
          };
        }),
        // The game setup, for everything else, last.
        ...(customise === null
          ? []
          : [
              {
                label: t('NewGameWindow.customize') as string,
                value: customiseValue,
                meta: t('NewGameWindow.customize-meta') as string,
              },
            ]),
      ],
      chosen,
      (selection) => {
        if (selection === customiseValue && customise !== null) {
          customise();

          return;
        }

        onGame(selection);
      },
      // A list of one line each says what each game starts with on that line.
      ({ label, value, meta }) =>
        value === customiseValue || !meta
          ? label
          : plainText('NewGameWindow.game-line', {
              game: label,
              summary: meta,
            })
    );

  // Without art for another game there's none to offer, and nothing to ask the worker: the default it is.
  if (!mayOfferOtherGames()) {
    open([{ id: '', own: null, grids: supportedTopologies() }], '', () =>
      startChosenGame(
        transport,
        '',
        null,
        supportedTopologies(),
        false,
        onFinished
      )
    );

    return;
  }

  askGameChoices(transport)
    .then((choices) =>
      open(
        choices.games.map(({ id }) => ({
          id,
          own: gameGrid(choices.games.find((game) => game.id === id)),
          grids: playableGrids(choices.games.find((game) => game.id === id)),
        })),
        preselectedGame(choices),
        (id) => {
          const addOns = lastAddOns(choices, id);

          return (
            playGame(transport, id, choices, addOns)
              .then(() =>
                startChosenGame(
                  transport,
                  id,
                  gameGrid(choices.games.find((game) => game.id === id)),
                  playableGrids(choices.games.find((game) => game.id === id)),
                  true,
                  onFinished,
                  // Where the game offers none now, what it had is kept, as the setup keeps it.
                  //  Where it offers some, so are those it had that these rules don't offer: its other rules'.
                  //  Its rules' default add-ons (#2298) come with them, as they did here, and aren't kept as ticked.
                  choices.addOns.some(({ sets }) => sets.includes(id))
                    ? [
                        ...(lastNewGame(id).addOns ?? []).filter(
                          (addOn) =>
                            !choices.addOns.some(
                              (option) =>
                                option.id === addOn && option.sets.includes(id)
                            )
                        ),
                        ...addOnsToKeep(
                          addOns,
                          defaultAddOnsOf(choices, id),
                          lastNewGame(id)
                        ).addOns,
                      ]
                    : lastNewGame(id).addOns
                )
              )
              // Not answered, the player has been told (#580); anything else is said: nothing more is asked.
              .catch(gameFailed)
          );
        }
      )
    )
    .catch(unlessRequestFailed);
};

/**
 * A new game on Earth: the same questions as New Game, offering only the sizes there is an Earth map for. Which game
 *  first, when there is more than one to play (#1176): civ.one's own, whose Earth is Civ1's, on the square grid (#89)
 *  or the hex grid (#1555), whichever of them can be drawn, asked when both can; or another whose rules have an Earth
 *  of their own (Civ2's), on its grid, in the sizes its rules have one for.
 */
export const askEarth = (
  transport: Transport,
  onFinished?: FinishedHandler
): void => {
  const civ1Earth = (grids: TopologyId[]): void => {
    const earthGrids = grids.filter(
        (grid) => earthWorldSizesFor(grid).length > 0
      ),
      play = (topologyId: TopologyId): void =>
        askWorldSize(transport, onFinished, earthWorldSizesFor(topologyId), {
          earth: true,
          topologyId,
        });

    if (earthGrids.length > 1) {
      askMapGrid(play, earthGrids);

      return;
    }

    // Neither can be drawn here (#1161): nothing is asked for a game that couldn't be shown.
    if (earthGrids[0] === undefined) {
      gameFailed(new Error(t('NewGameWindow.no-earth-art')));

      return;
    }

    play(earthGrids[0]);
  };

  if (!mayOfferOtherGames()) {
    civ1Earth(supportedTopologies());

    return;
  }

  askGame(transport, (pluginSet, grid) =>
    transport
      .request(new WorldSizes())
      .then((answer) => {
        const offered = ruleWorldSizes(answer);

        // Rules with no sizes of their own (Civ1's) have Civilization's Earth, on the grids the game can be on.
        if (offered === null) {
          civ1Earth(grid === null ? supportedTopologies() : [grid]);

          return;
        }

        const sizes = offered.filter(({ earth }) => earth),
          earthGrid = answer.sizes[0]!.topologyId as TopologyId;

        // None, too, where its Earth's grid has no art here (#1249): Civ2's isometric Earth without isometric art, when
        //  it starts on another grid.
        if (sizes.length === 0 || (grid !== null && grid !== earthGrid)) {
          gameFailed(new Error(t('NewGameWindow.no-earth')));

          return;
        }

        // On the grid its rules' Earth is on (Civ2's isometric), whichever grids the game can be played on (#1249).
        askWorldSize(transport, onFinished, sizes, {
          earth: true,
          topologyId: earthGrid,
        });
      })
      // Not answered: the player has been told, and the main menu is still there (#580).
      .catch(unlessRequestFailed)
  );
};
