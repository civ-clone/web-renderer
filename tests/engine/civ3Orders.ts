// Where Civilization III's orders can be sent (#2548), as the page is told (`actionTargets`), with its set loaded as a game
//  loads it: what is offered, and that what isn't gives nothing hidden away.

import './lib/seed';
import '@civ-clone/ui-worker-client/Client/registerAdditionalData';
import '@civ-clone/ui-worker-client/Game';
import Fortify from '@civ-clone/base-unit-action-fortify/Fortify';
import {
  Airport,
  Library,
} from '@civ-clone/civ3/city-improvement/CityImprovements';
import {
  Bomber,
  Catapult,
  Helicopter,
  Infantry,
  StealthBomber,
  Warrior,
  Workers,
} from '@civ-clone/civ3/unit/Units';
import { plantedForests } from '@civ-clone/civ3/world/PlantedForest';
import Terrain from '@civ-clone/core-terrain/Terrain';
import { Forest, Grassland, Sea, Tundra } from '@civ-clone/civ3/world/Terrains';
import { Mine, Road } from '@civ-clone/civ3/world/TileImprovements';
import type { ActionContext } from '@civ-clone/ui-worker-client/Client/actions/ActionContext';
import { Airfield } from '@civ-clone/civ3/structures/Structures';
import StealthBombard from '@civ-clone/civ3/bombard/StealthBombard';
import StealthAttack from '@civ-clone/civ3/bombard/StealthAttack';
import City from '@civ-clone/core-city/City';
import CityBuild from '@civ-clone/core-city-build/CityBuild';
import Client from '@civ-clone/core-client/Client';
import CityGrowth from '@civ-clone/core-city-growth/CityGrowth';
import PickGenerator from '@civ-clone/core-world-generator/Rules/PickGenerator';
import Accept from '@civ-clone/core-diplomacy/Proposal/Accept';
import { Agreement, agreements } from '@civ-clone/core-agreement/Agreement';
import AllianceAgainstTerm from '@civ-clone/base-deal-term-alliance-against/AllianceAgainstTerm';
import Deal from '@civ-clone/core-deal/Deal';
import Negotiation from '@civ-clone/core-diplomacy/Negotiation';
import PeaceTerm from '@civ-clone/base-deal-term-peace/PeaceTerm';
import {
  contributedBreaks,
  contributedTileChanges,
} from '@civ-clone/ui-worker-client/contributions';
import '@civ-clone/ui-rules-civ3/worker';
import JoinWar from '@civ-clone/library-diplomacy/Proposals/JoinWar';
import JoinWarWithGift from '@civ-clone/library-diplomacy/Proposals/JoinWarWithGift';
import Gold from '@civ-clone/base-city-yield-gold/Gold';
import OfferPeace from '@civ-clone/library-diplomacy/Proposals/OfferPeace';
import { Contact } from '@civ-clone/civ3/diplomacy/Interactions';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { ClearForest, Pillage } from '@civ-clone/civ3/unit/Actions';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import { declareWar } from '@civ-clone/civ3/diplomacy/lib/declareWar';
import { dependenciesOf } from '@civ-clone/civ3/diplomacy/registerRules';
import { SmartWeapons } from '@civ-clone/civ3/science/Advances';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import World from '@civ-clone/core-world/World';
import { addPlayer } from '@civ-clone/civ3/player/lib/addPlayer';
import { attackOdds } from '@civ-clone/simple-ai-client/lib/Unit/attackOdds';
import { handleActiveUnit } from '@civ-clone/ui-worker-client/Client/actions/unit';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { civ3Rules } from '@civ-clone/ui-rules-civ3';
import { remember } from '@civ-clone/civ3/diplomacy/lib/attitude';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import i18next from 'i18next';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import unitWithoutActions from '@civ-clone/ui-worker-client/lib/unitWithoutActions';
import { worldChoices } from '@civ-clone/core-world-generator/Rules/WorldChoices';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL civ3Orders: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

