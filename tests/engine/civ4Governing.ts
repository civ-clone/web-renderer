// How a player governs Civilization IV (#2604), as its civics and state religion windows are told and as they ask for it:
//  what each civic does, what may be taken up, that the page's word is taken for nothing, and who is told of what. And
//  the orders a city's people are given.

import './lib/seed';
import '@civ-clone/ui-worker-client/Client/registerAdditionalData';
import '@civ-clone/ui-worker-client/Game';
import {
  Arabian,
  Aztec,
  Roman,
} from '@civ-clone/civ4/civilizations/Civilizations';
import {
  civicsTold,
  effectsOf,
  religionsTold,
} from '@civ-clone/ui-rules-civ4/governing';
import { ConstructBuilding } from '@civ-clone/civ4/great-people/Actions/ConstructBuilding';
import Contact from '@civ-clone/base-diplomacy-interaction-contact/Contact';
import { DiscoverAdvance } from '@civ-clone/civ4/great-people/Actions/DiscoverAdvance';
import PromoteUnit from '@civ-clone/base-unit-action-promote/PromoteUnit';
import {
  experienceDependencies,
  gainExperience,
} from '@civ-clone/base-unit-experience/experience';
import Unit from '@civ-clone/core-unit/Unit';
import { flightOf } from '@civ-clone/ui-rules-civ4/AdditionalData';
import { civ4Rules } from '@civ-clone/ui-rules-civ4';
import Client from '@civ-clone/core-client/Client';
import Effect from '@civ-clone/core-rule/Effect';
import MayOpenTalks from '@civ-clone/base-diplomacy/Rules/MayOpenTalks';
import War from '@civ-clone/base-diplomacy-declaration-war/War';
import { endWar } from '@civ-clone/civ4/diplomacy/lib/wars';
import { areEnemies } from '@civ-clone/civ4/diplomacy/lib/enemies';
import { handleDeclareWar } from '@civ-clone/ui-worker-client/Client/actions/declareWar';
import { setRemembered } from '@civ-clone/base-attitude';
import { TURNS } from '@civ-clone/civ4/diplomacy/lib/attitude';
import { LeadUnit } from '@civ-clone/civ4/great-people/Actions/LeadUnit';
import City from '@civ-clone/core-city/City';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Grassland } from '@civ-clone/civ4/world/Terrains';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import { Academy } from '@civ-clone/civ4/buildings/Buildings';
import { Pyramids, UnitedNations } from '@civ-clone/civ4/buildings/Wonders';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import { Motion, motions } from '@civ-clone/base-council/Motion';
import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import { councils } from '@civ-clone/base-council/Council';
import { PROPOSE } from '@civ-clone/civ4/councils/lib/kinds';
import type { Outcome } from '@civ-clone/civ4/councils/lib/sessions';
import Tile from '@civ-clone/core-world/Tile';
import { tileOwners } from '@civ-clone/core-territory/TileOwner';
import { Town } from '@civ-clone/civ4/improvements/TileImprovements';
import {
  GreatGeneral,
  GreatScientist,
  Nuclear,
  Warrior,
} from '@civ-clone/civ4/unit/Units';
import { ApolloProgramme } from '@civ-clone/civ4/projects/Projects';
import { partTable } from '@civ-clone/civ4/projects/projectTable';
import { shipFor } from '@civ-clone/civ4/projects/lib/ship';
import {
  buildListDetails,
  inBuildListOrder,
} from '@civ-clone/ui-worker-client/lib/buildList';
import World from '@civ-clone/core-world/World';
import { advanceOf } from '@civ-clone/civ4/science/advanceTable';
import { civicOptions } from '@civ-clone/civ4/civics/lib/civics';
import { civics } from '@civ-clone/civ4/tables/civics';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { contributedTileChanges } from '@civ-clone/ui-worker-client/contributions';
import { cultureInCities } from '@civ-clone/civ4/culture/CultureInCity';
import { cultureOf, shareOf } from '@civ-clone/civ4/culture/lib/cityCulture';
import { cultureOnTiles } from '@civ-clone/civ4/culture/CultureOnTile';
import SpreadReligion from '@civ-clone/core-religion/SpreadReligion';
import { foundedReligions } from '@civ-clone/core-religion/FoundedReligion';
import { foundReligion } from '@civ-clone/civ4/religion/lib/found';
import handleAction from '@civ-clone/ui-worker-client/Client/handleAction';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import i18next from 'i18next';
import notifications from '@civ-clone/ui-rules-civ4/notifications';
import {
  heritageOf,
  peopleOrdersOf,
} from '@civ-clone/ui-rules-civ4/AdditionalData';
import { playerCivics } from '@civ-clone/civ4/civics/PlayerCivics';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { religionTable } from '@civ-clone/civ4/religion/religionTable';

