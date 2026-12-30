import GameSetup, {
  RANDOM,
  SeatState,
  requestSetupData,
} from '@civ-clone/ui-client/lib/gameSetup';
import type { Asked } from './setup';
import ChoosePluginSet from '@civ-clone/ui-protocol/Requests/ChoosePluginSet';
import PluginSets from '@civ-clone/ui-protocol/Requests/PluginSets';
import type { Setup } from './Store';
import type { TopologyId } from '@civ-clone/ui-client/lib/topologyFor';
import type Transport from '@civ-clone/ui-client/Transport';
import WorldSizes from '@civ-clone/ui-protocol/Requests/WorldSizes';
import { customSizeProblem } from '@civ-clone/ui-client/lib/worldSizes';
import { worldChoiceOptions } from '@civ-clone/ui-client/lib/worldChoices';

// The art that ships with the page, for every grid: what any player has, whatever else they have imported.
const EVERYONES_ART = ['civ1-pixelart', 'hex-pixelart', 'iso-pixelart'],
  // As New Game's largest: a world is this server's memory.
  MOST_TILES = 10240,
  MOST_PLAYERS = 14,
  // Fewer computer players than this where the map hasn't room for them.
  USUAL_COMPUTERS = 3,
  // Tiles of land for each player and city state, so that there is somewhere for each to start.
  LAND_EACH = 8,
  // How much of a world is land unless it is said, as its generator has it.
  USUAL_LAND = 0.4,
  // What New Game's Advanced section asks about the land, and within what a server lets it be.
  LAND: { [name: string]: [number, number] } = {
    landCoverage: [0.1, 0.8],
    landSize: [0.05, 1],
    maxIterations: [1, 50],
  };

const oneOf = (what: string, asked: string, there: string[]): void => {
  if (!there.includes(asked)) {
    throw new TypeError(
      there.length === 0
        ? `${what}: this game has none, so not ${asked}.`
        : `${what}: one of ${there.join(', ')}, not ${asked}.`
    );
  }
};

/**
 * The game `asked` for as it will be started, or an error that says what there isn't: asked of a game's own process, as
 * New Game asks it, so that a server has the same games, sizes and numbers as New Game, by the same names. The process
 * can't be used for a game after it, as it has loaded these rules.
 */
