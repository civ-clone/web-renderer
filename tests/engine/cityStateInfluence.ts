// City states' friends and allies (base-city-state-influence, the City states add-on), in games played through the worker
//  as the page plays them: what each type gives, in a game with Civilization's own rules for yields and moods; a gift
//  and a peace a person asks for from the report; what a save keeps, and what one from before influence is given; and
//  that computer players send gifts of their own.
//
//   --scenario played <file>     computer players and four city states, saved to <file> after `TURNS` turns
//   --scenario load <file>       load <file>, and say what its city states are
//   --scenario guard <file>      city states with an empty city and their soldiers abroad, then with enemies beside them
//   --scenario borders <file>    a person sees a tile inside a city state's borders, with Culture, but not its city
//   --scenario religion <file>   a person whose religion holds Shared Altars, and a Faith city state that comes to follow it
//   --scenario person <file>     a person's orders, and what each type gives them

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import {
  addInfluence,
  allyOf,
  atPeaceWith,
  goldTreasury,
  haveMet,
  influenceChange,
  influenceOf,
  seeksInfluence,
  standingCityStates,
  standingWith,
} from '@civ-clone/base-city-state-influence/standing';
import { chooseType, typeOf } from '@civ-clone/base-city-state-influence/types';
import { placeOf } from '@civ-clone/ui-city-states/worker';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import City from '@civ-clone/core-city/City';
import Contact from '@civ-clone/base-diplomacy-interaction-contact/Contact';
import Faith from '@civ-clone/base-yield-faith/Faith';
import { FaithCityState } from '@civ-clone/city-states-religion/CityStateTypes';
import FoundedReligion, {
  foundedReligions,
} from '@civ-clone/core-religion/FoundedReligion';
import FoundsCities from '@civ-clone/base-unit-trait-founds-cities/FoundsCities';
import Game from '@civ-clone/ui-worker-client/Game';
import HeldBelief, { heldBeliefs } from '@civ-clone/core-religion/HeldBelief';
import Player from '@civ-clone/core-player/Player';
import { SharedAltarsBelief } from '@civ-clone/city-states-religion/Beliefs';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import WorkedTile from '@civ-clone/core-city/WorkedTile';
import { Road } from '@civ-clone/civ1-world/TileImprovements';
import { Catapult, Settlers, Warrior } from '@civ-clone/civ1-unit/Units';
import { cityStateReport } from '@civ-clone/base-city-state-influence/report';
import { cityStateTypes } from '@civ-clone/base-city-state-influence/CityStateType';
import { declareWar } from '@civ-clone/civ1-diplomacy/lib/declareWar';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { dependenciesOf } from '@civ-clone/civ1-diplomacy/registerRules';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { execFileSync } from 'child_process';
import { heldBy, holderOf } from '@civ-clone/core-territory/TileOwner';
import { influences } from '@civ-clone/base-city-state-influence/Influence';
import { isLandOf } from '@civ-clone/city-states-civ1/registerLand';
import { join } from 'path';
import makeContact from '@civ-clone/base-diplomacy-interaction-contact/makeContact';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { religionBeliefs } from '@civ-clone/core-religion/BeliefRegistry';
import { religions } from '@civ-clone/core-religion/ReligionRegistry';
import { settleBonuses } from '@civ-clone/base-city-state-influence/bonuses';
import { shareMaps } from '@civ-clone/base-diplomacy/lib/shareMaps';
import { stateOf } from '@civ-clone/religion/lib/state';
import { tmpdir } from 'os';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

const TURNS = Number(process.env.CITY_STATE_TURNS ?? 150);

type CityStateReport = {
  civilization: string;
  type: string | null;
  ally: string | null;
  influence: [player: string, value: number, war: boolean][];
  // Those it has met and isn't at peace with, but for wars they began.
  atWar: string[];
};

type Report = {
  error: string | null;
  states: CityStateReport[];
  // How many gifts computer players sent.
  gifts: number;
  // The furthest any city state's unit but its Settlers was from its city as a turn started.
  furthest: number;
  // Each city state's type as the first turn starts, in the order of their seats.
  first?: (string | null)[];
  person?: PersonReport;
  guard?: GuardReport;
  borders?: BordersReport;
  religion?: ReligionReport;
};

type ReligionReport = {
  // Whether a new game offers the type and the belief that City states and Religion bring each other.
  offered: boolean[];
  // What the next turn changes of their influence, while its city follows no religion of theirs and once it does.
  change: number[];
  // Their influence once they're brought to 150.
  most: number;
  // What the next turn changes while it's below 0.
  below: number;
  // The faith their capital gathers with it at none, as a friend and as its ally.
  faith: number[];
};

type BordersReport = {
  // Whether they had met before, beyond its borders and within them.
  met: boolean[];
  // Whether the page is told of the tile they saw, as where it is.
  place: boolean;
};

