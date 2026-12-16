// Selling an improvement (#31): the city goes out with each improvement's sale value, a `SellImprovement` action sells
//  one for its cost in shields, 1 gold each, and the city then goes out without it. A city sells one improvement a
//  turn, so a second sale that turn is refused and the rest of its improvements go out with no sale value. The
//  production picker, asked as the page asks, offers a sold improvement again (#652), and offers what two advances
//  gained at once unlock (#302).
//
// Drives a seeded game with a human `DataTransferClient`, as `improvementObsolete` does. On the human's first turn the
// test founds a city, grants Ceremonial Burial and Bronze Working together, gives it a Temple and a Library, then sells the Temple (with a Warrior in the city, sent again) and tries to sell the Library. It then builds a Temple with more shields than it costs, which can't be bought (#817), and a Warrior, which can't be bought while the city's disorder is recorded (#680). Then it
// launches a spaceship with the parts to make it, the one `LaunchSpaceship` any suite sends.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import { config } from './lib/seed';
import './lib/spawnedClients';

import {
  BronzeWorking,
  CeremonialBurial,
} from '@civ-clone/civ1-science/Advances';
import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import {
  Library,
  Temple,
} from '@civ-clone/civ1-city-improvement/CityImprovements';
import City from '@civ-clone/core-city/City';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import { Gold } from '@civ-clone/civ1-treasury/Yields';
import { Production } from '@civ-clone/civ1-world/Yields';
import Player from '@civ-clone/core-player/Player';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import { Settlers, Warrior } from '@civ-clone/civ1-unit/Units';
import { instance as cityBuildRegistryInstance } from '@civ-clone/core-city-build/CityBuildRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as cityImprovementRegistryInstance } from '@civ-clone/core-city-improvement/CityImprovementRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as playerTreasuryRegistryInstance } from '@civ-clone/core-treasury/PlayerTreasuryRegistry';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import {
  Fuel,
  Habitation,
  LifeSupport,
  Power,
  Propulsion,
  Structural,
} from '@civ-clone/civ1-spaceship/Parts';
import Part from '@civ-clone/core-spaceship/Part';
import {
  PendingEffect,
  instance as pendingEffectRegistryInstance,
} from '@civ-clone/core-pending-effect';
import { CIVIL_DISORDER } from '@civ-clone/civ1-city-happiness/lib/cityStatus';
import { soldOn } from '@civ-clone/civ1-treasury/Rules/CityImprovement/sell';
import Spaceship from '@civ-clone/core-spaceship/Spaceship';
import Spend from '@civ-clone/core-treasury/Rules/Spend';
import SpendCost from '@civ-clone/core-treasury/SpendCost';
import { instance as layoutRegistryInstance } from '@civ-clone/core-spaceship/LayoutRegistry';
import { instance as spaceshipRegistryInstance } from '@civ-clone/core-spaceship/SpaceshipRegistry';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import { actionHandled, sendAction } from './lib/sendAction';

let started = false,
  humanPlayer: Player | null = null,
  humanClient: DataTransferClient | null = null,
  helper: SimpleAIClient | null = null,
  actionHandler: ((action: any) => unknown) | null = null,
  buildListHandler: ((cityBuildId: string) => unknown) | null = null,
  buildListSent: any = null,
  pendingChoice: ((value: any) => void) | null = null,
  // Every object the patches sent since the last `flush()`.
  objectsSent: any[] = [];

const fail = (reason: string, error?: unknown): never => {
  process.stderr.write(
    `FAIL sellImprovement: ${reason}\n${
      error instanceof Error ? error.stack : String(error ?? '')
    }\n`
  );
  process.exit(1);

  throw new Error(reason);
};

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 50));

const collectObjects = (value: any): void => {
  if (value === null || typeof value !== 'object') {
    return;
  }

  if (typeof value._ === 'string') {
    objectsSent.push(value);
  }

  Object.values(value).forEach(collectObjects);
};

// The UI can't ask for a flush, but the engine sends whatever is queued at the end of every action and turn.
const flush = (): void => humanClient!.flush();

// The city, as the last patches sent it, if they sent it in full.
const citySent = (city: City): any =>
  objectsSent.find(
    (object) => object._ === 'City' && object.id === city.id() && object.name
  );

// An improvement's sale value as the UI would get it, resolving the patch's refs.
const saleValueSent = (improvementId: string): number[] | null => {
  const improvement = objectsSent.find(
    (object) => object.id === improvementId && Array.isArray(object.saleValue)
  );

  return improvement
    ? improvement.saleValue.map(
        (saleValue: any) =>
          (saleValue.value ??
            objectsSent.find((object) => object.id === saleValue['#ref'])
              ?.value) as number
      )
    : null;
};

