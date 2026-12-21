// An Earth game is played on the Earth map for the size asked for: Normal (80 × 50) is Civilization's own map, and
// Large (104 × 65) and Huge (128 × 80) have larger maps of their own. Every civilization starts on its start tile
// for that size, Civilization's own 14 and any a plugin adds (the Civilizations add-on, #466, #2298), which all register
// their start tiles. `tools/earth.js` runs this once per size, with 14 civilizations.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import { config } from './lib/seed';
import './lib/spawnedClients';

import type Civilization from '@civ-clone/core-civilization/Civilization';
import Player from '@civ-clone/core-player/Player';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import World from '@civ-clone/core-world/World';
import {
  locateOnEarth,
  nearestOnEarth,
} from '@civ-clone/core-world-generator/lib/earthLocation';
import { earthMaps } from '@civ-clone/civ1-earth-generator/EarthMaps';
import locateOnEarthMap from '@civ-clone/civ1-earth-generator/lib/earthLocation';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as earthStartTileRegistryInstance } from '@civ-clone/civ1-earth-generator/EarthStartTileRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';

const size = `${config.width} × ${config.height}`,
  failures: string[] = [];

let world: World | null = null,
  checks = 0;

const fail = (reason: string, error?: unknown): never => {
  process.stderr.write(
    `FAIL earth (${size}): ${reason}\n${
      error instanceof Error ? error.stack : String(error ?? '')
    }\n`
  );
  process.exit(1);

  throw new Error(reason);
};

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

engine.on('world:built', (built: World): void => {
  world = built;
});

engine.on('game:start', (): void => {
  const map = earthMaps.find(
    ({ width, height }) => width === config.width && height === config.height
  );

  if (!map || !world) {
    fail(map ? 'no world was built' : 'there is no Earth map for this size');

    return;
  }

  expect(
    'the world is the size asked for',
    [world.width(), world.height()],
    [map.width, map.height]
  );

  expect(
    "the world's terrain is the map's",
    world
      .entries()
      .map((tile) => tile.terrain().constructor.name[0])
      .join(''),
    map.terrain.replace(/\n/g, '')
  );

  // What a save keeps of it (#175): the option that chose the map isn't saved.
  expect(
    'the world records that the Earth made it',
    world.generatorId(),
    'earth'
  );

  // A plugin can find a real place on it (core-world-generator's EarthLocation, answered by civ1-earth-generator).
  const fuji = locateOnEarth(world, 35.36, 138.73),
    uluru = nearestOnEarth(world, -25.34, 131.04, {
      matches: (tile) => tile.isLand(),
    });

  expect(
    'Mount Fuji is where the Earth map has it',
    fuji ? { x: fuji.x(), y: fuji.y() } : null,
    locateOnEarthMap(
      'square',
      'earth',
      world.width(),
      world.height(),
      35.36,
      138.73
    )
  );
  expect('Mount Fuji is on land', fuji?.isLand() ?? false, true);
  expect('there is land by Uluru', uluru !== null, true);

  const players = playerRegistryInstance.entries();

  expect('14 civilizations are playing', players.length, 14);

  players.forEach((player: Player) => {
    const CivilizationType = player.civilization().sourceClass(),
      startTile = earthStartTileRegistryInstance
        .getByCivilization(CivilizationType as typeof Civilization)
        .startTileForMap(world!),
      [unit] = unitRegistryInstance.getByPlayer(player),
      tile = unit?.tile();

    expect(
      `the ${CivilizationType.name} start on their start tile`,
      tile ? { x: tile.x(), y: tile.y() } : null,
      { x: startTile.x(), y: startTile.y() }
    );
  });

  // An option set to `false` or `0` is that, not the default (#175).
  engine.setOption('earth', false);
  engine.setOption('landSize', 0);

  expect(
    'a stored false or 0 option is kept',
    [engine.option('earth', true), engine.option('landSize', 0.2)],
    [false, 0]
  );

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL earth (${size}: ${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS earth (${size}: ${checks} checks)\n`);
  process.exit(0);
});

engine.on('engine:start', (): void => {
  new Array(config.players).fill(0).forEach((): void => {
    const player = new Player();

    playerRegistryInstance.register(player);
    clientRegistryInstance.register(new SimpleAIClient(player));
  });
});

engine.setOption('earth', true);
engine.setOption('players', config.players);
engine.setOption('height', config.height);
engine.setOption('width', config.width);

process.on('uncaughtException', (error) => fail('uncaught exception', error));
process.on('unhandledRejection', (error) => fail('unhandled rejection', error));

engine.start();

import('../../src/js/plugins')
  .then(() => engine.emit('plugins:load:end'))
  .catch((error) => fail('failed to load plugins', error));