type GuardReport = {
  // Whether each, left with no soldiers while it built something else, turned to them a turn or two later.
  turned: boolean[];
  // How many soldiers each city state has in its city and away from it, some turns after its city was left empty.
  soldiers: [city: number, away: number][];
  // How many soldiers each with an enemy beside it had as it attacked it, or null if it didn't: the first is given more
  //  than its city keeps, the second only those, though it may buy another before its turn.
  attacked: (number | null)[];
};

type Given = { none: number[]; friend: number[]; ally: number[] };

type PersonReport = {
  // The gold they had as they met the first city state, less what they had before, and what the notice of it said.
  welcome: { gold: number; notice: string | null };
  // What Settlers and soldiers can do beside a city state's land, and what came of the Settlers going in.
  land: { before: unknown[]; after: boolean[] };
  types: { [type: string]: Given };
  // What the player's own copy of themself says of city states before they've met one, and after.
  told: unknown[];
  // Whether where it is, is told of, before they've seen its city and after.
  place: boolean[];
  notices: string[];
  gift: { gold: number[]; influence: number[] };
  peace: { during: boolean; early: boolean; after: boolean };
};

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1]!,
  file = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 2]!;

const nameOf = (player: Player): string =>
    typeNameOf(player.civilization().sourceClass()),
  statesNow = (): CityStateReport[] =>
    standingCityStates(defaultGame).map((cityState) => {
      const ally = allyOf(defaultGame, cityState),
        type = typeOf(defaultGame, cityState);

      return {
        civilization: nameOf(cityState),
        type: type === null ? null : typeNameOf(type),
        ally: ally === null ? null : nameOf(ally),
        influence: defaultGame
          .extension(influences)
          .byCityState(cityState)
          .map((influence): [string, number, boolean] => [
            nameOf(influence.player()),
            influence.value(),
            influence.warTurn() !== null,
          ]),
        atWar: defaultGame.players
          .entries()
          .filter(
            (player) =>
              seeksInfluence(defaultGame, player) &&
              defaultGame.interactions
                .getByPlayers(player, cityState)
                .some((interaction) => interaction instanceof Contact) &&
              !atPeaceWith(defaultGame, player, cityState) &&
              !defaultGame
                .extension(influences)
                .byCityState(cityState)
                .some(
                  (influence) =>
                    influence.player() === player &&
                    influence.warTurn() !== null
                )
          )
          .map(nameOf),
      };
    });