const sell = (city: City, improvementId: string): Promise<void> =>
  sendAction(actionHandler!, {
    name: 'SellImprovement',
    id: city.id(),
    improvement: improvementId,
    treasury: playerTreasuryRegistryInstance
      .getByPlayerAndType(humanPlayer!, Gold)
      .id(),
  }).then(settle);

// What the production picker gets when it opens for the city, asked as the page asks (#324).
const buildList = (city: City): string[] => {
  buildListSent = null;

  buildListHandler!(cityBuildRegistryInstance.getByCity(city).id());

  return (buildListSent.hierarchy as { '#ref': string }[]).map(
    ({ '#ref': id }) => buildListSent.objects[id].item._
  );
};

const run = async (): Promise<void> => {
  const [founder] = unitRegistryInstance
    .getByPlayer(humanPlayer!)
    .filter((unit) => unit instanceof Settlers);

  if (!founder) {
    fail('the human player has no Settlers to start with');
  }

  await sendAction(actionHandler!, {
    name: 'ActiveUnit',
    id: founder.id(),
    unitAction: 'FoundCity',
    target: playerWorldRegistryInstance
      .getByPlayer(humanPlayer!)
      .getByTile(founder.tile())!
      .id(),
  }).then(settle);

  const [city] = cityRegistryInstance.getByPlayer(humanPlayer!);

  if (!city) {
    fail('the starting Settlers could not found a city');
  }

  // Two advances at once (#302): what each unlocks is in the picker straight away.
  const listedBefore = buildList(city),
    playerResearch = playerResearchRegistryInstance.getByPlayer(humanPlayer!);

  if (listedBefore.includes('Temple') || listedBefore.includes('Spearman')) {
    fail(
      `expected no Temple or Spearman before Ceremonial Burial and Bronze Working, got ${listedBefore}`
    );
  }

  playerResearch.addAdvance(CeremonialBurial);
  playerResearch.addAdvance(BronzeWorking);

  const listedAfterAdvances = buildList(city);

  if (
    !listedAfterAdvances.includes('Temple') ||
    !listedAfterAdvances.includes('Spearman')
  ) {
    fail(
      `expected the Temple and Spearman once both advances were gained, got ${listedAfterAdvances}`
    );
  }

  const temple = new Temple(city),
    library = new Library(city),
    treasury = playerTreasuryRegistryInstance.getByPlayerAndType(
      humanPlayer!,
      Gold
    );

  cityImprovementRegistryInstance.register(temple, library);
  treasury.set(0);

  flush();
  objectsSent = [];

  // The city as the UI gets it, with what each improvement sells for.
  collectObjects(JSON.parse(JSON.stringify(humanClient!.serialiseCity(city))));

  if (JSON.stringify(saleValueSent(temple.id())) !== '[40]') {
    fail(
      `expected the Temple to go out selling for 40, got ${JSON.stringify(
        saleValueSent(temple.id())
      )}`
    );
  }

  objectsSent = [];

  if (buildList(city).includes('Temple')) {
    fail('the picker offered a Temple to a city that has one');
  }

  // A unit in the city goes out again too: an improvement can be part of its defence (City Walls, #743).
  const garrison = new Warrior(city, humanPlayer!, city.tile());

  unitRegistryInstance.register(garrison);
  flush();
  objectsSent = [];

  await sell(city, temple.id());
  flush();

  if (
    !objectsSent.some(
      (object) =>
        object._ === 'Warrior' &&
        object.id === garrison.id() &&
        'defenceBonus' in object
    )
  ) {
    fail('the unit in the city that sold its Temple was not sent again');
  }

  if (!temple.destroyed() || treasury.value() !== 40) {
    fail(
      `selling the Temple left it ${
        temple.destroyed() ? 'gone' : 'standing'
      } and the treasury at ${treasury.value()}, not 40`
    );
  }

  // A sold improvement can be built again (#652).
  if (!buildList(city).includes('Temple')) {
    fail(
      `the picker left out the Temple the city had just sold: ${buildList(
        city
      )}`
    );
  }

  const sent = citySent(city);

  if (!sent) {
    fail('the city that sold its Temple was not sent to the UI');
  }

  if (JSON.stringify(sent.improvements ?? null).includes(temple.id())) {
    fail('the city was sent still holding its Temple');
  }

  if (JSON.stringify(saleValueSent(library.id())) !== '[]') {
    fail(
      `expected the Library to go out with no sale value once the city had sold, got ${JSON.stringify(
        saleValueSent(library.id())
      )}`
    );
  }

  // One sale a turn.
  await sell(city, library.id());
  flush();

  if (library.destroyed() || treasury.value() !== 40) {
    fail('the city sold a second improvement in the same turn');
  }

  // The sale is recorded on the city, where a save keeps it, so reloading mid-turn still refuses a second (#679).
  if (soldOn(city) !== turnInstance.value()) {
    fail(
      `expected the sale recorded for turn ${turnInstance.value()}, got ${soldOn(
        city
      )}`
    );
  }

  // Nothing to buy once the shields stored pay for the item (#817): the Temple goes out with no price, at 77 of its 40
  //  shields, and buying it anyway changes neither the gold nor the shields. A negative price used to add gold.
  const cityBuild = cityBuildRegistryInstance.getByCity(city);

  cityBuild.build(Temple);
  cityBuild.add(new Production(77));
  flush();
  objectsSent = [];
  collectObjects(JSON.parse(JSON.stringify(humanClient!.serialiseCity(city))));

  const buildSent = objectsSent.find(
    (object) => object.id === cityBuild.id() && 'spendCost' in object
  );

  if (!buildSent || JSON.stringify(buildSent.spendCost) !== '[]') {
    fail(
      `expected a Temple already paid for to go out with no price, got ${JSON.stringify(
        buildSent?.spendCost ?? null
      )}`
    );
  }

  await sendAction(actionHandler!, {
    name: 'CompleteProduction',
    id: cityBuild.id(),
    treasury: treasury.id(),
  }).then(settle);

  if (treasury.value() !== 40 || cityBuild.progress().value() !== 77) {
    fail(
      `buying a Temple already paid for left the treasury at ${treasury.value()} and the shields at ${cityBuild
        .progress()
        .value()}, not 40 and 77`
    );
  }

  // A city in civil disorder can't buy a unit (#680), going by the disorder recorded at turn processing, which the city
  //  screen shows, not its happiness now. Without the record, the same Warrior has a price.
  const unitPrice = (): unknown => {
      flush();
      objectsSent = [];
      collectObjects(
        JSON.parse(JSON.stringify(humanClient!.serialiseCity(city)))
      );

      return objectsSent.find(
        (object) => object.id === cityBuild.id() && 'spendCost' in object
      )?.spendCost;
    },
    disorder = new PendingEffect(CIVIL_DISORDER, city);

  cityBuild.build(Warrior);
  cityBuild.progress().set(1);
  pendingEffectRegistryInstance.register(disorder);

  const priceInDisorder = unitPrice();

  if (JSON.stringify(priceInDisorder) !== '[]') {
    fail(
      `expected a Warrior in a city in recorded disorder to go out with no price, got ${JSON.stringify(
        priceInDisorder ?? null
      )}`
    );
  }

  await sendAction(actionHandler!, {
    name: 'CompleteProduction',
    id: cityBuild.id(),
    treasury: treasury.id(),
  }).then(settle);

  if (treasury.value() !== 40) {
    fail(
      `buying a Warrior in recorded disorder left the treasury at ${treasury.value()}, not 40`
    );
  }

  pendingEffectRegistryInstance.unregister(disorder);

  const priceAfter = unitPrice();

  if (!Array.isArray(priceAfter) || priceAfter.length === 0) {
    fail(
      `expected a Warrior to have a price once the disorder is over, got ${JSON.stringify(
        priceAfter ?? null
      )}`
    );
  }

  // One price for a spaceship part (#713), from every rule the game has: civ1-treasury's 4 gold a shield left, doubled
  //  with none stored. civ1-spaceship priced parts too, and the city screen had two Buy buttons.
  const partPrices = ruleRegistryInstance.process(Spend, {
    building: () => ({ item: () => Habitation }),
    city: () => city,
    progress: () => ({ value: () => 0 }),
    remaining: () => 160,
  } as any) as SpendCost[];

  if (
    partPrices.length !== 1 ||
    partPrices[0].resource() !== Gold ||
    partPrices[0].value() !== 1280
  ) {
    fail(
      `a city building a spaceship part should have one price, 1280 Gold, got ${JSON.stringify(
        partPrices.map((price) => [price.resource().name, price.value()])
      )}`
    );
  }

  // Launching a spaceship (#449: no other suite sends a `LaunchSpaceship`). Put there directly, on the layout the Apollo
  //  Program gives every civilization a ship on, and built from the city with the parts of the smallest ship that can
  //  make it (#503), as `civ1-spaceship`'s own test builds it: the ship launches and the player goes out again.
  const [LayoutType] = layoutRegistryInstance.entries() as any[],
    spaceship = new Spaceship(humanPlayer!, new LayoutType());

  spaceshipRegistryInstance.register(spaceship);

  (
    [
      [Structural, 34],
      [Fuel, 8],
      [Propulsion, 8],
      [Habitation, 4],
      [LifeSupport, 4],
      [Power, 4],
    ] as [typeof Part, number][]
  ).forEach(([PartType, count]) => {
    for (let i = 0; i < count; i++) {
      spaceship.add(new PartType(city));
    }
  });

  const chance = spaceship.chanceOfSuccess(),
    flightTime = spaceship.flightTime();

  if (
    spaceship.activeParts().length !== 62 ||
    chance !== 1 ||
    !(flightTime > 0 && flightTime < Infinity)
  ) {
    fail(
      `the spaceship has ${
        spaceship.activeParts().length
      } parts working, a chance of ${chance} and a flight of ${flightTime} years, not 62, 1 and a flight that ends`
    );
  }

  flush();
  objectsSent = [];

  await sendAction(actionHandler!, {
    name: 'LaunchSpaceship',
    id: spaceship.id(),
  }).then(settle);

  if (spaceship.launched() !== turnInstance.value()) {
    fail(
      `launching the spaceship left it launched: ${JSON.stringify(
        spaceship.launched()
      )}, not on turn ${turnInstance.value()}`
    );
  }

  if (
    !objectsSent.some(
      (object) => object._ === 'Player' && object.id === humanPlayer!.id()
    )
  ) {
    fail('the player that launched its spaceship was not sent to the UI');
  }

  console.log(
    'PASS sellImprovement (two advances at once both show in the picker; the Temple goes out selling for 40, sells, and the city goes out without it; a second sale that turn is refused and the sale is recorded on the city; a Temple already paid for in shields has no price and can’t be bought; a Warrior has no price and can’t be bought while the city’s disorder is recorded, and has one after; a spaceship part has one price; a spaceship of 62 parts launches and the player goes out again)'
  );

  process.exit(0);
};