// The key's value for `object`, as the client's payload would carry it.
const additional = (object: any, key: string): unknown =>
  additionalDataRegistryInstance
    .getByType(object.sourceClass())
    .find((additionalData) => additionalData.key() === key)
    ?.data(object);

const size = 40;

class Map extends FillGenerator {
  generate() {
    return Promise.resolve(
      Array.from({ length: size * size }, (_, index) =>
        index % size === 30 ? new Sea() : new Grassland()
      )
    );
  }
}

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('../../translations/civ2-world/en');
  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ3')!
    .load();
  const { rules } = defaultGame;

  // Two players are put on this world by hand, below, so it seats nobody and starts no game as it's built.
  rules.unregister(
    rules.getById('civ3-player:world/built/choose-start-tiles')!
  );

  const world = await new World(
      new Map(size, size, Grassland),
      rules,
      defaultGame.landMasses
    ).build(),
    us = addPlayer(defaultGame, world),
    them = addPlayer(defaultGame, world),
    at = (x: number, y: number): Tile => world.get(x, y),
    addCity = (player: Player, x: number, y: number): City => {
      const city = new City(player, at(x, y), `${x}-${y}`, rules);

      if (!defaultGame.cities.entries().includes(city)) {
        defaultGame.cities.register(city);
      }

      if (!defaultGame.cityGrowth.filter((g) => g.city() === city).length) {
        defaultGame.cityGrowth.register(new CityGrowth(city, rules));
      }

      if (!defaultGame.cityBuilds.filter((b) => b.city() === city).length) {
        defaultGame.cityBuilds.register(
          new CityBuild(city, defaultGame.availableCityBuildItems, rules)
        );
      }

      return city;
    },
    discover = (player: Player, tiles: Tile[]): void => {
      const playerWorld: PlayerWorld =
        defaultGame.playerWorlds.getByPlayer(player);

      playerWorld.register(
        ...tiles.filter((tile) => playerWorld.getByTile(tile) === null)
      );
    },
    ready = <T extends Unit>(unit: T): T => {
      unit.moves().set(unit.movement().value());

      return unit;
    },
    targets = (unit: Unit): { [action: string]: Tile[] } =>
      (additional(unit, 'actionTargets') as {
        [action: string]: Tile[];
      } | null) ?? {},
    goes = (unit: Unit, action: string, tile: Tile): boolean =>
      targets(unit)[action]?.includes(tile) ?? false;

  // They meet in peace, and go to war.
  defaultGame.interactions.register(new Contact(us, them, rules));
  declareWar(dependenciesOf(defaultGame), us, them);

  const home = addCity(us, 10, 10),
    other = addCity(us, 20, 20),
    theirs = addCity(them, 16, 10),
    undiscovered = at(10, 14),
    // One next to our city, and one nobody of ours can see.
    seen = new Warrior(null, them, at(11, 11), rules),
    unseen = new Warrior(null, them, at(10, 15), rules);

  discover(
    us,
    world.tiles().filter((tile) => tile !== undiscovered)
  );

  const infantry = ready(new Infantry(null, us, home.tile(), rules));

  expect(
    'Infantry with no Helicopter and no Airport can be sent nowhere',
    targets(infantry),
    {}
  );

  // Nothing here has the firepower the shared computer players go by, and they'd see every battle as hopeless.
  expect(
    'a computer player sees that it could beat a Warrior with Infantry, and not Infantry with a Warrior',
    [
      attackOdds(
        { ruleRegistry: rules, unitRegistry: defaultGame.units } as any,
        infantry,
        seen.tile()
      ) > 0.9,
      attackOdds(
        { ruleRegistry: rules, unitRegistry: defaultGame.units } as any,
        seen,
        infantry.tile()
      ) < 0.1,
    ],
    [true, true]
  );

  const choices = worldChoices(rules);

  expect(
    'a new game can choose five things about its world, each with words the game setup has',
    [
      choices.map(({ key }) => key),
      choices
        .flatMap(({ key, values }) =>
          ['name', ...values.map((value) => value.key)].map(
            (name) => `WorldChoice.${key}.${name}`
          )
        )
        .filter((name) => !i18next.exists(name, { lng: 'en', ns: 'world' })),
    ],
    [['landMass', 'landForm', 'climate', 'temperature', 'worldAge'], []]
  );

  // As the worker sets them from what the page sends.
  defaultGame.engine.setOption('climate', -1);
  defaultGame.engine.setOption('worldAge', 1);

  const [Generator] = rules.process(PickGenerator) as any[],
    { climate, age, landMass } = new Generator(40, 40).settings();

  expect(
    'those picked reach the world’s generator, and the rest are left for it to roll',
    [climate, age, landMass ?? null],
    [-1, 1, null]
  );

  const helicopter = ready(new Helicopter(null, us, home.tile(), rules));

  expect(
    'a Helicopter drops it on land it can see or remembers, but not on a unit in sight, a city, or land undiscovered; and somebody out of sight isn’t given away',
    [
      at(10, 12),
      at(11, 11),
      at(16, 10),
      undiscovered,
      unseen.tile(),
      at(10, 10),
      at(10, 30),
    ].map((tile) => goes(infantry, 'Paradrop', tile)),
    [true, false, false, false, true, false, false]
  );

  infantry.moves().set(0);
  expect('one that has moved isn’t dropped', targets(infantry), {});
  ready(infantry);
  helicopter.destroy();
  expect('nor one whose Helicopter is lost', targets(infantry), {});

  defaultGame.cityImprovements.register(
    new Airport(home, rules) as any,
    new Airport(other, rules) as any
  );
  expect(
    'between Airports it is flown to the other city, and nowhere else',
    [Object.keys(targets(infantry)), targets(infantry).Airlift?.length],
    [['Airlift'], 1]
  );
  expect(
    'that city is the other',
    goes(infantry, 'Airlift', other.tile()),
    true
  );

  const bomber = ready(new Bomber(null, us, home.tile(), rules));

  new Airfield(at(12, 12), us, rules);
  expect(
    'a Bomber fires on whom it sees, moves to a city or an airfield of ours, and looks over anywhere it reaches',
    [
      goes(bomber, 'Bombard', seen.tile()),
      goes(bomber, 'Bombard', unseen.tile()),
      goes(bomber, 'Rebase', other.tile()),
      goes(bomber, 'Rebase', at(12, 12)),
      goes(bomber, 'Rebase', theirs.tile()),
      goes(bomber, 'Reconnaissance', at(10, 15)),
      goes(bomber, 'PrecisionStrike', theirs.tile()),
    ],
    [true, false, true, true, false, true, false]
  );

  expect(
    'land it has yet to discover is told apart, by its place',
    [
      goes(bomber, 'Reconnaissance', undiscovered),
      additional(bomber, 'undiscoveredTargets'),
    ],
    [false, { Reconnaissance: [[undiscovered.x(), undiscovered.y()]] }]
  );
  expect(
    'which goes only with the unit the page asked about',
    (unitWithoutActions(bomber).keys() as string[]).filter((key) =>
      /targets/i.test(key)
    ),
    []
  );

  {
    // Sent for its place, as the page has no id for it that the worker would know.
    const flown: string[] = [],
      ctx = {
        actions: { setUnitWithActions: (): void => {} },
        notifier: { notify: (): void => {} },
        patches: {
          city: (): void => {},
          onTiles: (_from: Tile, to: Tile): void => {
            flown.push(`${to.x()},${to.y()}`);
          },
          unit: (): void => {},
        },
        talks: { talkAfterAction: async (): Promise<void> => {} },
        view: { world: () => defaultGame.playerWorlds.getByPlayer(us) },
      } as unknown as ActionContext,
      send = (unitAction: string, at: unknown): Promise<boolean> =>
        handleActiveUnit(
          ctx,
          { at, name: 'ActiveUnit', target: 'made-up', unitAction } as any,
          { value: () => ready(bomber) } as any
        ) as Promise<boolean>,
      place = { x: undiscovered.x(), y: undiscovered.y() },
      log = console.log;

    // Each refusal is logged.
    console.log = (): void => {};
    await send('Rebase', place);
    await send('Reconnaissance', { x: 10, y: 15 });
    await send('Reconnaissance', { x: 'constructor' });
    await send('Reconnaissance', null);
    await send('constructor', place);
    expect('no other order goes there, nor that one anywhere else', flown, []);
    await send('Reconnaissance', place);
    console.log = log;

    expect('but it flies there', flown, [`${place.x},${place.y}`]);
    expect(
      'and finds the land',
      [
        defaultGame.playerWorlds.getByPlayer(us).getByTile(undiscovered) !==
          null,
        additional(ready(bomber), 'undiscoveredTargets'),
      ],
      [true, null]
    );
  }

  const stealth = ready(new StealthBomber(null, us, home.tile(), rules));

  defaultGame.cityImprovements.register(new Library(theirs, rules) as any);
  defaultGame.playerResearch.getByPlayer(us).addAdvance(SmartWeapons);
  expect(
    'a city out of sight isn’t offered for a precision strike',
    goes(stealth, 'PrecisionStrike', theirs.tile()),
    false
  );
  new Warrior(null, us, at(15, 10), rules);
  expect(
    'and is once somebody sees it',
    goes(stealth, 'PrecisionStrike', theirs.tile()),
    true
  );

  // Whom it picks out of a stack, which takes more than one to pick from.
  expect(
    'a stealth bombing isn’t offered on somebody alone',
    [
      goes(stealth, 'StealthBombard', seen.tile()),
      additional(stealth, 'targetChoices'),
    ],
    [false, null]
  );

  const gun = new Catapult(null, them, seen.tile(), rules);

  expect(
    'and is on a stack, with the types there are to pick from, by the tile',
    [
      goes(stealth, 'StealthBombard', seen.tile()),
      additional(stealth, 'targetChoices'),
      additional(bomber, 'targetChoices'),
    ],
    [true, { StealthBombard: { '11,11': ['Warrior', 'Catapult'] } }, null]
  );
  expect(
    'which go only with the unit the page asked about',
    (unitWithoutActions(stealth).keys() as string[]).includes('targetChoices'),
    false
  );
  expect(
    'a stealth attack says whom it can pick',
    additional(
      new StealthAttack(home.tile(), seen.tile(), stealth, defaultGame),
      'targets'
    ),
    ['Warrior', 'Catapult']
  );

  // Ordered on one that has gone by the time it's sent, both do nothing: nobody else is hit in its place.
  {
    const struck: unknown[] = [],
      resent: boolean[] = [],
      log = console.log,
      [there] = defaultGame.playerWorlds
        .getByPlayer(us)
        .filter((tile) => tile.tile() === seen.tile()),
      performed = StealthBombard.prototype.perform,
      attacked = StealthAttack.prototype.perform,
      fortified = Fortify.prototype.perform,
      noted = function (this: object, choice?: unknown): void {
        struck.push([this.constructor.name, choice]);
      },
      send = async (
        unit: Unit,
        unitAction: string,
        choice: string
      ): Promise<unknown> =>
        handleActiveUnit(
          {
            actions: { setUnitWithActions: () => {} },
            notifier: { notify: () => {} },
            patches: {
              unit: (sent: Unit) => resent.push(sent === unit),
              city() {},
              onTiles() {},
            },
            talks: { talkAfterAction: async () => {} },
            view: { world: () => defaultGame.playerWorlds.getByPlayer(us) },
          } as unknown as ActionContext,
          {
            choice,
            name: 'ActiveUnit',
            target: there!.id(),
            unitAction,
          } as any,
          { value: () => unit } as any
        ),
      offered = stealth.actions;

    StealthBombard.prototype.perform = noted;
    StealthAttack.prototype.perform = noted;
    console.log = (): void => {};

    for (const [name, choice] of [
      ['StealthBombard', 'Bomber'],
      ['StealthBombard', 'Catapult'],
    ]) {
      await send(stealth, name!, choice!);
    }

    // A submarine's, which there's no sea here for.
    stealth.actions = ((to: Tile) => [
      new StealthAttack(home.tile(), to, stealth, defaultGame),
    ]) as never;
    await send(stealth, 'StealthAttack', 'Bomber');
    await send(stealth, 'StealthAttack', 'Catapult');

    // And where there is nothing left at all to choose from.
    stealth.actions = ((to: Tile) => [
      new Fortify(home.tile(), to, stealth, defaultGame.rules),
    ]) as never;
    Fortify.prototype.perform = noted;
    await send(stealth, 'Fortify', 'Catapult');
    Fortify.prototype.perform = fortified;

    console.log = log;
    StealthBombard.prototype.perform = performed;
    StealthAttack.prototype.perform = attacked;
    stealth.actions = offered;
    expect('only whom it offers is struck', struck, [
      ['StealthBombard', 'Catapult'],
      ['StealthAttack', 'Catapult'],
    ]);
    expect('and the unit is sent again each time', resent, [
      true,
      true,
      true,
      true,
      true,
    ]);
  }

  gun.destroy();

  // How a computer player feels, as a report is told. It's never said of a person.
  remember(defaultGame, them, us, 'razed-our-city', 20);
  defaultGame.clients.register(new Client(us));
  expect(
    'a computer player’s feelings are told, and a person’s never are',
    [
      [them, us],
      [us, them],
    ].map(([holder, toward]) =>
      civ3Rules.attitude!(holder, toward, {
        interactionRegistry: defaultGame.interactions,
        ruleRegistry: rules,
        turn: defaultGame.turn,
      })
    ),
    ['furious', null]
  );

  // What clearing a forest leaves: what it was planted on, or Plains for one that was always there.
  const cleared = (planted: boolean, Ground: typeof Terrain): unknown => {
    const tile = at(22, 26);

    tile.setTerrain(new Ground());

    const workers = ready(new Workers(null, us, tile, rules));

    // Which the rules remember as it's planted.
    tile.setTerrain(new Forest());

    const forests = defaultGame.extension(plantedForests);

    if (!planted) {
      forests.unregister(...forests.entries());
    }

    const order = workers
        .actions(tile)
        .find((action) => action instanceof ClearForest),
      left = order === undefined ? 'no order' : additional(order, 'result');

    forests.unregister(...forests.entries());
    workers.destroy();
    tile.setTerrain(new Grassland());

    return left;
  };

  expect(
    'clearing a forest says it leaves what it was planted on, or Plains',
    [
      cleared(true, Grassland),
      cleared(true, Tundra),
      cleared(false, Grassland),
    ],
    ['Grassland', 'Tundra', 'Plains']
  );

  // A war that has only just begun, in which nobody talks yet. `them` and `us` are at one, from above.
  expect(
    'it is too soon to talk just after a war begins, and not to somebody we have no war with',
    [
      civ3Rules.tooSoonToTalk!(us, them),
      civ3Rules.tooSoonToTalk!(us, addPlayer(defaultGame, world)),
    ],
    [true, false]
  );

  // Agreeing to a leader's peace while allied with somebody against them, and with no such alliance.
  {
    const ally = addPlayer(defaultGame, world),
      answer = (): unknown =>
        additional(
          new Accept(
            us,
            new OfferPeace(them, new Negotiation(them, us, rules), rules),
            rules
          ),
          'breaks'
        ),
      unallied = answer(),
      alliance = new Agreement(
        us,
        ally,
        [
          new AllianceAgainstTerm(us, ally, them),
          new AllianceAgainstTerm(ally, us, them),
        ],
        20,
        1
      );

    defaultGame.extension(agreements).register(alliance);
    expect(
      'agreeing to a peace says whom it breaks an agreement with',
      [unallied, answer()],
      [[], [ally.civilization().sourceClass().name]]
    );

    // And so does offering another person peace, which the Deals add-on answers for.
    for (const part of ['deals', 'deals-civ3', 'ui-deals#worker']) {
      await pluginSets.loaders[`@civ-clone/${part}`]!();
    }

    expect(
      'offering a peace says whom it breaks an agreement with',
      [them, ally].map((other) =>
        contributedBreaks(new Deal(us, other, new PeaceTerm(us, other)), us)
      ),
      [[ally.civilization().sourceClass().name], []]
    );
    defaultGame.extension(agreements).unregister(alliance);

    // A leader's call to war, on somebody we have something agreed with, and while allied against the caller.
    const target = addPlayer(defaultGame, world),
      name = (player: Player): string =>
        player.civilization().sourceClass().name,
      called = (gift: boolean): unknown => {
        const negotiation = new Negotiation(them, us, rules);

        return additional(
          new Accept(
            us,
            gift
              ? new JoinWarWithGift(
                  target,
                  new Gold(50),
                  them,
                  negotiation,
                  rules
                )
              : new JoinWar(target, them, negotiation, rules),
            rules
          ),
          'breaks'
        );
      },
      unagreed = [called(false), called(true)],
      passage = new Agreement(
        us,
        target,
        [new AllianceAgainstTerm(us, target, ally)],
        20,
        1
      );

    defaultGame.extension(agreements).register(passage);

    const agreed = [called(false), called(true)];

    defaultGame.extension(agreements).register(alliance);
    expect(
      'answering a call to war says whom it breaks an agreement with, the one it is on among them',
      [unagreed, agreed, called(true)],
      [
        [[], []],
        [[name(target)], [name(target)]],
        [name(ally), name(target)],
      ]
    );
    defaultGame.extension(agreements).unregister(passage, alliance);
  }

  // A first city can be abandoned once there's a second, which has it sent again; neither of more changes the others.
  {
    const founder = addPlayer(defaultGame, world),
      [, sentAfter] = contributedTileChanges().find(
        ([event]) => event === 'city:created'
      )!,
      founding = [
        [3, 3],
        [3, 8],
        [3, 13],
      ].map(([x, y], index) => {
        const city = new City(founder, at(x!, y!), `Founded ${index}`);

        defaultGame.cities.register(city);

        return sentAfter({} as never, city).map((tile) => [tile.x(), tile.y()]);
      });

    expect('founding a second city has the first sent again', founding, [
      [],
      [[3, 3]],
      [],
    ]);
  }

  // What there is to pillage, for the player to choose from.
  new Mine(at(22, 22), rules);
  new Road(at(22, 22), rules);

  const raider = ready(new Warrior(null, us, at(22, 22), rules)),
    pillage = raider
      .actions(at(22, 22))
      .find((action) => action instanceof Pillage);

  expect(
    'a Pillage says what there is to take',
    pillage === undefined
      ? 'no pillage'
      : [...(additional(pillage, 'targets') as string[])].sort(),
    ['Mine', 'Road']
  );

  {
    // What working the targets out costs, each time the unit is sent: printed, not checked.
    ready(new Helicopter(null, us, home.tile(), rules));
    ready(infantry);

    const time = (unit: Unit): string => {
      const started = process.hrtime.bigint();

      for (let i = 0; i < 10; i++) {
        additional(unit, 'actionTargets');
      }

      return (Number(process.hrtime.bigint() - started) / 1e7).toFixed(1);
    };

    process.stdout.write(
      `targets: Infantry ${time(infantry)}ms, Bomber ${time(
        bomber
      )}ms, Stealth Bomber ${time(stealth)}ms\n`
    );
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ3Orders (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ3Orders (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL civ3Orders: ${error?.stack ?? error}\n`);
  process.exit(1);
});