const play = (name: string, path: string): void => {
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    sent: { channel: string; data: any }[] = [],
    replies: { data: any; id: number }[] = [],
    transport: any = {
      receive: (channel: string, handler: (data: any) => void) => {
        receivers.set(channel, handler);

        return () => {};
      },
      receiveOnce: () => () => {},
      reply: (channel: string, data: any, id: number) =>
        replies.push({ data, id }),
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => sent.push({ channel, data }),
    },
    until = async (done: () => boolean, tries = 30000): Promise<boolean> => {
      for (let i = 0; i < tries; i++) {
        if (done()) {
          return true;
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      return false;
    },
    ask = async (channel: string, data: unknown): Promise<any> => {
      const id = 1000 + replies.length;

      receivers.get(channel)!(data, { id });

      if (!(await until(() => replies.some((reply) => reply.id === id)))) {
        throw new Error(`${channel} wasn't answered`);
      }

      return replies.find((reply) => reply.id === id)!.data;
    },
    failed = (): string | null =>
      sent.find(
        ({ channel }) => channel === 'workerError' || channel === 'loadFailed'
      )?.data?.message ?? null,
    report = (
      person?: PersonReport,
      guard?: GuardReport,
      borders?: BordersReport,
      religion?: ReligionReport
    ): never => {
      process.stdout.write(
        `\n${JSON.stringify({
          error: failed(),
          states: statesNow(),
          gifts,
          furthest,
          first,
          person,
          guard,
          borders,
          religion,
        } as Report)}\n`
      );
      process.exit(0);
    };

  let turns = 0,
    gifts = 0,
    furthest = 0,
    first: (string | null)[] | undefined;

  engine.on('turn:start', (): void => {
    turns++;
    standingCityStates(defaultGame).forEach((cityState) => {
      const [city] = defaultGame.cities.getByPlayer(cityState);

      if (city !== undefined) {
        defaultGame.units
          .getByPlayer(cityState)
          .filter((unit) => !unit.hasTrait(FoundsCities))
          .forEach((unit) => {
            furthest = Math.max(
              furthest,
              unit.tile().distanceFrom(city.tile())
            );
          });
      }
    });
    first ??= statesNow().map(({ type }) => type);
  });
  // Each city state's soldiers put on far tiles, fortified, as a game saved before they kept to their cities may have
  //  them, and its city left empty: its city is guarded again, and none stays away. Then enemies are put beside two.
  const guard = async (): Promise<GuardReport> => {
    await until(() => turns > 0 || failed() !== null);

    const cityStates = standingCityStates(defaultGame),
      cityOf = (cityState: Player): City =>
        defaultGame.cities.getByPlayer(cityState)[0]!,
      soldiersOf = (cityState: Player): Unit[] =>
        defaultGame.units
          .getByPlayer(cityState)
          .filter((unit) => !unit.destroyed() && !unit.hasTrait(FoundsCities)),
      isFree = (tile: Tile): boolean =>
        tile.isLand() &&
        defaultGame.units.getByTile(tile).length === 0 &&
        defaultGame.cities.getByTile(tile) === null,
      // As a turn starts, and not whenever a timer next looks: what is put on the map is then there for the whole of
      //  each turn waited for, however the worker paces them.
      asTurnStarts = async (ready: () => boolean): Promise<void> => {
        await Promise.race([
          new Promise<void>((resolve) =>
            engine.on('turn:start', (): void => {
              if (ready()) {
                resolve();
              }
            })
          ),
          until(() => failed() !== null),
        ]);
      },
      after = async (count: number): Promise<void> => {
        const then = turns + count;

        await asTurnStarts(() => turns >= then);
      };

    await asTurnStarts(
      () =>
        turns >= 20 &&
        cityStates.every(
          (cityState) => defaultGame.cities.getByPlayer(cityState).length === 1
        )
    );
    cityStates.forEach((cityState) => {
      const home = cityOf(cityState).tile();

      soldiersOf(cityState).forEach((unit) => unit.destroy());
      home
        .map()
        .entries()
        .filter((tile) => isFree(tile) && tile.distanceFrom(home) > 5)
        .sort((a, b) => a.distanceFrom(home) - b.distanceFrom(home))
        .slice(0, 4)
        .forEach((tile) =>
          new Warrior(null, cityState, tile, defaultGame.rules).setActive(false)
        );
    });
    // Each has its dearest building or Wonder under way, not a choice still to make.
    const under = cityStates.map((cityState) => {
      const cityBuild = defaultGame.cityBuilds.getByCity(cityOf(cityState)),
        [dearest] = cityBuild
          .available()
          .filter(
            (buildItem) =>
              !Object.prototype.isPrototypeOf.call(Unit, buildItem.item())
          )
          .sort((a, b) => b.cost().value() - a.cost().value());

      cityBuild.build(dearest!.item());

      return { cityBuild, item: dearest!.item() };
    });

    await after(2);

    const turned = under.map(
      ({ cityBuild, item }, index) =>
        cityBuild.building()?.item() !== item ||
        defaultGame.units.getByTile(cityOf(cityStates[index]!).tile()).length >
          0
    );

    await after(43);

    // One left without soldiers may have been taken by a rival since.
    const left = cityStates.filter(
        (cityState) => cityOf(cityState) !== undefined
      ),
      soldiers = left.map((cityState): [number, number] => {
        const home = cityOf(cityState).tile(),
          all = soldiersOf(cityState),
          inCity = all.filter((unit) => unit.tile() === home).length;

        return [inCity, all.length - inCity];
      }),
      [enemy] = defaultGame.players
        .entries()
        .filter(
          (player) =>
            seeksInfluence(defaultGame, player) &&
            nameOf(player) !== 'Barbarian'
        ) as [Player],
      // Each that attacked, with how many soldiers it had as it first did.
      attackers = new Map<Player, number>(),
      sides = left.slice(0, 2);

    engine.on('unit:defeated', (unit: Unit, by: Unit): void => {
      // Settlers attack no one: the Catapult was the one attacking, whichever won.
      const catapult =
        unit instanceof Settlers && by instanceof Catapult
          ? by
          : unit instanceof Catapult && by instanceof Settlers
          ? unit
          : null;

      if (catapult !== null && !attackers.has(catapult.player())) {
        attackers.set(
          catapult.player(),
          new Set([...soldiersOf(catapult.player()), catapult]).size
        );
      }
    });

    // Once the enemy has moved this turn, and before the city states do: its Settlers would walk away first.
    await new Promise<void>((resolve) => {
      let moved = false;

      engine.on('player:turn-start', (player: Player): void => {
        if (moved) {
          resolve();
        }

        moved ||= player === enemy;
      });
    });

    sides.forEach((cityState, index) => {
      const home = cityOf(cityState).tile();

      if (
        !defaultGame.interactions
          .getByPlayers(enemy, cityState)
          .some((interaction) => interaction instanceof Contact)
      ) {
        defaultGame.interactions.register(
          new Contact(enemy, cityState, defaultGame.rules, defaultGame.turn)
        );
      }

      declareWar(dependenciesOf(defaultGame), enemy, cityState);
      soldiersOf(cityState).forEach((unit) => unit.destroy());
      Array(index === 0 ? 3 : 2)
        .fill(null)
        .forEach(() => new Catapult(null, cityState, home, defaultGame.rules));
      new Settlers(
        null,
        enemy,
        home.getNeighbours().find(isFree)!,
        defaultGame.rules
      ).setActive(false);
    });
    await after(2);

    return {
      turned,
      soldiers,
      attacked: sides.map((cityState) => attackers.get(cityState) ?? null),
    };
  };

  // A person's Settlers and soldiers beside the land of one of `cityStates`, which its city is working: what each can do
  //  there, and what comes of the Settlers going in, then the soldiers.
  const visit = async (
    player: Player,
    cityStates: Player[]
  ): Promise<PersonReport['land']> => {
    const isFree = (tile: Tile): boolean =>
        tile.isLand() &&
        defaultGame.units.getByTile(tile).length === 0 &&
        defaultGame.cities.getByTile(tile) === null,
      [cityState, inside, outside] = cityStates
        .flatMap((cityState) =>
          defaultGame.cities
            .getByPlayer(cityState)
            .flatMap((city) => city.tiles().entries())
            .filter(isFree)
            .flatMap((inside: Tile) =>
              inside
                .getNeighbours()
                .filter(
                  (outside: Tile) =>
                    isFree(outside) &&
                    !isLandOf(defaultGame, player, cityState, outside)
                )
                .map((outside: Tile): [Player, Tile, Tile] => [
                  cityState,
                  inside,
                  outside,
                ])
            )
        )
        .shift()!,
      [home] = defaultGame.cities.getByPlayer(cityState),
      make = (UnitType: typeof Settlers | typeof Warrior): Unit => {
        const unit = new UnitType(null, player, outside, defaultGame.rules);

        unit.moves().set(1);

        return unit;
      },
      names = (unit: Unit): string[] =>
        unit.actions(inside).map((action) => typeNameOf(action.sourceClass())),
      onLand = (): boolean =>
        cityStateReport(defaultGame, player).find(
          ({ id }) => id === cityState.id()
        )?.onLand ?? false;

    if (
      !defaultGame.interactions
        .getByPlayers(player, cityState)
        .some((interaction) => interaction instanceof Contact)
    ) {
      defaultGame.interactions.register(
        new Contact(player, cityState, defaultGame.rules, defaultGame.turn)
      );
    }

    if (defaultGame.workedTiles.getByTile(inside) === null) {
      defaultGame.workedTiles.register(new WorkedTile(inside, home!));
    }

    defaultGame.tileImprovements.register(new Road(inside, defaultGame.rules));

    const influence = influenceOf(defaultGame, player, cityState);

    // No friend, whom it costs nothing.
    addInfluence(defaultGame, player, cityState, -influence);

    const settlers = make(Settlers),
      warrior = make(Warrior),
      enter = async (unit: Unit): Promise<void> => {
        unit
          .actions(inside)
          .find((action) => typeNameOf(action.sourceClass()) === 'Move')!
          .perform();
        await new Promise((resolve) => setTimeout(resolve, 50));
      },
      before = [names(settlers), names(warrior), onLand()];

    await enter(settlers);
    before.push(onLand());
    await enter(warrior);

    const after = [
      defaultGame.workedTiles.getByTile(inside) === null,
      onLand(),
      atPeaceWith(defaultGame, player, cityState),
    ];

    defaultGame.units
      .getByPlayer(player)
      .filter((unit) => [inside, outside].includes(unit.tile()))
      .forEach((unit) => unit.destroy());
    addInfluence(defaultGame, player, cityState, influence);

    return { before, after };
  };

  // The person's turn, driven as the page drives it.
  const person = async (): Promise<PersonReport> => {
    const player = defaultGame.players
        .entries()
        .find(
          (player) =>
            seeksInfluence(defaultGame, player) &&
            nameOf(player) !== 'Barbarian'
        )!,
      [cityState, second] = standingCityStates(defaultGame) as [Player, Player],
      own = (): City[] => defaultGame.cities.getByPlayer(player),
      notices = (): string[] =>
        sent
          .filter(({ channel }) => channel === 'gameNotification')
          .map(({ data }) => JSON.stringify(data))
          .filter((data) => data.includes('CityStates.'))
          .map((data) => /CityStates\.[a-z-]+/.exec(data)![0]),
      told: unknown[] = [cityStateReport(defaultGame, player).length],
      isPlaced = (): boolean => {
        const place = placeOf(player, cityState),
          city = defaultGame.cities.getByPlayer(cityState)[0]!.tile();

        return place?.x === city.x() && place.y === city.y();
      },
      place = [placeOf(player, cityState) !== null],
      act = async (data: object): Promise<void> => {
        receivers.get('action')!(data);
        await new Promise((resolve) => setTimeout(resolve, 50));
      };

    // Founded where its Settlers stand, for it to have a city to be given anything in.
    await until(() => player.actions().length > 0);

    if (own().length === 0) {
      defaultGame.units
        .getByPlayer(player)
        .flatMap((unit) => unit.actions(unit.tile()))
        .find((action) => typeNameOf(action.sourceClass()) === 'FoundCity')!
        .perform();
      await until(() => own().length > 0, 300);
    }

    const unmet = goldTreasury(defaultGame, player)!.value();

    // Shown its city on a shared map, which is meeting it.
    shareMaps(
      { playerWorldRegistry: defaultGame.playerWorlds },
      player,
      cityState
    );
    told.push(cityStateReport(defaultGame, player).length);
    place.push(isPlaced());

    const treasury = goldTreasury(defaultGame, player)!,
      welcomed = treasury.value() - unmet,
      gold: number[] = [],
      influence: number[] = [],
      note = (): void => {
        gold.push(treasury.value());
        influence.push(influenceOf(defaultGame, player, cityState));
      };

    treasury.set(400);
    note();
    // A worth that isn't what it says now is refused, as is a city state that hasn't been met.
    await act({
      name: 'GiveGift',
      cityState: cityState.id(),
      gold: 150,
      worth: 40,
    });
    await act({
      name: 'GiveGift',
      cityState: second.id(),
      gold: 150,
      worth: 22,
    });
    note();
    await act({
      name: 'GiveGift',
      cityState: cityState.id(),
      gold: 300,
      worth: 48,
    });
    note();

    const land = await visit(player, [cityState, second]),
      [city] = own(),
      types = Object.fromEntries(
        defaultGame
          .extension(cityStateTypes)
          .entries()
          .map((Type) => {
            chooseType(defaultGame, cityState, Type);

            const at = (influence: number): number[] => {
              addInfluence(
                defaultGame,
                player,
                cityState,
                influence - influenceOf(defaultGame, player, cityState)
              );
              settleBonuses(defaultGame, player);

              return ['Research', 'Gold', 'Production', 'Luxuries', 'Happiness']
                .map((yieldName) =>
                  city!
                    .yields()
                    .filter((one) => {
                      let Class = one.constructor;

                      while (Class !== null && Class.name !== '') {
                        if (Class.name === yieldName) {
                          return true;
                        }

                        Class = Object.getPrototypeOf(Class);
                      }

                      return false;
                    })
                    .reduce((total, one) => total + one.value(), 0)
                )
                .map((value) => Math.round(value * 100) / 100);
            };

            return [
              typeNameOf(Type),
              { none: at(0), friend: at(30), ally: at(60) },
            ];
          })
      ) as PersonReport['types'];

    // As a Diplomat's Meet with Leader asks for an audience, which would make peace there and then.
    declareWar(dependenciesOf(defaultGame), player, cityState);
    engine.emit('player:meet-with-leader', player, cityState);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const during = atPeaceWith(defaultGame, player, cityState);

    await act({ name: 'MakePeace', cityState: cityState.id() });

    const early = atPeaceWith(defaultGame, player, cityState);

    for (let turn = 0; turn < 10; turn++) {
      defaultGame.turn.increment();
    }

    await act({ name: 'MakePeace', cityState: cityState.id() });

    return {
      welcome: {
        gold: welcomed,
        notice:
          /"context":"[a-z]+","gold":\d+/.exec(
            sent
              .filter(({ channel }) => channel === 'gameNotification')
              .map(({ data }) => JSON.stringify(data))
              .find((data) => data.includes('CityStates.met')) ?? ''
          )?.[0] ?? null,
      },
      types,
      told,
      place,
      land,
      notices: notices(),
      gift: { gold, influence },
      peace: {
        during,
        early,
        after: atPeaceWith(defaultGame, player, cityState),
      },
    };
  };

  // Shown a tile beyond a city state's borders, then one inside them, as its own units would.
  const borders = async (): Promise<BordersReport> => {
    await until(() => turns > 0 || failed() !== null);

    const player = defaultGame.players
        .entries()
        .find((player) => nameOf(player) === 'Roman')!,
      seen = defaultGame.playerWorlds.getByPlayer(player),
      cityState = standingCityStates(defaultGame).find(
        (cityState) =>
          defaultGame.cities.getByPlayer(cityState).length > 0 &&
          !haveMet(defaultGame, player, cityState)
      )!,
      [city] = defaultGame.cities.getByPlayer(cityState),
      land = heldBy(city!)!,
      inside = land.find(
        (tile) => tile !== city!.tile() && !seen.includes(tile)
      )!,
      beyond = land
        .flatMap((tile) => tile.getNeighbours())
        .find((tile) => holderOf(tile) === null && !seen.includes(tile))!,
      met = [beyond, inside].map((tile) => {
        seen.register(tile);

        return haveMet(defaultGame, player, cityState);
      }),
      place = placeOf(player, cityState);

    return {
      met,
      place:
        !seen.includes(city!.tile()) &&
        place?.x === inside.x() &&
        place.y === inside.y(),
    };
  };

  const religion = async (): Promise<ReligionReport> => {
    const roman = (): Player | undefined =>
        defaultGame.players
          .entries()
          .find((player) => nameOf(player) === 'Roman'),
      citiesOf = (player?: Player): City[] =>
        player === undefined ? [] : defaultGame.cities.getByPlayer(player);

    await until(
      () => (turns > 0 && citiesOf(roman()).length > 0) || failed() !== null
    );

    const player = roman()!,
      [capital] = citiesOf(player),
      cityState = standingCityStates(defaultGame).find(
        (cityState) =>
          typeOf(defaultGame, cityState) === FaithCityState &&
          citiesOf(cityState).length > 0
      )!,
      founded = defaultGame.extension(foundedReligions),
      held = defaultGame.extension(heldBeliefs),
      ours = new FoundedReligion(
        defaultGame.extension(religions).entries()[0]!,
        player,
        capital!,
        defaultGame.turn.value(),
        founded
      ),
      stand = (influence: number): number => {
        addInfluence(
          defaultGame,
          player,
          cityState,
          influence - influenceOf(defaultGame, player, cityState)
        );
        settleBonuses(defaultGame, player);

        return influenceChange(defaultGame, player, cityState);
      },
      faith = (influence: number): number => {
        stand(influence);

        return capital!
          .yields()
          .filter((one) => one instanceof Faith)
          .reduce((total, one) => total + one.value(), 0);
      };

    makeContact(
      defaultGame.interactions,
      player,
      cityState,
      defaultGame.rules,
      defaultGame.turn
    );
    founded.register(ours);
    held.register(new HeldBelief(ours, SharedAltarsBelief, held));

    const before = stand(150),
      most = influenceOf(defaultGame, player, cityState);

    stateOf(defaultGame)!
      .pressures()
      .add(citiesOf(cityState)[0]!, ours, 1_000_000);

    return {
      offered: [
        defaultGame
          .extension(cityStateTypes)
          .entries()
          .includes(FaithCityState),
        defaultGame
          .extension(religionBeliefs)
          .entries()
          .includes(SharedAltarsBelief),
      ],
      change: [before, stand(150)],
      most,
      below: stand(-20),
      faith: [faith(0), faith(30), faith(150)],
    };
  };

  console.error = () => {};
  console.warn = () => {};

  new Game(transport, pluginsFrom(pluginSets));

  (async (): Promise<void> => {
    receivers.get('setOption')!({
      name: 'automateLocalPlayer',
      value: name !== 'person',
    });

    if (name === 'load') {
      receivers.get('load')!({ data: readFileSync(path, 'utf8') });

      await until(() =>
        sent.some(
          ({ channel, data }) =>
            channel === 'loadFailed' ||
            (channel === 'notification' &&
              typeof data === 'string' &&
              data.startsWith('loaded'))
        )
      );

      report();

      return;
    }

    await ask('choosePluginSet', {
      id: pluginSets.default,
      addOns: [
        'city-states',
        'civilizations',
        ...(name === 'borders' ? ['culture'] : []),
        ...(name === 'religion' ? ['religion'] : []),
      ],
    });

    const cityState = { kind: 'computer', cityState: true };

    Object.entries({
      width: 48,
      height: 32,
      difficulty: name === 'person' ? 'Chieftain' : 'King',
      seats: [
        { kind: 'human', civilization: 'Roman' },
        ...(name === 'person'
          ? [{ kind: 'computer' }]
          : Array(4).fill({ kind: 'computer' })),
        cityState,
        {
          ...cityState,
          // A name every object has, and no type of city state.
          cityStateType:
            name === 'unknown'
              ? 'constructor'
              : name === 'religion'
              ? 'FaithCityState'
              : 'LuxuriesCityState',
        },
        ...(name === 'person' ? [] : [cityState, cityState]),
      ],
    }).forEach(([option, value]) =>
      receivers.get('setOption')!({ name: option, value })
    );

    receivers.get('start')!(null);

    if (name === 'person') {
      await until(() => turns > 0 || failed() !== null);

      if (failed() !== null) {
        report();
      }

      report(await person());

      return;
    }

    if (name === 'borders') {
      report(undefined, undefined, await borders());

      return;
    }

    if (name === 'religion') {
      report(undefined, undefined, undefined, await religion());

      return;
    }

    if (name === 'guard') {
      report(undefined, await guard());

      return;
    }

    const played = (count: number): Promise<boolean> =>
        until(
          () =>
            turns >= count ||
            failed() !== null ||
            sent.some(({ channel }) => channel === 'gameOver')
        ),
      sentGifts = (): number =>
        defaultGame
          .extension(influences)
          .entries()
          .filter((influence) => influence.giftTurn() !== null).length;

    await played(Math.round((TURNS * 2) / 3));

    // In some games none has yet had gold to spare and met a city state: one now has both.
    if (failed() === null && sentGifts() === 0) {
      const giver = defaultGame.players
          .entries()
          .find(
            (player) =>
              seeksInfluence(defaultGame, player) &&
              nameOf(player) !== 'Barbarian' &&
              defaultGame.cities.getByPlayer(player).length > 0
          )!,
        cityState = standingCityStates(defaultGame).find(
          (cityState) =>
            defaultGame.interactions.getByPlayers(giver, cityState).length === 0
        );

      if (cityState !== undefined) {
        defaultGame.interactions.register(
          new Contact(giver, cityState, defaultGame.rules, defaultGame.turn)
        );
      }

      goldTreasury(defaultGame, giver)!.set(1000);
    }

    await played(TURNS);
    gifts = sentGifts();

    if (failed() === null) {
      receivers.get('save')!({ name: 'influence' });
      writeFileSync(
        path,
        sent.find(({ channel }) => channel === 'saveGame')!.data.data
      );
    }

    report();
  })().catch((error: any): void => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exit(1);
  });
};

if (scenario !== null) {
  play(scenario, file!);
} else {
  const failures: string[] = [];
  let checks = 0,
    finished = false;

  const expect = (
    description: string,
    actual: unknown,
    expected: unknown
  ): void => {
    checks++;

    const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

    if (a !== e) {
      failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
    }
  };

  // A run that stops before it reports has checked nothing (#473).
  process.on('exit', (code: number): void => {
    if (code === 0 && !finished) {
      process.stderr.write(
        'FAIL cityStateInfluence: stopped before the checks ran\n'
      );
      process.exitCode = 1;
    }
  });

  const finish = (): void => {
    finished = true;

    if (failures.length > 0) {
      process.stderr.write(
        `FAIL cityStateInfluence\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS cityStateInfluence: ${checks} checks\n`);
  };

  const run = (name: string, path: string): Report => {
      try {
        const output = execFileSync(
          process.execPath,
          [process.argv[1]!, '--scenario', name, path],
          {
            encoding: 'utf8',
            env: process.env,
            maxBuffer: 256 * 1024 * 1024,
            // Under a minute on its own, and several times that beside other suites.
            timeout: 5 * 60 * 1000,
          }
        );

        return JSON.parse(output.trim().split('\n').slice(-1)[0]!);
      } catch (error) {
        process.stderr.write(
          `FAIL cityStateInfluence: ${name} did not report\n${
            (error as any)?.stderr || (error as any)?.message || error
          }\n`
        );
        process.exit(1);
      }
    },
    directory = mkdtempSync(join(tmpdir(), 'city-state-influence-')),
    path = join(directory, 'game.json');

  const { error, person } = run('person', path),
    given = (type: string, of: number): number[] =>
      (['none', 'friend', 'ally'] as const).map(
        (standing) =>
          (person?.types[type]?.[standing][of] ?? NaN) -
          (person?.types[type]?.none[of] ?? NaN)
      );

  expect('a person’s game starts', error, null);
  expect(
    'with Culture, a tile inside a city state’s borders is enough to meet it, and is where it’s said to be',
    run('borders', path).borders,
    { met: [false, true], place: true }
  );

  const { religion } = run('religion', path),
    [none, friend, ally] = religion?.faith ?? [];

  expect(
    'with Religion, a city state can give faith, and a religion can hold Shared Altars',
    religion?.offered,
    [true, true]
  );
  expect(
    'whose founder’s influence, past 100, fades half as fast once the city state follows it, and comes back from below 0 as fast as ever',
    [religion?.most, ...(religion?.change ?? []), religion?.below],
    [150, -1, -0.5, 1]
  );
  expect(
    'a friend of a Faith city state is given 2 faith in the capital, and its ally 4',
    [friend! - none!, ally! - none!],
    [2, 4]
  );
  expect(
    'a friend of a Science, Gold or Production city state is given 2 in the capital, and its ally 5, 5 and 4',
    [
      given('ScienceCityState', 0),
      given('GoldCityState', 1),
      given('ProductionCityState', 2),
    ],
    [
      [0, 2, 5],
      [0, 2, 5],
      [0, 2, 4],
    ]
  );
  expect(
    'one of a Luxuries city state is given 2 luxuries in a city, which make one of its citizens happy',
    [given('LuxuriesCityState', 3), given('LuxuriesCityState', 4)],
    [
      [0, 2, 2],
      [0, 1, 1],
    ]
  );
  expect(
    'none gives anything else',
    Object.entries(person?.types ?? {}).map(([type]) =>
      [0, 1, 2, 3, 4].filter((of) => given(type, of)[2] !== 0)
    ),
    [[0], [1], [2], [3, 4]]
  );
  expect(
    'a city state is met, and told of, once a shared map shows its city',
    person?.told,
    [0, 1]
  );
  expect('and where that is, once it’s been seen', person?.place, [
    false,
    true,
  ]);
  expect(
    'Settlers and soldiers alike go onto its land with nothing to ask, and Settlers there count for nothing',
    person?.land.before,
    [['Move'], ['Move'], false, false]
  );
  expect(
    'its city stops working the tile, but it’s its land still: we’re told what soldiers there cost, and are still at peace',
    [
      person?.land.after,
      person?.notices.filter((key) => key === 'CityStates.on-land').length,
    ],
    [[true, true, true], 1]
  );
  expect(
    'the first to meet a city state is welcomed with 45 gold, and told so as they meet',
    person?.welcome,
    { gold: 45, notice: '"context":"welcome","gold":45' }
  );
  expect(
    'a gift is sent for what it was shown to be worth, to one that’s been met, and no other is',
    person?.gift,
    { gold: [400, 400, 100], influence: [0, 0, 48] }
  );
  expect(
    'the player is told as they meet it, as their standing with it changes, as it turns their Diplomat’s talks away, and as they make peace',
    [
      'CityStates.met',
      'CityStates.standing',
      'CityStates.no-talks',
      'CityStates.peace',
    ].map((key) => person?.notices.includes(key)),
    [true, true, true, true]
  );
  expect(
    'it makes peace after a war they began once they’ve stopped fighting for 10 turns',
    person?.peace,
    { during: false, early: false, after: true }
  );

  expect(
    'a game with a type of city state there isn’t is refused, not dealt another',
    run('unknown', path).error?.includes("'constructor'"),
    true
  );

  const played = run('played', path);

  if (process.argv.includes('--show')) {
    process.stdout.write(`${JSON.stringify(played, null, 1)}\n`);
  }

  expect('the game is played', played.error, null);

  // There's no save to go on with: what stopped it is what to say.
  if (played.error !== null) {
    finish();
  }

  expect(
    'the type picked is given, and the rest are each dealt one of the others',
    [played.first?.[1], [...(played.first ?? [])].sort()],
    [
      'LuxuriesCityState',
      [
        'GoldCityState',
        'LuxuriesCityState',
        'ProductionCityState',
        'ScienceCityState',
      ],
    ]
  );
  expect(
    'each is at peace with everyone it has met who didn’t go to war with it',
    played.states.flatMap(({ atWar }) => atWar),
    []
  );
  expect(
    'computer players with gold to spare send gifts to city states they have met',
    played.gifts > 0,
    true
  );
  // Each explored the world before (`StayHome`).
  expect(
    'a city state’s units keep to its city',
    played.furthest <= 3 ? 'home' : `${played.furthest} tiles away`,
    'home'
  );

  const { error: guardError, guard } = run('guard', path + '.guard');

  expect('a game with city states left unguarded is played', guardError, null);
  expect(
    'a city state left without soldiers turns to them from what it was building',
    guard?.turned,
    Array(4).fill(true)
  );
  expect(
    'a city state with an empty city guards it again, and leaves no soldier abroad',
    [
      (guard?.soldiers.length ?? 0) >= 2,
      guard?.soldiers.filter(([city, away]) => city < 2 || away > 0),
    ],
    [true, []]
  );
  expect(
    'it attacks a weak enemy beside it with soldiers to spare, but not with the two its city keeps',
    guard?.attacked.map((soldiers, index) =>
      index === 0 ? soldiers !== null : soldiers !== null && soldiers <= 2
    ),
    [true, false]
  );

  if (process.argv.includes('--show')) {
    process.stdout.write(`attacked: ${JSON.stringify(guard?.attacked)}\n`);
  }

  const loaded = run('load', path);

  expect(
    'a save keeps each one’s type, ally, and influence',
    [loaded.error, loaded.states],
    [null, played.states]
  );

  // As it was saved before there was influence: with no type, ally, influence or peace.
  const old = join(directory, 'old.json'),
    before = JSON.parse(readFileSync(path, 'utf8')),
    since = ['CityStateAffairs', 'Influence'];

  before.entities = before.entities.filter(
    ({ type }: { type: string }) => !since.includes(type)
  );
  Object.keys(before.registries)
    .filter((name) => name.startsWith('base-city-state-influence:'))
    .forEach((name) => delete before.registries[name]);
  delete before.engine.plugins['@civ-clone/base-city-state-influence'];
  writeFileSync(old, JSON.stringify(before));

  const fromBefore = run('load', old);

  expect(
    'one from before is dealt each a type, with no influence yet',
    [
      fromBefore.error,
      fromBefore.states.map(({ ally, influence, type }) => [
        type !== null,
        ally,
        influence,
      ]),
    ],
    [null, played.states.map(() => [true, null, []])]
  );

  finish();
}
