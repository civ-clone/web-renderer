// The engine events that change what the player is sent (#449), moved out of `DataTransferClient`: each listener queues
//  the patches for what the event changed, which are built and sent at the next flush. One of them flushes: every
//  `unit:moved`, anyone's, which is how the AI's moves reach the UI.
//
// What the player is told of these events is in `notifications/`, registered after these, so that what an event
//  changes is queued before the player is told of it.

import Advance from '@civ-clone/core-science/Advance';
import City from '@civ-clone/core-city/City';
import CityBuild from '@civ-clone/core-city-build/CityBuild';
import CityImprovement from '@civ-clone/core-city-improvement/CityImprovement';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Engine from '@civ-clone/core-engine/Engine';
import GoodyHut from '@civ-clone/core-goody-hut/GoodyHut';
import InciteRevolt from '@civ-clone/base-unit-action-incite-revolt/InciteRevolt';
import JoinCity from '@civ-clone/library-unit/Actions/JoinCity';
import Player from '@civ-clone/core-player/Player';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import PlayerTile from '@civ-clone/core-player-world/PlayerTile';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import UnitAction from '@civ-clone/core-unit/Action';
import Yield from '@civ-clone/core-yield/Yield';
import { FURTHEST_SIGHT } from '@civ-clone/base-unit-seen/lib/submerged';
import { hidesUnits } from '@civ-clone/base-unit-seen/lib/seen';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';
import Automation from '../Automation';
import { CityNewsCollector } from '../cityNews';
import { ClientContext, Disposer, Registries } from '../ClientContext';
import { filterToReference, filterToReferenceAllExcept } from '../refs';
import { knownUnknownCity } from '../standIns';
import {
  contributedForeignCityChanges,
  contributedForeignCityNarrowing,
  contributedForeignUnitEvents,
  contributedTileChanges,
} from '../../contributions';
import { narrowedOnTile, wasSentTo } from '../foreignForViewer';
import { Rubble, instance as rubbleInstance } from '../../lib/rubble';
import { sendMoved } from '../../AdditionalData/aboard';
import { sendsTileYields } from '../../AdditionalData/cityTileYields';
import type UnknownCity from '../../UnknownObjects/City';
import {
  type WorkerRules,
  currentWorkerRules,
  workerRules,
} from '../../workerRules';

export type PatchEventsContext = Pick<
  ClientContext,
  | 'view'
  // The patches queued for the player, and the flush that sends them.
  | 'patches'
  // What the player may see, which a rival's city, a build or research goes through when it changes.
  | 'dataFilter'
> &
  // What the player knows of a square, the city on one and the units on one; and a player's cities, and every city, for
  //  the cities a changed square or a rival's advance changes (M2c).
  Registries<{
    cities: 'getByTile' | 'getByPlayer' | 'entries';
    // Every player, whose ages are worked out as the client starts (D9).
    players: 'entries';
    units: 'getByPlayer' | 'getByTile';
    // Whether they hide any units from others.
    rules: 'get';
  }> & {
    // Whether this is our turn, automated, read as each event happens: automation is turned on and off mid-game.
    automation: Pick<Automation, 'automatedTurn'>;
    // What happened to each city during the engine call under way: a city captured from us, destroyed or abandoned.
    cityNews: Pick<CityNewsCollector, 'of'>;
    // The rubble destroyed cities leave, which breaks down as the turns go (`lib/rubble.ts`): every client's the same.
    rubble?: Pick<Rubble, 'changing'>;
    // Whether a unit that moved was aboard something: the game's own, unless given.
    transports?: Pick<typeof defaultGame.transports, 'getByUnit' | 'hasUnit'>;
    // What is built on the map, some of it a player's own: the game's own, unless given.
    tileImprovements?: Pick<typeof defaultGame.tileImprovements, 'filter'>;
  };