const transport = {
  receive: (channel: string, handler: (...args: any[]) => unknown) => {
    if (channel === 'action') {
      actionHandler = handler;
    }

    if (channel === 'cityBuildAvailable') {
      buildListHandler = handler;
    }

    return () => false;
  },
  receiveOnce: (channel: string, handler: (value: any) => void) => {
    if (channel === 'chooseFromList') {
      pendingChoice = handler;
    }

    return () => {
      pendingChoice = null;
    };
  },
  send: (channel: string, data: any): void => {
    if (channel === 'actionHandled') {
      actionHandled(data);

      return;
    }

    if (channel === 'chooseFromList') {
      const meta = data as ChoiceMeta<any>,
        respond = pendingChoice;

      // `receiveOnce` is registered after the send, so answer on the next tick.
      setTimeout(() =>
        helper!
          .chooseFromList(meta)
          .then((value) => {
            const [choice] = meta
              .choices()
              .filter((choice) => choice.value() === value);

            (pendingChoice ?? respond)!(choice?.id());
          })
          .catch((error) => fail('the helper could not choose', error))
      );

      return;
    }

    if (channel === 'cityBuildAvailable') {
      buildListSent = data;

      return;
    }

    if (channel === 'gameDataPatch') {
      collectObjects(JSON.parse(JSON.stringify(data)));

      return;
    }

    if (channel === 'turnStarted' && !started) {
      started = true;

      setTimeout(() =>
        run().catch((error) => fail('the test could not be played', error))
      );
    }
  },
};

engine.on('engine:start', (): void => {
  new Array(config.players).fill(0).forEach((_, index): void => {
    const player = new Player();

    playerRegistryInstance.register(player);

    if (index === 0) {
      humanPlayer = player;
      helper = new SimpleAIClient(player);

      humanClient = new DataTransferClient(player, transport as any);

      clientRegistryInstance.register(humanClient);

      return;
    }

    clientRegistryInstance.register(new SimpleAIClient(player));
  });
});

engine.setOption('players', config.players);
engine.setOption('height', config.height);
engine.setOption('width', config.width);

process.on('uncaughtException', (error) => fail('uncaught exception', error));
process.on('unhandledRejection', (error) => fail('unhandled rejection', error));

engine.start();

import('../../src/js/plugins')
  .then(() => engine.emit('plugins:load:end'))
  .catch((error) => fail('failed to load plugins', error));