import ConvertTerm from '@civ-clone/civ4/approaches/terms/ConvertTerm';
import RightOfPassageTerm from '@civ-clone/base-deal-term-right-of-passage/RightOfPassageTerm';
import StopTradingTerm from '@civ-clone/civ4/approaches/terms/StopTradingTerm';
import { anarchyToConvert } from '@civ-clone/civ4/religion/lib/convert';
import AdoptCivicTerm from '@civ-clone/civ4/approaches/terms/AdoptCivicTerm';
import AdvanceTerm from '@civ-clone/base-deal-term-advance/AdvanceTerm';
import AnswerOffer from '@civ-clone/ui-worker-client/lib/AnswerOffer';
import Approach, { ApproachKind } from '@civ-clone/civ4/approaches/Approach';
import Deal from '@civ-clone/core-deal/Deal';
import GoldTerm from '@civ-clone/base-deal-term-gold/GoldTerm';
import JoinWarTerm from '@civ-clone/civ4/approaches/terms/JoinWarTerm';
import MapsTerm from '@civ-clone/base-deal-term-maps/MapsTerm';
import {
  OfferRefused,
  answerOffer,
  makeOffer,
  startTurn,
} from '@civ-clone/base-diplomacy/lib/offers';
import Term from '@civ-clone/core-deal/Term';
import { anarchyToAdopt } from '@civ-clone/civ4/civics/lib/revolution';
import { approachTold } from '@civ-clone/ui-rules-civ4/approaches';
import { dependenciesOf } from '@civ-clone/civ4/diplomacy/lib/dependencies';
import reconstituteData from '@civ-clone/core-data-client/reconstituteData';
import {
  registerPeopleRules,
  setMinded,
} from '@civ-clone/ui-worker-client/lib/people';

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
    process.stderr.write('FAIL civ4Governing: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const size = 20;

class Map extends FillGenerator {
  generate() {
    return Promise.resolve(
      Array.from({ length: size * size }, () => new Grassland())
    );
  }
}

const run = async (): Promise<void> => {
  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ4')!
    .load();

  const { rules } = defaultGame,
    // Laid without the game's rules, which would put villages on it, and has them from then on.
    bare = new RuleRegistry(),
    world = await new World(
      new Map(size, size, Grassland),
      bare,
      defaultGame.landMasses
    ).build();

  bare.register(...rules.entries());

  const [us, them, strangers] = [Roman, Arabian, Aztec].map((Civilization) => {
      const player = new Player(rules),
        known = new PlayerWorld(player, world, rules);

      player.setCivilization(new Civilization());
      defaultGame.players.register(player);
      known.register(...world.entries());
      defaultGame.playerWorlds.register(known);

      return player;
    }) as [Player, Player, Player],
    found = (player: Player, x: number, y: number): City =>
      new City(
        player,
        world.get(x, y),
        `${x}-${y}`,
        rules,
        defaultGame.workedTiles
      ),
    learn = (player: Player, ...advances: string[]): void =>
      advances.forEach((advance) =>
        defaultGame.playerResearch
          .getByPlayer(player)
          .addAdvance(advanceOf(advance))
      ),
    grow = (city: City, to: number): void => {
      const growth = defaultGame.cityGrowth.getByCity(city);

      while (growth.size() < to) {
        growth.grow();
      }
    },
    home = found(us, 5, 5),
    theirs = found(them, 14, 14),
    far = found(strangers, 14, 5),
    sent: string[] = [],
    send = async (order: object): Promise<void> => {
      // As the page's order comes, through what finds which action it is.
      await handleAction(
        {
          player: () => us,
          patches: {
            cities: (player: Player) =>
              sent.push(
                ...defaultGame.cities
                  .getByPlayer(player)
                  .map((city) => `city ${city.name()}`)
              ),
            city: (city: City) => sent.push(`city ${city.name()}`),
            onTiles: () => sent.push('tiles'),
            player: () => sent.push('player'),
            playerState: () => 'before',
            playerStateChanged: (before: string) => sent.push(before),
          },
        } as never,
        order as never
      );
    },
    told = (...chosen: string[]) => civicsTold(us, true, chosen),
    nowOf = (kind: string): string | undefined =>
      told()
        .kinds.find(({ name }) => name === kind)!
        .civics.find(({ isNow }) => isNow)?.name,
    offered = (): string[] =>
      told().kinds.flatMap(({ civics }) =>
        civics.filter(({ isOffered }) => isOffered).map(({ name }) => name)
      ),
    settle = (): void => {
      const own = defaultGame.extension(playerCivics).getByPlayer(us)!;

      own.change(own.civics(), 0, 0);
    };

  // What it's told.
  expect(
    'every civic is told of, by its kind, with one of each in force',
    told().kinds.map(({ name, civics }) => [
      name,
      civics.length,
      civics.filter(({ isNow }) => isNow).length,
    ]),
    civicOptions.map((name) => [name, 5, 1])
  );
  expect('none is offered before its advance', offered(), []);
  expect(
    'and says which that is, by the name its words go by',
    ['Representation', 'PoliceState', 'StateProperty'].map(
      (name) =>
        told()
          .kinds.flatMap(({ civics }) => civics)
          .find((civic) => civic.name === name)?.needs
    ),
    ['Constitution', 'Fascism', 'Communism']
  );
  expect(
    'each but the first of its kind does something',
    civics
      .filter((civic) => effectsOf(civic).length === 0)
      .map(({ key }) => key),
    told()
      .kinds.map(({ civics }) => civics[0]!)
      .filter(({ effects }) => effects.length === 0)
      .map(({ name }) => name)
  );
  expect(
    'what one does to an improvement, and to a yield, is named by both',
    effectsOf(civics.find(({ key }) => key === 'StateProperty')!).filter(
      ({ does }) => does.startsWith('improvementYieldChanges')
    ),
    [
      { does: 'improvementYieldChanges.Workshop.food', amount: 1 },
      { does: 'improvementYieldChanges.Watermill.food', amount: 1 },
    ]
  );

  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('../../src/js/translations');
  expect(
    'and the page has words for every civic, its kind and each thing it does',
    civics
      .flatMap((entry) => [
        `Civics.name.${entry.key}`,
        `Civics.kind.${entry.civicOptionType}`,
        ...effectsOf(entry).map(({ does }) => `Civics.effect.${does}`),
      ])
      .filter((key) => !i18next.exists(key)),
    []
  );

  learn(us, 'Monarchy', 'BronzeWorking');
  expect('those it may have are offered', offered(), [
    'HereditaryRule',
    'Slavery',
  ]);
  expect(
    'more changed at once cost more, and what may not be had nothing',
    [
      told().cost,
      told('HereditaryRule').cost > 0,
      told('HereditaryRule', 'Slavery').cost >= told('HereditaryRule').cost,
      told('Representation', 'nonsense').cost,
    ],
    [0, true, true, 0]
  );

  // Nothing the page makes up is done.
  for (const civics of [
    'HereditaryRule',
    ['Representation'],
    ['nonsense'],
    [null],
    { length: 1, 0: 'Slavery' },
    undefined,
  ]) {
    await send({ name: 'AdoptCivics', civics });
  }

  expect(
    'nothing made up',
    [nowOf('Government'), nowOf('Labor'), told().anarchy],
    ['Despotism', 'Tribalism', 0]
  );

  const { cost } = told('HereditaryRule', 'Slavery');

  sent.length = 0;
  await send({ name: 'AdoptCivics', civics: ['HereditaryRule', 'Slavery'] });
  expect(
    'a revolution, for as long as it was said to take',
    [nowOf('Government'), nowOf('Labor'), told().anarchy, offered(), sent],
    ['HereditaryRule', 'Slavery', cost, [], ['before', 'player']]
  );
  new Pyramids(home, rules);
  expect(
    'in Anarchy too, one a wonder shows them how to have needs no advance',
    ['Representation', 'StateProperty'].map(
      (name) =>
        told()
          .kinds.flatMap(({ civics }) => civics)
          .find((civic) => civic.name === name)?.needs
    ),
    [null, 'Communism']
  );
  settle();

  // The state's religion.
  const [buddhism, judaism] = ['Buddhism', 'Judaism'].map(
    (name) => religionTable.find(({ entry }) => entry.key === name)!
  ) as [(typeof religionTable)[number], (typeof religionTable)[number]];

  expect(
    'no religion yet, and none to go back from',
    (({ isAllowed, now, religions }) => [isAllowed, now, religions])(
      religionsTold(us, true)
    ),
    [true, null, []]
  );

  foundReligion(us, buddhism, defaultGame);
  foundReligion(them, judaism, defaultGame);

  const known = religionsTold(us, true).religions;

  expect(
    'only those in its own cities',
    known.map(({ name, cities, isOffered }) => [name, cities, isOffered]),
    [['Buddhism', 1, true]]
  );
  await send({ name: 'AdoptReligion', id: 'nonsense' });
  expect('none made up', religionsTold(us, true).now, null);
  sent.length = 0;
  await send({ name: 'AdoptReligion', id: known[0]!.id });
  expect(
    'one taken up',
    [religionsTold(us, true).now, sent],
    ['Buddhism', ['before', 'player']]
  );

  // A city's people.
  grow(home, 8);
  expect('nothing to hurry with money', peopleOrdersOf(theirs)?.hurry, null);

  settle();
  defaultGame.cityBuilds.getByCity(home).build(Warrior as never);

  const hurry = peopleOrdersOf(home)?.hurry ?? null,
    before = defaultGame.cityGrowth.getByCity(home).size();

  expect('under Slavery its people can finish a build', hurry !== null, true);
  sent.length = 0;
  await send({ name: 'HurryWithCitizens', id: home.id() });
  expect(
    'and do, as many as was said',
    [before - defaultGame.cityGrowth.getByCity(home).size(), sent],
    [hurry, ['city 5-5']]
  );
  expect(
    'none is drafted without Nationhood',
    peopleOrdersOf(home)?.draft,
    null
  );
  sent.length = 0;
  await send({ name: 'DraftCitizen', id: home.id() });
  expect('nor when asked', sent, []);

  // The land their civics change what it yields: a Town of theirs near the city, and no other land.
  const town = world.get(5, 6),
    changed = (name: string, viewer = us): string[] =>
      contributedTileChanges()
        .filter(([event]) => event === name)
        .flatMap(([, tiles]) =>
          tiles({ owns: (player: Player) => player === viewer } as never, us)
        )
        .map((tile) => `${tile.x()},${tile.y()}`);

  defaultGame.tileImprovements.register(new Town(town, rules));
  expect(
    'a change of civics sends each city’s tile and the improved land it holds',
    [changed('player:civics-changed'), changed('player:religion-changed')],
    [['5,5', '5,6'], ['5,5']]
  );
  expect(
    'and nobody else, for whom it yields what it did',
    [
      changed('player:civics-changed', them),
      changed('player:religion-changed', them),
    ],
    [[], []]
  );

  learn(us, 'Nationalism', 'Gunpowder', 'Rifling');
  await send({ name: 'AdoptCivics', civics: ['Nationhood'] });
  settle();

  // A world this small lets a player draft one in a turn, wherever it is.
  const second = found(us, 5, 12);

  [home, second].forEach((city) => {
    grow(city, 12);
    defaultGame.extension(cultureOnTiles).add(city.tile(), us, 1000);
  });

  const draftable = (): unknown[] =>
    [home, second].map((city) => peopleOrdersOf(city)?.draft ?? null);

  expect('under Nationhood any city can draft', draftable(), [
    { _: 'Rifleman' },
    { _: 'Rifleman' },
  ]);
  sent.length = 0;
  await send({ name: 'DraftCitizen', id: home.id() });
  expect(
    'once it has, no other can this turn, and the page is sent each of them',
    [draftable(), sent],
    [
      [null, null],
      ['city 5-5', 'city 5-12', 'tiles'],
    ]
  );

  expect(
    'what a city can build that’s neither unit, building, part nor Wonder is a project, listed last',
    [
      buildListDetails(ApolloProgramme, rules).group,
      inBuildListOrder(
        [ApolloProgramme, Pyramids, Warrior] as Function[],
        (Item) => Item
      ).map(({ name }) => name),
    ],
    ['project', ['Warrior', 'Pyramids', 'ApolloProgramme']]
  );

  // Who's told. `unseen` is a city we've never seen.
  let unseen: City | null = null;

  const event = (name: string, ...args: unknown[]): string | null => {
      const [, notice] = notifications.find(([event]) => event === name)!,
        told = (
          notice as (
            ...args: unknown[]
          ) => { key(): string } | { key(): string }[] | null
        )(
          {
            view: { owns: (player: Player) => player === us },
            hasMet: (player: Player) => player !== strangers,
            hasSeen: (tile: unknown) => tile !== unseen?.tile(),
          },
          ...args
        );

      return told === null
        ? null
        : [told]
            .flat()
            .map((each) => each.key())
            .join();
    },
    founded = (player: Player, city: City, ago = 0) => ({
      founder: () => player,
      holyCity: () => city,
      religion: () => buddhism.religion,
      turn: () => defaultGame.turn.value() - ago,
    });

  expect(
    'a religion is told of by who founded it, and where only if it’s ours',
    [
      event('religion:founded', founded(us, home)),
      event('religion:founded', founded(them, theirs)),
      event('religion:founded', founded(strangers, far)),
      // To where it was founded, as it's founded and when it comes back there.
      event('religion:spread', home, founded(us, home)),
      event('religion:spread', home, founded(us, home, 5)),
      event('religion:spread', home, founded(them, theirs)),
      event('religion:spread', theirs, founded(them, theirs)),
      event('player:religion-changed', us, founded(us, home)),
      event('player:religion-changed', them, founded(us, home)),
      event('player:religion-changed', them, null),
      event('player:religion-changed', strangers, null),
      event('player:anarchy-over', us),
      event('player:anarchy-over', them),
    ],
    [
      'Civ4.religion-founded.ours',
      'Civ4.religion-founded.theirs',
      'Civ4.religion-founded.unmet',
      null,
      'Civ4.religion-spread',
      'Civ4.religion-spread',
      null,
      null,
      'Civ4.religion-changed',
      'Civ4.religion-changed.none',
      null,
      'Civ4.anarchy-over',
      null,
    ]
  );
  const apollo = (city: City) => new ApolloProgramme(city.player());

  expect(
    'a project is told to those who didn’t carry it out, and a ship’s leaving to everybody',
    [
      event('project:completed', apollo(home), home),
      event('project:completed', apollo(theirs), theirs),
      event('project:completed', apollo(far), far),
      (() => {
        unseen = theirs;

        try {
          return event('project:completed', apollo(theirs), theirs);
        } finally {
          unseen = null;
        }
      })(),
      event('player:spaceship:launched', us, 1985, 10),
      event('player:spaceship:launched', them, 1985, 10),
      event('player:spaceship:launched', strangers, 1985, 10),
      event('player:spaceship:lost', strangers, true),
      event('player:spaceship:lost', strangers, false),
      event('player:spaceship:lost', them, true),
    ],
    [
      null,
      'Civ4.project-completed',
      'Civ4.project-completed.unmet',
      'Civ4.project-completed.unseen',
      'Civ4.spaceship-launched.ours',
      'Civ4.spaceship-launched',
      'Civ4.spaceship-launched.unmet',
      'Civ4.spaceship-lost.unmet',
      null,
      null,
    ]
  );

  // Each at home, as they'd meet on the same tile.
  const missile = (player: Player) =>
      new Nuclear(
        null,
        player,
        [home, theirs, far].find((city) => city.player() === player)!.tile(),
        rules
      ),
    stopped = missile(them);

  expect(
    'a nuclear weapon is told to all but whoever sent it, one that’s stopped to them too, and who it was only if we’ve met',
    [
      event('unit:nuclear-detonation', missile(us)),
      event('unit:nuclear-detonation', missile(them)),
      event('unit:nuclear-detonation', missile(strangers)),
      event('unit:nuclear-stopped', missile(us)),
      event('unit:nuclear-stopped', stopped),
      event('unit:nuclear-detonation', stopped),
      event('unit:nuclear-stopped', missile(strangers)),
      event('city:nuclear-meltdown', home),
      event('city:nuclear-meltdown', theirs),
    ],
    [
      null,
      'Unit.nuclear-attack',
      'Unit.nuclear-attack.unmet',
      'Unit.nuclear-stopped.sdi.ours',
      'Unit.nuclear-stopped.sdi',
      null,
      'Unit.nuclear-stopped.sdi.unmet',
      'City.nuclear-meltdown.accident',
      null,
    ]
  );

  expect(
    'and nobody’s told of any of it twice, by what other games say of them',
    notifications
      .map(([name]) => name)
      .filter((name) => /nuclear/.test(name))
      .filter((name) => !civ4Rules.replacesNotices?.includes(name)),
    []
  );

  const warmed = (...tiles: Tile[]): string | null =>
      event('world:global-warming', 1, tiles),
    [ourLand, theirLand] = [home, theirs].map((city) => {
      const tile = city
        .tile()
        .getNeighbours()
        .find((tile) => tile.isLand())!;

      defaultGame.extension(tileOwners).claim(tile, city);

      return tile;
    });

  expect(
    'the world warming is told to those whose land it has changed',
    [warmed(ourLand, theirLand), warmed(theirLand), warmed()],
    ['World.global-warming.ours', null, null]
  );

  const motion = (kind: string, player: Player = them): Motion =>
      new Motion('Un', kind, 1, { player }),
    decided = (
      kind: string,
      passed: boolean,
      choices: [Player, any, number][],
      winner: Player | null = null,
      members = [us, them]
    ): string | null =>
      event(
        'council:decided',
        motion(kind),
        {
          defiedBy: choices
            .filter(([, choice]) => choice === 'never')
            .map(([voter]) => voter),
          needed: 10,
          passed,
          possible: 20,
          votes: choices.map(([voter, choice, votes]) => ({
            choice,
            voter,
            votes,
          })),
          winner,
        } as Outcome,
        members
      );

  expect(
    'what a council has made of a motion is told to those who sit in it',
    [
      decided('FreeTrade', true, [[us, 'yes', 12]]),
      decided('FreeTrade', false, [[us, 'yes', 5]]),
      decided('FreeTrade', false, [
        [us, 'yes', 12],
        [them, 'never', 5],
      ]),
      decided('FreeTrade', false, [
        [them, 'yes', 12],
        [us, 'never', 5],
      ]),
      decided('FreeTrade', true, [[them, 'yes', 12]], null, [them]),
    ],
    [
      'Civ4.council.carried',
      'Civ4.council.lost',
      'Civ4.council.defied',
      'Civ4.council.defied.ours',
      null,
    ]
  );
  expect(
    'and whom it has chosen, or nearly',
    [
      decided('SecretaryGeneral', true, [[us, us, 12]], us),
      decided('SecretaryGeneral', true, [[us, them, 12]], them),
      decided('SecretaryGeneral', false, [[us, us, 2]], us),
      decided('SecretaryGeneral', false, [[us, them, 2]], them),
      decided('SecretaryGeneral', false, []),
      decided('Victory', false, [[us, us, 2]], us),
    ],
    [
      'Civ4.council.head.chosen.ours',
      'Civ4.council.head.chosen',
      'Civ4.council.head.short.ours',
      'Civ4.council.head.short',
      'Civ4.council.head.nobody',
      'Civ4.council.leader.short.ours',
    ]
  );
  expect(
    'and that there’s nothing to vote on any more',
    [
      event('council:cancelled', motion('FreeTrade'), [us, them]),
      event('council:cancelled', motion('FreeTrade'), [them]),
      // Called off as it's about somebody we've never met: we aren't told whom.
      event('council:cancelled', motion('ForceWar', strangers), [us, them]),
    ],
    ['Civ4.council.cancelled', null, 'Civ4.council.cancelled.unmet']
  );

  const launchPad = shipFor(us, defaultGame),
    flightNow = () => flightOf(launchPad);

  partTable.forEach(({ item, least }) =>
    Array.from({ length: least }, () => launchPad.add(new item(home, rules)))
  );

  const onTheGround = flightNow();

  launchPad.launch();
  expect(
    'a ship’s flight is told in turns, and what’s left of it once it has gone',
    [
      onTheGround.left,
      flightNow().left === onTheGround.turns,
      onTheGround.turns > 10,
    ],
    [null, true, true]
  );

  const general = new GreatGeneral(null, us, world.get(6, 6), rules),
    scientist = new GreatScientist(null, us, world.get(6, 6), rules),
    enemy = new Warrior(null, them, world.get(14, 13), rules),
    haul = {
      from: them,
      captured: ['Workers', 'Workers'],
      destroyed: ['Scout'],
    },
    keys = (...args: Parameters<typeof event>): unknown => event(...args);

  expect(
    'what great people do is told to whose they are',
    [
      keys('great-people:born', general, home),
      keys('great-people:born', scientist, home),
      keys('great-people:born', enemy, theirs),
      keys('great-people:joined', scientist, home),
      keys('great-people:hurried', us, home, 50),
      keys('great-people:traded', them, home, 50),
      keys('great-people:constructed', us, home, Pyramids),
      keys('great-people:constructed', us, home, Academy),
      // Learnt outright, it's told of as it is anyway.
      keys('great-people:discovered', us, advanceOf('Rifling'), 10),
      keys('great-people:discovered', us, advanceOf('Fascism'), 10),
      keys('great-people:golden-age-started', us, 'GreatPeople', 8, false),
      keys('great-people:golden-age-started', us, 'GreatPeople', 8, true),
      keys('great-people:golden-age-started', them, 'GreatPeople', 8, false),
      keys('great-people:golden-age-started', strangers, 'x', 8, false),
      keys('great-people:golden-age-ended', us),
      keys('great-people:golden-age-ended', them),
      keys('great-people:great-work-created', us, home),
      keys('great-people:great-work-created', them, theirs),
      keys('great-people:led', us, general),
      keys('great-people:led', them, enemy),
      keys('great-people:first-to-learn', us, advanceOf('Fascism')),
      keys('great-people:first-to-learn', them, advanceOf('Fascism')),
    ],
    [
      'GreatPeople.generalBorn',
      'GreatPeople.born',
      null,
      'GreatPeople.joined',
      'GreatPeople.hurried',
      null,
      'Civ4.constructed.wonder',
      'Civ4.constructed',
      null,
      'Civ4.discovered',
      'Civ4.golden-age.started',
      'Civ4.golden-age.extended',
      'Civ4.golden-age.theirs',
      null,
      'Civ4.golden-age.ended',
      null,
      'Civ4.great-work',
      null,
      'Civ4.led',
      null,
      'Civ4.first-to-learn',
      null,
    ]
  );
  expect(
    'and unrest, missions and losses to those they touch',
    [
      keys('city:culture-grown', home, 'Fledgling'),
      keys('city:culture-grown', theirs, 'Fledgling'),
      keys('city:unrest', home, them),
      keys('city:unrest', home, strangers),
      keys('city:unrest', theirs, us),
      keys('city:unrest', theirs, strangers),
      // Ours is admired somewhere we've never heard of.
      keys('city:unrest', { player: () => strangers }, us),
      keys('city:bombarded', theirs, general, 20),
      keys('city:bombarded', home, enemy, 20),
      keys('city:bombarded', theirs, enemy, 20),
      keys('religion:mission', general, theirs, founded(us, home), true),
      keys('religion:mission', general, home, founded(us, home), true),
      keys('religion:mission', general, theirs, founded(us, home), false),
      keys('religion:mission', enemy, home, founded(us, home), true),
      keys('unit:unpaid', general),
      keys('unit:unpaid', enemy),
      keys('units:withdrawn', us, them, []),
      keys('unit:pillaged-gold', general, general.tile(), 5),
      keys('units:captured', general, haul),
    ],
    [
      'Civ4.culture-grown',
      null,
      'Civ4.unrest',
      'Civ4.unrest.unmet',
      'Civ4.unrest.theirs',
      null,
      null,
      'Civ4.bombarded.theirs',
      'Civ4.bombarded.ours',
      null,
      'Civ4.mission.done',
      null,
      'Civ4.mission.failed',
      null,
      'Units.unpaid',
      null,
      'Units.withdrawn',
      'Civ4.pillaged',
      'Units.captured.many,Units.overrun',
    ]
  );

  // A city's culture, as its owner is told of it.
  defaultGame.extension(cultureInCities).forPlayer(home, them).setCulture(30);
  defaultGame
    .extension(cultureInCities)
    .forPlayer(home, strangers)
    .setCulture(10);
  defaultGame.interactions.register(new Contact(us, them, rules));

  const heritage = heritageOf(home)!;

  expect(
    'a city’s culture is told, and others’ share of it where they’ve met',
    [
      heritage.gathered === Math.floor(cultureOf(home, defaultGame)),
      heritage.next,
      heritage.shares.map(({ player, percent }) => [
        player === them,
        percent === shareOf(home, them, defaultGame) && percent > 0,
      ]),
      heritage.unrest,
    ],
    [true, 10, [[true, true]], 0]
  );

  // Whom a Great General may lead, and what there is to build, by what the page sends back.
  const pupils = [1, 2].map(
      () => new Warrior(null, us, world.get(7, 7), rules)
    ),
    toldOf = (action: object, key: string): unknown =>
      defaultGame.additionalData
        .getByType(action.constructor as never)
        .filter((data) => data.key() === key)
        .map((data) => data.data(action as never))[0],
    targetsOf = (action: object): unknown => toldOf(action, 'targets');

  expect(
    'an order’s choices are told by what’s sent back',
    [
      JSON.stringify(
        targetsOf(
          new LeadUnit(
            general.tile(),
            general.tile(),
            general,
            pupils,
            defaultGame
          )
        )
      ) === JSON.stringify(pupils.map((unit) => unit.id())),
      targetsOf(
        new ConstructBuilding(
          general.tile(),
          general.tile(),
          scientist,
          [Pyramids],
          defaultGame
        )
      ),
    ],
    [true, ['Pyramids']]
  );
  expect(
    'and a missionary’s says which religion it spreads',
    toldOf(
      new SpreadReligion(
        home.tile(),
        home.tile(),
        pupils[0]!,
        home,
        defaultGame.extension(foundedReligions).byReligion(buddhism.religion)!,
        rules
      ),
      'religion'
    ),
    'Buddhism'
  );

  // What its button says it discovers, as the page is sent it.
  const discovery = Object.values(
    (
      new DiscoverAdvance(
        general.tile(),
        general.tile(),
        scientist,
        advanceOf('Fascism')!,
        9,
        defaultGame
      ).toPlainObject() as unknown as { objects: Record<string, any> }
    ).objects
  ).find((each) => each._ === 'DiscoverAdvance');

  expect(
    'an order to discover says what',
    [discovery?.advance?._, discovery?.amount],
    ['Fascism', 9]
  );

  // What the page is told of other leaders. Nobody here plays for a person, so each is as a leader is.
  const feels = (): unknown => civ4Rules.attitude!(them, us, {} as never),
    isTooSoon = (): boolean => civ4Rules.tooSoonToTalk!(us, them);

  setRemembered(defaultGame, them, us, 'DeclaredWar', 50);
  expect(
    'a leader’s feelings are told by name, but not a stranger’s',
    [feels(), civ4Rules.attitude!(strangers, us, {} as never)],
    ['Furious', null]
  );
  setRemembered(defaultGame, them, us, 'DeclaredWar', 0);

  // War as the Foreign Advisor declares it.
  let talking = false;

  const declareWar = (civilization: string): Promise<boolean> =>
    handleDeclareWar(
      {
        talks: {
          get underWay(): boolean {
            return talking;
          },
        },
        hasMet: (other: Player) => other !== strangers,
        player: () => us,
        players: defaultGame.players,
      } as never,
      { civilization }
    );

  endWar(us, them, defaultGame);
  setRemembered(defaultGame, us, them, TURNS.peace, 100);

  const warsBegun = (): unknown[] =>
      defaultGame.interactions
        .getByPlayer(us)
        .filter((interaction) => interaction instanceof War),
    warsBefore = warsBegun().length,
    arabian = them.civilization().sourceClass().name;

  await declareWar('Roman');
  await declareWar('Aztec');
  await declareWar('Nobody');
  talking = true;
  await declareWar(arabian);
  talking = false;
  expect(
    'nobody declares war on themselves, those they haven’t met, or aren’t playing, nor in the middle of talks',
    [
      civ4Rules.mayDeclareWar!(us, strangers),
      warsBegun().length - warsBefore,
      areEnemies(us, them, defaultGame),
    ],
    [false, 0, false]
  );
  expect(
    'but may on those they have, once',
    [
      civ4Rules.mayDeclareWar!(us, them),
      await declareWar(them.civilization().sourceClass().name),
      areEnemies(us, them, defaultGame),
      civ4Rules.mayDeclareWar!(us, them),
    ],
    [true, false, true, false]
  );
  expect('nothing is said of talks in a game without them', isTooSoon(), false);
  rules.register(new MayOpenTalks(new Effect((): boolean => true)));
  expect(
    'and that it won’t talk in the first turns of a war',
    isTooSoon(),
    true
  );
  expect(
    'though not that a stranger won’t, as there’s no talking to them yet',
    civ4Rules.tooSoonToTalk!(us, strangers),
    false
  );

  const person = defaultGame.clients.entries().length;

  defaultGame.clients.register(new Client(them));
  expect('nor that another person won’t', isTooSoon(), false);
  defaultGame.clients.unregister(defaultGame.clients.entries()[person]!);
  expect('which goes with them', isTooSoon(), true);
  setRemembered(defaultGame, them, us, TURNS.war, 100);
  expect('but does later', isTooSoon(), false);

  // Where a nuclear weapon may be sent, as the page is told.
  const rocket = new Nuclear(null, us, home.tile(), rules),
    aims = (unit: Unit): { [action: string]: Tile[] } | null =>
      defaultGame.additionalData
        .getByType(unit.sourceClass())
        .filter((data) => data.key() === 'actionTargets')
        .map((data) => data.data(unit))[0] as {
        [action: string]: Tile[];
      } | null,
    reaches = (unit: Unit, city: City): boolean =>
      aims(unit)?.NuclearAttack?.includes(city.tile()) ?? false,
    atWar = [reaches(rocket, theirs), reaches(rocket, home)],
    swordless = aims(pupils[0]),
    moves = rocket.moves().value();

  rocket.moves().set(0);

  const spent = aims(rocket),
    lost = new Nuclear(null, us, home.tile(), rules);

  lost.destroy();

  const gone = aims(lost);

  rocket.moves().set(moves);
  endWar(us, them, defaultGame);

  const atPeace = aims(rocket);

  rocket.destroy();
  expect(
    'a nuclear weapon may be sent far off at whoever we’re at war with, while there’s one to send',
    [...atWar, swordless, spent, gone, atPeace],
    [true, false, null, null, null, null]
  );

  setRemembered(defaultGame, us, them, TURNS.peace, 1);
  await declareWar(arabian);
  expect(
    'nor is a war begun again as soon as it’s over',
    areEnemies(us, them, defaultGame),
    false
  );

  // A promotion taken as the page asks for it, by its name.
  const [pupil] = pupils as [Warrior, Warrior];

  gainExperience(pupil, 2, 'battle', experienceDependencies(defaultGame));

  const promoting = pupil
      .actions()
      .find((action) => action instanceof PromoteUnit)!,
    promoted = (): string[] =>
      defaultGame.unitImprovements
        .getByUnit(pupil)
        .map((improvement) => improvement.constructor.name);

  expect(
    'a unit owed a level is offered promotions by name',
    (targetsOf(promoting) as string[]).includes('CombatIPromotion'),
    true
  );
  promoting.perform();
  expect('takes none unless it’s said which', promoted(), []);
  (promoting as PromoteUnit).perform('CombatIPromotion');
  expect('and then that one', promoted(), ['CombatIPromotion']);
  // What a leader's come to the player with of its own accord is an action of theirs, which says why it's come.
  {
    defaultGame.clients.register(new Client(us));
    registerPeopleRules(defaultGame);

    const dependencies = dependenciesOf(defaultGame),
      come = async (
        why: ApproachKind,
        ...terms: Term[]
      ): Promise<Approach | OfferRefused> => {
        const made = makeOffer(
          dependencies,
          new Deal(them, us, ...terms),
          (deal, rules, turn) => new Approach(deal, why, rules, turn)
        );

        await startTurn(dependencies, us);

        return made as Approach | OfferRefused;
      },
      asked = (): AnswerOffer[] =>
        us
          .actions()
          .filter(
            (action): action is AnswerOffer => action instanceof AnswerOffer
          ),
      saidOf = (action: AnswerOffer | undefined): unknown =>
        reconstituteData(action!.value().toPlainObject() as any).said;

    learn(us, 'Writing', 'Alphabet');

    const demand = (await come(
      'DemandTribute',
      new AdvanceTerm(us, them, advanceOf('Writing'))
    )) as Approach;

    expect('a demand is one to answer', asked().length, 1);
    expect('with why it was made, and what it’s for', saidOf(asked()[0]), {
      why: 'DemandTribute',
      gives: [],
      wants: [{ kind: 'advance', name: 'Writing' }],
    });
    await answerOffer(dependencies, demand, false);
    expect('and gone once it’s answered', asked().length, 0);

    expect(
      'what isn’t handed over is named too, and the Anarchy it would bring',
      approachTold(
        new Approach(
          new Deal(
            them,
            us,
            new JoinWarTerm(us, them, strangers),
            new AdoptCivicTerm(us, them, 'HereditaryRule'),
            new GoldTerm(them, us, 30),
            new MapsTerm(them, us)
          ),
          'JoinWar',
          rules,
          defaultGame.turn
        )
      ),
      {
        why: 'JoinWar',
        gives: [{ kind: 'gold', amount: 30 }, { kind: 'MapsTerm' }],
        wants: [
          { kind: 'against', name: 'Aztec' },
          {
            kind: 'civic',
            name: 'HereditaryRule',
            anarchy: anarchyToAdopt(us, ['HereditaryRule'], defaultGame),
          },
        ],
      }
    );
    const faith = defaultGame.extension(foundedReligions).entries()[0]!,
      saidOfTerms = (why: ApproachKind, ...terms: Term[]) =>
        approachTold(
          new Approach(
            new Deal(them, us, ...terms),
            why,
            rules,
            defaultGame.turn
          )
        );

    expect(
      'a religion, an embargo and open borders are named as well',
      [
        saidOfTerms('ReligionPressure', new ConvertTerm(us, them, faith)),
        saidOfTerms('StopTrading', new StopTradingTerm(us, them, strangers)),
        saidOfTerms(
          'OpenBorders',
          new RightOfPassageTerm(them, us),
          new RightOfPassageTerm(us, them)
        ),
      ],
      [
        {
          why: 'ReligionPressure',
          gives: [],
          wants: [
            {
              kind: 'religion',
              name: 'Buddhism',
              anarchy: anarchyToConvert(us, defaultGame),
            },
          ],
        },
        {
          why: 'StopTrading',
          gives: [],
          wants: [{ kind: 'against', name: 'Aztec' }],
        },
        {
          why: 'OpenBorders',
          gives: [{ kind: 'RightOfPassageTerm' }],
          wants: [{ kind: 'RightOfPassageTerm' }],
        },
      ]
    );
    setMinded(us, true);
    expect(
      'nobody comes to a seat the computer is minding',
      await come('GiveHelp', new AdvanceTerm(them, us, advanceOf('Writing'))),
      new OfferRefused('may-not-offer')
    );
    setMinded(us, false);

    // What a council has asked of somebody, in a game loaded with that unanswered.
    const seat = new UnitedNations(home, rules),
      council = defaultGame.extension(councils).entries()[0]!,
      question = new Motion('Un', PROPOSE, defaultGame.turn.value(), {
        player: us,
      }),
      client = defaultGame.clients.getByPlayer(us)!,
      askedOf: string[] = [];

    let answers = (): void => {};

    council.setHead(us);
    defaultGame.extension(motions).register(question);
    (client as any).chooseFromList = (meta: ChoiceMeta<any>) => {
      askedOf.push(meta.key());

      return new Promise((resolve) => {
        answers = (): void => resolve(null);
      });
    };

    let settled = 0;

    const questions = [1, 2].map(() =>
      civ4Rules.turnQuestions!(us).then(() => void settled++)
    );

    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(
      'a council’s question is asked as a turn’s handed over, once, and the turn waits for it',
      [askedOf, settled],
      [['council.propose'], 0]
    );
    answers();
    await Promise.all(questions);
    await civ4Rules.turnQuestions!(us);
    expect('and not again once it’s answered', askedOf.length, 1);
    seat.destroy();
  }

  expect(
    'it all goes as plain data',
    [told(), religionsTold(us, true)],
    JSON.parse(JSON.stringify([told(), religionsTold(us, true)]))
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ4Governing (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ4Governing (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL civ4Governing: ${error?.stack ?? error}\n`);
  process.exit(1);
});