export const registerPatchEvents = (
  engine: Pick<Engine, 'on' | 'off'>,
  ctx: PatchEventsContext
): Disposer => {
  const listeners: [string, (...args: any[]) => void][] = [],
    on = (event: string, listener: (...args: any[]) => void): void => {
      engine.on(event, listener);

      listeners.push([event, listener]);
    };

  // What our units see of others' that can be hidden (submarines) has changed about `tiles`: those they may have come
  //  into sight on, or gone out of it, go again. None where the rules hide nothing.
  const lookAgain = (...tiles: Tile[]): void => {
    if (!hidesUnits(ctx.rules)) {
      return;
    }

    tiles
      .flatMap((tile) => tile.getSurroundingArea(FURTHEST_SIGHT).entries())
      .filter((tile: Tile) =>
        ctx.units.getByTile(tile).some((unit: Unit) => ctx.view.mayMiss(unit))
      )
      .forEach((tile: Tile) => ctx.patches.tile(tile));
  };

  // Whether `unit` is hidden from us on `tile`, where it is or has just left: nothing we're sent of the tile has it, and
  //  sending the tile again would say that something had come or gone.
  const hidden = (unit: Unit, tile: Tile = unit.tile()): boolean =>
    !ctx.view.owns(unit.player()) && !ctx.view.sees(unit, tile);

  // The squares whose rubble breaks down a little more, or goes, as a turn starts, sent again: the map draws it from
  //  the square (`AdditionalData/rubble.ts`). Those the player has seen.
  on('turn:start', (turn: number) =>
    (ctx.rubble ?? rubbleInstance).changing(turn).forEach(([x, y]) => {
      const playerTile = ctx.view.world().get(x, y);

      if (playerTile instanceof PlayerTile) {
        ctx.patches.tile(playerTile);
      }
    })
  );

  // The rival cities' stand-ins whose narrowed fields are about `tile` (`narrowedOnTile`): none where no plugin says.
  //  Only those the player knows of, on a tile they know or sent them (a rival unit's home, say): the stand-ins are
  //  every client's in the worker (each seat's in a network game), so one another player was sent says nothing of
  //  whether this one has heard of the city.
  const rivalCitiesOn = (tile: Tile): UnknownCity[] => {
    if (
      ![...contributedForeignCityNarrowing().values()].some(
        ({ onTile }) => onTile !== undefined
      )
    ) {
      return [];
    }

    return ctx.cities.entries().flatMap((city: City) => {
      const unknownCity = city.destroyed() ? undefined : knownUnknownCity(city);

      return unknownCity !== undefined &&
        !ctx.view.owns(city.player()) &&
        (ctx.view.tile(city.tile()) !== null ||
          wasSentTo(unknownCity, ctx.view)) &&
        narrowedOnTile(unknownCity, tile.x(), tile.y())
        ? [unknownCity]
        : [];
    });
  };

  on('player:visibility-changed', (tile, player) => {
    if (!ctx.view.owns(player)) {
      return;
    }

    const playerTile = ctx.view.tile(tile);

    // A square newly seen in one of our cities' areas is one of its `tiles` from now on, where it was undiscovered
    //  (#411).
    if (!ctx.automation.automatedTurn()) {
      ctx.patches.citiesAround(tile);
    }

    // `PlayerWorld.register` adds the square before it says it is seen, so it is never missing here (#478).
    if (playerTile === null) {
      // Never reached today (`PlayerWorld.register` adds the tile before the rule fires); say so if it ever is,
      //  rather than dropping the square silently.
      console.warn(
        `visibility-changed: no PlayerTile yet for ${tile.x()},${tile.y()}`
      );

      return;
    }

    ctx.patches.seenTile(ctx.view.world(), playerTile);

    // Each rival's city the player has been sent whose plugins' fields, as last seen, are about the tile: sent again,
    //  as what the player may know of it is narrowed to what they've seen (plugin-culture#4), so a rival's territory
    //  on the tile shows once it's seen rather than once the city is next sent.
    rivalCitiesOn(tile).forEach((unknownCity) =>
      ctx.patches.rivalCity(unknownCity)
    );
  });

  ['unit:created', 'unit:defeated', 'unit:lost-at-sea'].forEach((event) => {
    on(event, (unit) => {
      const playerTile = ctx.view.tile(unit.tile());

      if (!playerTile || hidden(unit)) {
        return;
      }

      ctx.patches.tile(playerTile);

      if (!ctx.view.owns(unit.player())) {
        return;
      }

      lookAgain(unit.tile());

      // The unit, the player's list of units, and its home city, which supports it (#411). Each is built when the
      //  patch is sent, so a unit gone by then, a Settlers that founded a city, isn't put back (#138).
      ctx.patches.unit(unit);
      ctx.patches.city(unit.city());

      if (event === 'unit:created') {
        ctx.patches.playerKey('units', unit.player());
      }
    });
  });

  // The winner of a battle in rounds (M2b) comes out of it damaged: its square goes again, with its hit points, and the
  //  unit itself if it's ours. Only a unit with damage: a game without it (Civ1) sends what it always did.
  on('unit:defeated', (loser: Unit, winner?: Unit) => {
    if (!winner || winner.destroyed() || winner.damage() === 0) {
      return;
    }

    const playerTile = ctx.view.tile(winner.tile());

    if (!playerTile || hidden(winner)) {
      return;
    }

    ctx.patches.tile(playerTile);

    if (ctx.view.owns(winner.player())) {
      ctx.patches.unit(winner);
    }
  });

  // A unit of ours promoted after a win (M2b, `unit:promoted`, which only rules that promote emit), damaged or not: it
  //  goes again as a veteran, with its square. In an AI's turn nothing else sends it until the next hand-over.
  on('unit:promoted', (unit: Unit) => {
    if (!ctx.view.owns(unit.player())) {
      return;
    }

    ctx.patches.tile(ctx.view.tile(unit.tile()));
    ctx.patches.unit(unit);
  });

  // What a plugin says changes what another player sees of a unit where it stands (#2060), a promotion taken, say: its
  //  square goes again to the other players who know it. One of ours goes as its own events send it.
  contributedForeignUnitEvents().forEach((event) =>
    on(event, (unit: unknown) => {
      if (
        !(unit instanceof Unit) ||
        ctx.view.owns(unit.player()) ||
        hidden(unit)
      ) {
        return;
      }

      const playerTile = ctx.view.tile(unit.tile());

      if (playerTile) {
        ctx.patches.tile(playerTile);
      }
    })
  );

  // What a plugin says changes what others see of a city (`ForeignCityField.changedBy`), something kept there gone to
  //  another, say: its stand-in is read again, and goes to the other players who know of it.
  contributedForeignCityChanges().forEach(([event, cities]) =>
    on(event, (...args: unknown[]) =>
      cities(...args).forEach((city) => {
        const unknownCity = city.destroyed()
          ? undefined
          : knownUnknownCity(city);

        if (unknownCity === undefined) {
          return;
        }

        // Every client's, so read again whether or not this one knows of it: it may come to.
        unknownCity.update(city);

        if (
          ctx.view.owns(city.player()) ||
          (ctx.view.tile(city.tile()) === null &&
            !wasSentTo(unknownCity, ctx.view))
        ) {
          return;
        }

        ctx.patches.rivalCity(unknownCity);
      })
    )
  );

  // What a plugin says changes what we're sent of some tiles, an advance of ours that shows what's on them, say: those we
  //  know go again.
  contributedTileChanges().forEach(([event, tiles, { ours = false }]) =>
    on(event, (...args: unknown[]) => {
      const changed = tiles(
        {
          knowsAs: (player) => player === ctx.view.primary(),
          owns: (player) => ctx.view.owns(player),
          seen: (x, y) => ctx.view.world().get(x, y) instanceof PlayerTile,
        },
        ...args
      );

      changed.forEach((tile) => ctx.patches.tile(tile));

      if (ours) {
        ctx.patches.onTiles(...changed);
      }
    })
  );

  // A unit upgraded in place (M2c, `unit:upgraded`): its square goes again, which a rival's unit's stand-in, as its
  //  type is read from the unit, is drawn on as its new type, where the player knows the square; and one of ours goes
  //  again in full.
  on('unit:upgraded', (unit: Unit) => {
    const playerTile = ctx.view.tile(unit.tile());

    if (playerTile && !hidden(unit)) {
      ctx.patches.tile(playerTile);
    }

    if (ctx.view.owns(unit.player())) {
      lookAgain(unit.tile());
      ctx.patches.unit(unit);
    }
  });

  ['unit:destroyed'].forEach((event) => {
    on(event, (unit: Unit) => {
      if (hidden(unit)) {
        return;
      }

      // A disbanded or destroyed unit leaves its square, whoever's it was (#138).
      ctx.patches.tile(unit.tile());

      // It goes once more, marked destroyed, and then drops out of the player's list of units, which no longer holds
      //  it or the home city it kept (#459). Its home city no longer supports it (#411).
      ctx.patches.unit(unit);
      ctx.patches.city(unit.city());

      if (ctx.view.owns(unit.player())) {
        lookAgain(unit.tile());
        ctx.patches.playerKey('units', unit.player());
      }
    });
  });

  ['unit:moved'].forEach((event) => {
    on(event, (unit: Unit, action: UnitAction) => {
      const fromTile = ctx.view.tile(action.from()),
        toTile = ctx.view.tile(action.to());

      const left = hidden(unit, action.from()) ? null : fromTile,
        reached = hidden(unit) ? null : toTile;

      if (!left && !reached) {
        return;
      }

      ctx.patches.tile(left);
      ctx.patches.tile(reached);

      if (ctx.view.owns(unit.player())) {
        lookAgain(action.from(), action.to());
      }

      // A Settlers joining a city makes it grow, so the city goes out in full, as `city:grow` sends it. In the tile
      //  patch alone the city is a ref, and would keep the size the UI already has (#243).
      if (action instanceof JoinCity) {
        const city = ctx.cities.getByTile(action.to());

        if (city !== null) {
          ctx.patches.city(city);
        }
      }

      // The unit, and the city that supports it, which may be unhappy about where it is now (#411).
      if (ctx.view.owns(unit.player()) && !ctx.automation.automatedTurn()) {
        ctx.patches.unit(unit);
        ctx.patches.city(unit.city());
        ctx.patches.onTiles(action.from(), action.to());
      }

      // Read before the flush, as `unit:moved` is the first thing the engine does with a move: what it changes of who's
      //  aboard what (landing, taking off, a Carrier picking up aircraft) comes after this, so the squares go again,
      //  built at the next flush, when it's done (#1966).
      const boarding =
        'hasCargo' in unit ||
        (ctx.transports ?? defaultGame.transports).hasUnit(unit);

      sendMoved(unit, () => ctx.patches.flush(), ctx.transports);

      if (boarding) {
        ctx.patches.tile(left);
        ctx.patches.tile(reached);
      }
    });
  });

  [
    'tile-improvement:built',
    'tile-improvement:pillaged',
    'tile-improvement:removed',
  ].forEach((event) => {
    on(event, (tile: Tile) => {
      ctx.patches.tile(tile);

      // Under rules where a tile yields its city something of its own (Civ2's `squareYields`, M2c, or a plugin's
      //  in a Civ1 game), each of our cities with the tile in its radius goes again too, with its figures. Not under
      //  Civ1's alone, whose payload and cost stay as they were.
      if (!sendsTileYields()) {
        return;
      }

      ctx.cities
        .entries()
        .filter(
          (city: City) =>
            ctx.view.owns(city.player()) &&
            city.tile().distanceFrom(tile) <= 3 &&
            city.tiles().entries().includes(tile)
        )
        .forEach((city: City) => ctx.patches.city(city));
    });
  });

  // The list of cities of a player of ours who has lost one, where the whole player, sent for it, isn't them but the
  //  first of a view of several (#1860).
  const cityListGoes = (player: Player): void => {
    if (player !== ctx.view.primary()) {
      ctx.patches.playerKey('cities', player);
    }
  };

  on(
    'city:captured',
    (city: City, capturingPlayer: Player, originalPlayer: Player) => {
      // A city lost or won can take the capital our other cities' corruption is measured from, or bring or take a
      //  wonder that works in all of them, so they all go in full (#515): nothing else in this flush sends them in full
      //  (for a city lost, the whole player below sends them as refs), and the next turn's hand-over, which does, is
      //  too late for a city screen open until then. A size 1 city that its capture destroys is already the
      //  capturer's when `city:destroyed` is raised, so its patches go from here. The notice comes from
      //  `city:lost`.
      [capturingPlayer, originalPlayer]
        .filter((player) => ctx.view.owns(player))
        .forEach((player) => ctx.patches.cities(player));

      // Our capture of it is told in `Client/notifications/city.ts`.
      if (ctx.view.owns(originalPlayer)) {
        // The city already belongs to the capturing player here, so resend ours: the city is gone from our list.
        ctx.patches.wholePlayer(
          filterToReferenceAllExcept(Player, PlayerAction, Civilization)
        );
        cityListGoes(originalPlayer);
      }
    }
  );

  // The map draws a city from its tile: its size, or an unhappy citizen in civil disorder (#193). Our own city is a
  //  ref in the tile patch, so it goes out in full along with it: a new or captured city the frontend has never had,
  //  or a size or disorder the map draws from it. Not a destroyed one.
  const cityChanged = (
    city: City,
    destroyed: boolean = false,
    listChanged: boolean = false
  ): void => {
    const playerTile = ctx.view.tile(city.tile());

    if (!playerTile) {
      return;
    }

    const unknownCity = knownUnknownCity(city);

    if (unknownCity) {
      ctx.patches.update(unknownCity.id(), () => {
        unknownCity.update(city);

        return unknownCity.toPlainObject(
          ctx.dataFilter(filterToReference(Tile, Unit, Player))
        );
      });
    }

    ctx.patches.tile(playerTile);

    if (!destroyed) {
      ctx.patches.city(city);
    }

    // A city founded, captured or destroyed is added to or gone from the player's list of cities (#411).
    if (listChanged && ctx.view.owns(city.player())) {
      ctx.patches.playerKey('cities', city.player());
    }
  };

  [
    'city:created',
    'city:captured',
    'city:grow',
    'city:shrink',
    // A rival's city in disorder shows on the map as your own does (#265). The engine raises
    //  `city:civil-disorder` before it records the disorder, which is why the city is only read when the patch is
    //  built.
    'city:civil-disorder',
    'city:order-restored',
  ].forEach((event) =>
    on(event, (city: City) =>
      cityChanged(
        city,
        false,
        ['city:created', 'city:captured'].includes(event)
      )
    )
  );

  // A size 1 city that its own Settlers are about to remove (#969). The engine says so before it announces the build
  //  and destroys the city, all in one engine call, so the build isn't told and the city's news says it once.
  on('city:abandoned', (city: City) => {
    ctx.cityNews.of(city).abandoned = true;
  });

  on('city:destroyed', (city: City) => {
    cityChanged(city, true, true);

    // Our other cities, as for one captured from us (#515): it may have been the capital, or held a wonder.
    if (ctx.view.owns(city.player())) {
      ctx.patches.cities(city.player());
    }
  });

  // A city we lost, taken or destroyed, told once as ours (#627): a size 1 city razed in its capture is one loss, by the
  //  capturer, and a city we take is no loss of ours (#501), the capture being told in `Client/notifications/city.ts`.
  on(
    'city:lost',
    (city: City, player: Player, by: Player | null, destroyed: boolean) => {
      if (ctx.view.owns(player)) {
        ctx.cityNews.of(city).lost = { from: player, by, destroyed };
      }
    }
  );

  // A city of ours gone over to the barbarians has declared independence, which its notice says (#1712), so its loss
  //  isn't told as a capture too. The engine says this after `city:lost`, in the same call, which the news waits for.
  on('city:incited', (city: City, inciter: Player, originalPlayer: Player) => {
    if (ctx.view.owns(originalPlayer) && isBarbarian(inciter)) {
      ctx.cityNews.of(city).told = true;
    }
  });

  // The gold a captured city's loser gave up, told after the capture once the engine call is over (#1612). Its cause
  //  says whether the city was incited to revolt, which a Civilization II plunder taken later (after a Palace escape)
  //  still knows.
  on(
    'city:plundered',
    (
      city: City,
      captor: Player,
      loser: Player,
      amount: number,
      cause?: unknown
    ) => {
      if (ctx.view.owns(captor) || ctx.view.owns(loser)) {
        ctx.cityNews.of(city).plundered = {
          captor,
          loser,
          amount,
          incited: cause instanceof InciteRevolt,
        };
      }
    }
  );

  // A capital moved or lost changes every one of the player's cities' corruption, so they all go again (#460): a Palace
  //  built, sold, sabotaged, or lost with its city, whoever's turn it is.
  on('palace:changed', (player: Player) => {
    if (ctx.view.owns(player)) {
      ctx.patches.cities(player);
    }
  });

  // Which city works a tile is part of the tile (`workedBy`), so it goes out whenever that changes (#138): a city
  //  founded, growing, shrinking or destroyed, a tile the player chose, workers reassigned, an enemy unit in the way.
  //  The city's yields change with it, so ours goes too (#411): a city founded next to it takes a square it worked.
  ['city:tile-worked', 'city:tile-released'].forEach((event) =>
    on(event, (city: City, tile: Tile) => {
      ctx.patches.tile(tile);

      if (!ctx.automation.automatedTurn()) {
        ctx.patches.city(city);
      }
    })
  );

  // A government's yields reach every city and many squares, so a change of government sends the cities and the
  //  squares whose yields it changed (#488): whatever changed it, a revolution, a new government chosen, or one that
  //  collapsed.
  on('player:government:changed', (player: Player) => {
    if (ctx.view.owns(player)) {
      ctx.patches.governmentChanged(player);
    }
  });

  // A nuclear detonation (#129). The engine announces it before anything changes, and patches are only built when
  //  they're sent, so every square in the 3×3 area and every city in it is queued here and read once the units are
  //  gone and the cities halved. The other players are told of it in `Client/notifications/unit.ts`.
  on('unit:nuclear-detonation', (_unit: Unit, tile: Tile) => {
    const area = [tile, ...tile.getNeighbours()],
      cities = area
        .map((areaTile) => ctx.cities.getByTile(areaTile))
        .filter((city): city is City => city !== null);

    area.forEach((areaTile) => ctx.patches.tile(areaTile));

    cities.forEach((city) => cityChanged(city));

    if (
      cities.some((city) => ctx.view.owns(city.player())) ||
      area.some((areaTile) =>
        ctx.units
          .getByTile(areaTile)
          .some((areaUnit) => ctx.view.owns(areaUnit.player()))
      )
    ) {
      ctx.patches.wholePlayer(
        filterToReferenceAllExcept(
          Player,
          PlayerAction,
          Unit,
          UnitAction,
          Yield,
          Civilization
        )
      );
    }
  });

  // A Nuclear Plant's meltdown (M2c): the city loses the plant, and the squares around it what the blast took, which
  //  each go as they're removed; the city goes again too.
  on('city:nuclear-meltdown', (city: City) => {
    [city.tile(), ...city.tile().getNeighbours()].forEach((tile) =>
      ctx.patches.tile(tile)
    );

    cityChanged(city);
  });

  // A warming changes the land with no unit acting (base-global-warming, M2e): each square we know goes again, and so
  //  do our cities, whose squares may yield less now.
  on('world:global-warming', (_warmings: number, changed: Tile[]) => {
    changed.forEach((tile: Tile) => ctx.patches.tile(tile));

    if (changed.length > 0) {
      ctx.patches.everyonesCities();
    }
  });

  // Cities and units handed over as they are, with no capture and no move: each city goes again, with the tiles around
  //  it where its units may stand, and a side that's ours goes in full. So do the tiles each city works, up to two
  //  away: they say which city works them, ours or a rival's stand-in, and as it goes on working them nothing else
  //  sends them (#645). Our units go in full too, as one away from a city of ours that goes is homed in another, which
  //  nothing else says.
  const handedOver = (players: Player[], cities: City[]): void => {
    cities.forEach((city: City) => {
      // Now, as the notice of it names the city by its stand-in before the patch is built.
      knownUnknownCity(city)?.update(city);
      cityChanged(city, false, true);
      city
        .tile()
        .getNeighbours()
        .forEach((tile: Tile) => ctx.patches.tile(tile));
    });

    const ours = players.filter((player) => ctx.view.owns(player));

    if (ours.length > 0) {
      cities.forEach((city: City) =>
        city
          .tilesWorked()
          .entries()
          .forEach((tile: Tile) => ctx.patches.tile(tile))
      );
      ours.forEach((player) => {
        ctx.patches.cities(player);
        cityListGoes(player);
      });
      ctx.patches.wholePlayer(
        filterToReference(PlayerWorld, PlayerTile, Tile, City)
      );
    }
  };

  // To the rebels of a civil war (base-civil-war, M2e), or on a deal (base-deal-term-city, #2133).
  on('player:civil-war', (loser: Player, rebels: Player, cities: City[]) =>
    handedOver([loser, rebels], cities)
  );
  on('city:transferred', (city: City, player: Player, previousPlayer: Player) =>
    handedOver([player, previousPlayer], [city])
  );

  // Both cities' trade changes (#411), so another player's delivery changes the city of ours it reaches. The player is
  //  told of it in `Client/notifications/unit.ts`.
  on(
    'unit:trade-route-established',
    (player: Player, home: City, city: City) => {
      // Any of ours may have had the food of the route this one replaced (Civ2), even a rival's.
      if (currentWorkerRules()?.tradeRoutesMoveFood === true) {
        ctx.patches.everyonesCities();
      }

      if (ctx.view.owns(player)) {
        ctx.patches.city(home);
      } else if (!ctx.view.owns(city.player())) {
        return;
      }

      ctx.patches.city(city);
    }
  );

  // What a unit just built carries, once the player has answered (Civ2's Caravans, #1087): the unit and the city that
  //  supplies it.
  on('unit:trade-goods-chosen', (unit: Unit, city: City) => {
    if (!ctx.view.owns(unit.player())) {
      return;
    }

    ctx.patches.unit(unit);
    ctx.patches.city(city);
  });

  // A unit given in a deal is at its new owner's capital without having moved there, so the tile it left is sent too:
  //  `unit:transferred` has sent the rest.
  on('deals:unit-left', (unit: Unit, from: Tile) => {
    ctx.patches.tile(from);
  });

  // A bribed or defecting unit stays where it is but changes colour, and moves between the two players' lists.
  on(
    'unit:transferred',
    (unit: Unit, player: Player, previousPlayer: Player) => {
      if (!hidden(unit) || ctx.view.owns(previousPlayer)) {
        ctx.patches.tile(unit.tile());
      }

      if (![player, previousPlayer].some((player) => ctx.view.owns(player))) {
        return;
      }

      lookAgain(unit.tile());
      ctx.patches.wholePlayer(
        filterToReference(PlayerWorld, PlayerTile, Tile, City)
      );

      // The whole player is the first of a view of several: another's list of units goes on its own, as their cities do
      //  (`cityListGoes`), and with it the unit they've gained, which the page has had only as a rival's.
      [player, previousPlayer]
        .filter((owner) => ctx.view.owns(owner) && owner !== ctx.view.primary())
        .forEach((owner) => {
          ctx.patches.playerKey('units', owner);

          if (owner === unit.player()) {
            ctx.patches.unit(unit);
          }
        });
    }
  );

  // A rival's cities, as the map draws them, where something other than their size or disorder can change how they're
  //  drawn: their style (Civ2's eras, M2c) after an advance, their walls (#688) after a building or a Wonder (Civ2's
  //  Great Wall is walls in every one of its owner's cities, #1069). Each the player has been sent goes again, with its
  //  square, where its stand-in's style or walls change. None under rules that say neither.
  const drawnBy = (): boolean =>
      workerRules().cityStyle !== undefined ||
      workerRules().walled !== undefined,
    drawnAs = (unknownCity: UnknownCity): string =>
      JSON.stringify([unknownCity.style(), unknownCity.walled()]);

  const redrawRivalCities = (cities: City[]): void => {
    if (!drawnBy()) {
      return;
    }

    cities.forEach((city: City) => {
      if (ctx.view.owns(city.player())) {
        return;
      }

      const unknownCity = knownUnknownCity(city),
        playerTile = ctx.view.tile(city.tile());

      if (!unknownCity || !playerTile) {
        return;
      }

      const before = drawnAs(unknownCity);

      unknownCity.update(city);

      if (drawnAs(unknownCity) === before) {
        return;
      }

      ctx.patches.update(unknownCity.id(), () =>
        unknownCity.toPlainObject(
          ctx.dataFilter(filterToReference(Tile, Unit, Player))
        )
      );
      ctx.patches.tile(playerTile);
    });
  };

  // The same, read when the patch is built rather than now: a city's capture raises `city:captured` before the rules
  //  that take its buildings and Wonders with it have run (each a `Captured` rule of its own). A stand-in that is drawn
  //  as it was goes nowhere; one that changed is drawn again by the page from its city (`GameState`'s `drawnCity`).
  const redrawRivalCitiesLater = (cities: City[]): void => {
    if (!drawnBy()) {
      return;
    }

    cities.forEach((city: City) => {
      const unknownCity = knownUnknownCity(city);

      if (
        ctx.view.owns(city.player()) ||
        !unknownCity ||
        !ctx.view.tile(city.tile())
      ) {
        return;
      }

      ctx.patches.update(unknownCity.id(), () => {
        const before = drawnAs(unknownCity);

        unknownCity.update(city);

        return drawnAs(unknownCity) === before
          ? undefined
          : unknownCity.toPlainObject(
              ctx.dataFilter(filterToReference(Tile, Unit, Player))
            );
      });
    });
  };

  // A Wonder can be walls in all its owner's cities (Civ2's Great Wall, #1069), so a city changing hands or lost
  //  changes both players' others: a capture, a city lost, a civil war, a deal. Ours go in full on those already (#515).
  const citiesOf = (...players: (Player | null)[]): City[] =>
    players
      .filter(
        (player, index): player is Player =>
          player !== null && players.indexOf(player) === index
      )
      .flatMap((player: Player) => ctx.cities.getByPlayer(player));

  on('city:captured', (city: City, capturingPlayer: Player, player: Player) =>
    redrawRivalCitiesLater(citiesOf(capturingPlayer, player))
  );
  on('city:destroyed', (city: City) =>
    redrawRivalCitiesLater(citiesOf(city.player()))
  );
  on('player:civil-war', (loser: Player, rebels: Player) =>
    redrawRivalCitiesLater(citiesOf(loser, rebels))
  );
  on('city:transferred', (city: City, player: Player, previousPlayer: Player) =>
    redrawRivalCitiesLater(citiesOf(player, previousPlayer))
  );
  // A building lost, sabotaged by a Diplomat or Spy (City Walls among the targets), sold for want of gold to keep it, or
  //  lost to a disaster, which can also take the food and shields (#150): that city alone, a rival's or ours, which a
  //  rival's Diplomat can sabotage in its own turn.
  ['city:sabotaged', 'city:unsupported-improvement', 'city:disaster'].forEach(
    (event) =>
      on(event, (city: City) => {
        if (ctx.view.owns(city.player())) {
          ctx.patches.city(city);

          return;
        }

        redrawRivalCitiesLater([city]);
      })
  );

  // Our build is told of in `Client/notifications/city.ts`, as a rival's wonder is. A rival's building can be its
  //  walls (#688). Our city goes in the hand-over's patch, which sends our cities in full.
  on('city:building-complete', (cityBuild) => {
    if (!ctx.view.owns(cityBuild.city().player())) {
      redrawRivalCities([cityBuild.city()]);

      return;
    }

    ctx.patches.update(cityBuild.id(), () =>
      cityBuild.toPlainObject(
        ctx.dataFilter(filterToReference(Tile, Unit, Player))
      )
    );
  });

  // A build dropped (#978), however it was: an advance gained in the middle of our turn (a goody hut, a Diplomat's
  //  theft, a city captured) or a rival's Wonder can leave the city screen and lists showing it until the hand-over,
  //  with nothing else sending it. So the build goes again (only ours, as a choice of ours does). A city on Auto has
  //  chosen again by the time the patch is built, which sends that. Not during our automated turn, whose end sends the
  //  whole player.
  on('city:building-cancelled', (cityBuild: CityBuild) => {
    if (!ctx.automation.automatedTurn()) {
      ctx.patches.cityBuild(cityBuild);
    }
  });

  // A Wonder can be walls in all its owner's cities, from when it's built until it's obsolete (Civ2's Great Wall,
  //  #1069). Ours go in full, now rather than at the hand-over: anyone's advance can make a Wonder obsolete mid-turn
  //  (a hut, a theft, a parley).
  ['wonder:built', 'wonder:obsolete'].forEach((event) =>
    on(event, (_wonder: unknown, city: City) => {
      if (workerRules().walled !== undefined && ctx.view.owns(city.player())) {
        ctx.patches.cities(city.player());
      }

      redrawRivalCities(ctx.cities.getByPlayer(city.player()));
    })
  );

  // Each player's age as this client last worked it out (D9), and how far through it they are, under rules that say:
  //  an advance can start a new one, or take them further through it, which sends the player's cities again with their
  //  squares, as the map draws them in it. Worked out as the client starts, where the rules are in (as they are in a
  //  game), for the players registered and the view's own, as every payload reads it afresh and only an advance changes
  //  it (the view's own, as a new game makes each client before registering its player). A player not worked out then
  //  counts as changed on their first advance, as what came before it can't be worked out once it's known: in a new
  //  game, a computer player seated after the client's, made only once the client is.
  const eras: WeakMap<Player, string> = new WeakMap(),
    // A player's age, with how far through it they are where the rules say, as one value to compare.
    ageOf = (
      player: Player,
      { era, eraShares }: Pick<WorkerRules, 'era' | 'eraShares'>
    ): string | null =>
      era === undefined
        ? null
        : `${era(player)} ${JSON.stringify(eraShares?.(player) ?? null)}`,
    startingRules = currentWorkerRules();

  if (startingRules?.era !== undefined) {
    [...ctx.players.entries(), ...ctx.view.owners()].forEach((player: Player) =>
      eras.set(player, ageOf(player, startingRules)!)
    );
  }

  const eraChanged = (player: Player): boolean => {
    const era = ageOf(player, workerRules());

    if (era === null) {
      return false;
    }

    const changed = eras.get(player) !== era;

    eras.set(player, era);

    return changed;
  };

  // The squares of `player`'s cities the view knows. A rival's stand-in reads its owner's age as it's sent, so each
  //  goes with the age it's in now; only those the player has been sent, as one never sent has nothing to draw again.
  //  A square that goes for its style as well goes once: the queue sends each once a flush.
  const citySquaresAgain = (player: Player): void =>
    ctx.cities.getByPlayer(player).forEach((city: City) => {
      const playerTile = ctx.view.tile(city.tile());

      if (!playerTile || (!ctx.view.owns(player) && !knownUnknownCity(city))) {
        return;
      }

      ctx.patches.tile(playerTile);
    });

  // The squares with something of `player`'s own built on them that is drawn in its age (Civ3's colonies), as the view
  //  knows them.
  const ownWorksAgain = (player: Player): void =>
    (ctx.tileImprovements ?? defaultGame.tileImprovements)
      .filter(
        (work) =>
          'player' in work && (work as { player(): Player }).player() === player
      )
      .forEach((work) => {
        const playerTile = ctx.view.tile(work.tile());

        if (playerTile) {
          ctx.patches.tile(playerTile);
        }
      });

  // The squares that a rival is on, or in the history of, without a city of its own there: where its units are, and the
  //  cities taken from it. What's held of a rival comes with whatever square it was last seen on, so its age would stay
  //  as it was for a view that knows none of its cities.
  const otherTracesAgain = (player: Player): void => {
    const squares = new Set([
      // But not one that's hidden from us, which would say where it is.
      ...ctx.units
        .getByPlayer(player)
        .filter((unit: Unit) => !hidden(unit))
        .map((unit: Unit) => unit.tile()),
      ...ctx.cities
        .entries()
        .filter(
          (city: City) =>
            city.originalPlayer() === player && city.player() !== player
        )
        .flatMap((city: City) => [
          city.tile(),
          ...city.tilesWorked().entries(),
        ]),
    ]);

    squares.forEach((tile) => {
      const playerTile = ctx.view.tile(tile);

      if (playerTile) {
        ctx.patches.tile(playerTile);
      }
    });
  };

  // A player's age, and how far through it they are where the rules say, as updates of those keys alone.
  const sendAge = (player: Player): void => {
    ctx.patches.playerKey('era', player);

    if (workerRules().eraShares !== undefined) {
      ctx.patches.playerKey('eraShares', player);
    }
  };

  // The advance is told of in `Client/notifications/player.ts`.
  on('player:research-complete', (playerResearch) => {
    const player = playerResearch.player(),
      newEra = eraChanged(player);

    if (!ctx.view.owns(player)) {
      redrawRivalCities(ctx.cities.getByPlayer(player));

      if (newEra) {
        // A view that owns nobody (the whole map's) still sends its main player as the payload's own.
        if (player === ctx.view.primary()) {
          sendAge(player);
        }

        citySquaresAgain(player);
        ownWorksAgain(player);
        otherTracesAgain(player);
      }

      return;
    }

    ctx.patches.update(playerResearch.id(), () =>
      playerResearch.toPlainObject(ctx.dataFilter(filterToReference(Player)))
    );

    if (workerRules().cityDataByAdvance === true) {
      ctx.patches.cities(player);
    }

    // Our own age goes as an update of that key alone, any other owner's in an observer's view too, with our cities'
    //  squares in the same patch, which the page takes in whole before it draws again.
    if (newEra) {
      sendAge(player);
      citySquaresAgain(player);
      ownWorksAgain(player);
    }
  });

  // The cities whose improvements are gone (#184). The player is told in `Client/notifications/city.ts`.
  on(
    'city-improvement:obsolete',
    (
      player: Player,
      _advance: Advance,
      _ImprovementType: typeof CityImprovement,
      cityImprovements: CityImprovement[]
    ) => {
      if (!ctx.view.owns(player)) {
        return;
      }

      cityImprovements.forEach((cityImprovement) =>
        ctx.patches.city(cityImprovement.city())
      );
    }
  );

  // The hut is gone from the square, whoever found it (#138). The finder is told in `Client/notifications/unit.ts`.
  on('goody-hut:action-performed', (goodyHut: GoodyHut) =>
    ctx.patches.tile(goodyHut.tile())
  );

  // A hut a global warming took (civ1-world, #365): its square may be one the warming left as it was.
  on('goody-hut:removed', (goodyHut: GoodyHut) =>
    ctx.patches.tile(goodyHut.tile())
  );

  return () =>
    listeners.forEach(([event, listener]) => engine.off(event, listener));
};

export default registerPatchEvents;