export const settleSetup = async (
  asked: Asked,
  transport: Transport
): Promise<Setup> => {
  const {
      sets,
      default: usual,
      addOns: every = [],
    } = await transport.request(new PluginSets(EVERYONES_ART)),
    offered = sets.filter((set) => set.offered !== false),
    id = asked.set ?? usual;

  oneOf(
    'set',
    id,
    offered.map((set) => set.id)
  );

  const set = offered.find((set) => set.id === id)!,
    there = every.filter(({ sets }) => sets.includes(id)),
    addOns = [
      ...new Set([
        ...(set.coreAddOns ?? []),
        ...(asked.addOns ?? set.defaultAddOns ?? []),
      ]),
    ];

  addOns.forEach((addOn): void => {
    oneOf(
      'addOns',
      addOn,
      there.map(({ id }) => id)
    );

    const against = there
      .find(({ id }) => id === addOn)!
      .conflictsWith.find((other) => addOns.includes(other));

    if (against !== undefined) {
      throw new TypeError(`addOns: ${addOn} can't be played with ${against}.`);
    }
  });

  await transport.request(new ChoosePluginSet(id, addOns));

  const [data, worldSizes] = await Promise.all([
      requestSetupData(transport),
      transport.request(new WorldSizes()),
    ]),
    setup = new GameSetup({
      ...data,
      worldSizes,
      game: {
        id,
        games: [id],
        originals: {},
        grid: (worldSizes.sizes[0]?.topologyId as TopologyId) ?? null,
        // Every grid has art that ships with the page.
        grids: null,
        addOns: [],
      },
    });

  if (asked.topology !== undefined) {
    setup.chooseGrid(asked.topology as TopologyId);
  }

  if (asked.width !== undefined) {
    const { width, height } = asked as { width: number; height: number },
      problem = customSizeProblem(
        setup.topologyId,
        String(width),
        String(height),
        setup.customLimits()
      );

    if (problem !== null) {
      throw new TypeError(
        problem.data === undefined
          ? `${problem.field}: an even number, on this grid.`
          : problem.message.endsWith('area-range')
          ? `width and height: from ${problem.data.min} to ${problem.data.max} tiles in all.`
          : `${problem.field}: from ${problem.data.min} to ${problem.data.max}.`
      );
    }

    if (width < 20 || height < 20 || width * height > MOST_TILES) {
      throw new TypeError(
        `width and height: 20 or more each, and no more than ${MOST_TILES} tiles in all.`
      );
    }

    setup.setCustomSize(width, height);
    setup.settleCustomSize();
  } else {
    if (
      asked.earth &&
      (setup.earthSizes().length === 0 ||
        (asked.topology !== undefined && setup.earthGrid() !== asked.topology))
    ) {
      throw new TypeError(
        `earth: there is no Earth for these rules on the ${setup.topologyId} grid.`
      );
    }

    const sizes = (
        asked.earth ? setup.earthSizes() : setup.sizesOn(setup.topologyId)
      ).map(({ key }) => key),
      size = asked.size ?? (sizes.includes('normal') ? 'normal' : sizes[0]!);

    oneOf('size', size, sizes);
    setup.chooseMap(`${asked.earth ? 'earth' : 'size'}:${size}`);
  }

  const room = Math.min(setup.maxSeats(), MOST_PLAYERS),
    least = Math.max(2, setup.minSeats()),
    computers =
      asked.computers ??
      Math.max(
        0,
        least - asked.people,
        Math.min(USUAL_COMPUTERS, room - asked.people)
      ),
    players = asked.people + computers;

  if (players < least) {
    throw new TypeError(
      `computers: these rules take ${least} players or more, people among them, not ${players}.`
    );
  }

  if (players > room) {
    throw new TypeError(
      `computers: this map has room for ${room} players, people among them, not ${players}.`
    );
  }

  // As many as there will be, as how many nations are left for city states goes by it.
  setup.seats = new Array(players).fill(0).map(
    (): SeatState => ({
      kind: 'computer',
      name: '',
      civilization: RANDOM,
      leader: RANDOM,
      ai: '',
    })
  );

  if ((asked.cityStates ?? 0) > setup.maxCityStates()) {
    throw new TypeError(
      setup.offersCityStates()
        ? `cityStates: this map has room for ${setup.maxCityStates()}.`
        : 'cityStates: this game has none without the city-states add-on.'
    );
  }

  const cityStates = asked.cityStates ?? setup.defaultCityStates(),
    world = worldOf(setup, asked.world),
    land = Number(world.landCoverage ?? USUAL_LAND);

  if (
    !asked.earth &&
    setup.width * setup.height * land < (players + cityStates) * LAND_EACH
  ) {
    throw new TypeError(
      `There is too little land for ${players} players and ${cityStates} city states: ask for a larger map, more land or fewer of them.`
    );
  }

  const levels = data.difficulties.map(({ name }) => name),
    difficulty = asked.difficulty ?? setup.difficulty;

  if (difficulty !== undefined) {
    oneOf('difficulty', difficulty, levels);
  }

  return {
    people: asked.people,
    computers,
    cityStates,
    set: id,
    addOns,
    options: {
      topologyId: setup.topologyId,
      width: setup.width,
      height: setup.height,
      earth: setup.earth,
      ...(difficulty === undefined ? {} : { difficulty }),
      ...world,
    },
  };
};

// What is chosen about the land: the rules' own choices, or, where they have none, New Game's numbers.
const worldOf = (setup: GameSetup, world: Asked['world']): Setup['options'] => {
  const choices = setup.worldChoices();

  if (choices.length > 0) {
    Object.entries(world).forEach(([key, value]): void => {
      oneOf(
        'world',
        key,
        choices.map(({ key }) => key)
      );
      oneOf(
        `world.${key}`,
        String(value),
        choices
          .find((choice) => choice.key === key)!
          .values.map(({ key }) => key)
      );
    });

    return worldChoiceOptions(choices, world as { [choice: string]: string });
  }

  Object.entries(world).forEach(([name, value]): void => {
    oneOf('world', name, Object.keys(LAND));

    const [least, most] = LAND[name]!;

    if (typeof value !== 'number' || value < least || value > most) {
      throw new TypeError(`world.${name}: a number from ${least} to ${most}.`);
    }
  });

  return world;
};

export default settleSetup;
