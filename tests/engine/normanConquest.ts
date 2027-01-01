// Is a player told what each of their soldiers has from where it stands in a chapter of the 1066 campaign, as that
//  changes? The real installed chapter, Fulford, through the worker's own requests, as the page starts it. An earl
//  walks away from his men, and is then lost: those he leaves, and those he comes to, have to be sent again with no
//  move of their own. Of the other side's, the player is told who leads, and not what their soldiers have from it.
//
// Imports `src/js/pluginSets.ts`, never `src/js/plugins.ts`, which would run every plugin in the default set.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import Game from '@civ-clone/ui-worker-client/Game';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { scenarioOptions } from '@civ-clone/ui-protocol/lib/scenario';
import { EarlTostig, EarlEdwin } from '@civ-clone/norman-conquest/Units';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';

const SET = 'norman-conquest-fulford',
  failures: string[] = [],
  receivers = new Map<string, (data: any, meta?: any) => void>(),
  replies: { data: any; id: number }[] = [],
  refused: { message: string; id: number }[] = [],
  // Each unit as the page last had it, by its id.
  units = new Map<string, any>();
let checks = 0,
  finished = false,
  gone = false,
  turns = 0,
  asked = 0;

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
    process.stderr.write('FAIL normanConquest: stopped before the checks\n');
    process.exitCode = 1;
  }
});

// Every unit in what the page is sent, whole or as a patch: a unit sent again has all its own data.
const keep = (data: unknown): void => {
  const looked = new Set<unknown>(),
    look = (value: any): void => {
      if (value === null || typeof value !== 'object' || looked.has(value)) {
        return;
      }

      looked.add(value);

      if (
        typeof value.id === 'string' &&
        Array.isArray(value.__) &&
        value.__.includes('Unit')
      ) {
        units.set(value.id, { ...value });
      }

      Object.values(value).forEach(look);
    };

  look(data);
};

const transport: any = {
    receive: (channel: string, handler: (data: any, meta?: any) => void) => {
      receivers.set(channel, handler);

      return () => {};
    },
    receiveOnce: () => () => {},
    reply: (_: string, data: any, id: number) =>
      void replies.push({ data, id }),
    request: () => new Promise(() => {}),
    send: (channel: string, data: any) => {
      if (channel === 'requestFailed') {
        refused.push(data);
      }

      if (channel === 'gameData') {
        gone = true;
      }

      if (channel === 'gameData' || channel === 'gameDataPatch') {
        keep(data);
      }
    },
  },
  until = async (what: string, done: () => boolean): Promise<void> => {
    for (let i = 0; i < 3000; i++) {
      if (done()) {
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error(`${what} never came`);
  },
  ask = async (channel: string, data: unknown): Promise<any> => {
    const id = 1000 + asked++;

    receivers.get(channel)!(data, { id });
    await until(
      `an answer to ${channel}`,
      () =>
        replies.some((reply) => reply.id === id) ||
        refused.some((failure) => failure.id === id)
    );

    const failure = refused.find((candidate) => candidate.id === id);

    if (failure) {
      throw new Error(failure.message);
    }

    return replies.find((reply) => reply.id === id)!.data;
  },
  // What the page has of a unit from where it stands.
  has = (unit: Unit): unknown => {
    const { leads, led, sheltered } = units.get(unit.id()) ?? {};

    return { leads, led, sheltered };
  },
  kindOf = (item: object): string => typeNameOf(item.constructor as any),
  of = (type: string): Unit[] =>
    unitRegistryInstance
      .entries()
      .filter((unit: Unit) => kindOf(unit) === type),
  beside = (tile: Tile, unit: Unit): boolean =>
    tile.getNeighbours().includes(unit.tile()),
  stepOf = (unit: Unit) =>
    unit
      .tile()
      .getNeighbours()
      .flatMap((tile: Tile) => unit.actions(tile))
      .find((action) => kindOf(action) === 'Move');

(async (): Promise<void> => {
  engine.on('turn:start', () => void turns++);
  new Game(transport, pluginsFrom(pluginSets));

  const set = (await ask('pluginSets', [])).sets.find(
    ({ id }: { id: string }) => id === SET
  );

  await ask('choosePluginSet', SET);
  await ask(
    'setOptions',
    scenarioOptions(
      set.scenario,
      'HaroldsEngland',
      (await ask('difficulties', null))[0]?.name ?? ''
    )
  );
  receivers.get('start')!(null);
  await until('the first turn', () => turns > 0 && gone);
  await until('the English', () => of('EarlEdwin').length > 0);
  await until('the page’s copy', () => units.has(of('EarlEdwin')[0]!.id()));

  const [edwin] = of('EarlEdwin') as [Unit],
    from = edwin.tile(),
    ours = [...of('Huscarl'), ...of('Fyrdman')],
    line = ours.filter((unit) => beside(from, unit)),
    // Away from the line, to where none of those he leaves is beside him.
    to = from
      .getNeighbours()
      .find(
        (tile: Tile) =>
          tile.isLand() &&
          line.some((unit) => !beside(tile, unit)) &&
          edwin.actions(tile).some((action) => kindOf(action) === 'Move')
      )!,
    left = line.filter((unit) => !beside(to, unit) && unit.tile() !== to),
    told = (units: Unit[]): unknown[] =>
      units.map((unit) => (has(unit) as { led: unknown }).led);

  expect(
    'an earl leads, and somebody is beside him',
    [(has(edwin) as any).leads, line.length > 0, left.length > 0],
    [true, true, true]
  );
  expect(
    'each soldier beside him is a quarter stronger for it, from the start',
    told(line),
    line.map(() => 0.25)
  );
  expect(
    'a soldier in the line is sheltered by it',
    (has(line[0]!) as any).sheltered?.[0]?.name,
    'ShieldWall'
  );

  edwin.action(edwin.actions(to).find((action) => kindOf(action) === 'Move')!);
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(
    'he walks away: those he leaves aren’t, though they haven’t moved',
    [edwin.tile() === to, told(left)],
    [true, left.map(() => 0)]
  );

  const now = ours.filter((unit) => beside(to, unit) || unit.tile() === to);

  expect(
    'and those he is beside now are',
    [now.length > 0, told(now)],
    [true, now.map(() => 0.25)]
  );

  edwin.destroy();
  // Sent with whatever is next: another's move.
  const mover = of('EarlMorcar')[0]!,
    step = stepOf(mover)!;

  mover.action(step);
  await new Promise((resolve) => setTimeout(resolve, 50));

  const nobody = now.filter((unit) => !beside(mover.tile(), unit));

  expect(
    'he is lost: nobody is stronger for him',
    [nobody.length > 0, told(nobody)],
    [true, nobody.map(() => 0)]
  );

  // Somebody comes onto the field for each side, as a chapter's later arrivals do.
  const [norse] = of('NorseWarrior') as [Unit],
    [stands] = nobody as [Unit];

  new EarlEdwin(null, stands.player(), stands.tile(), ruleRegistryInstance);
  new EarlTostig(null, norse.player(), norse.tile(), ruleRegistryInstance);
  // Sent with whatever is next: another soldier's move.
  const walker = ours.find(
    (unit) =>
      unit !== stands &&
      stepOf(unit) !== undefined &&
      !beside(stands.tile(), unit)
  )!;

  walker.action(stepOf(walker)!);
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect('an earl arrives: a soldier standing there has it', told([stands]), [
    0.25,
  ]);

  // Another player's unit comes as a stand-in, with an id of its own.
  const standIn = (type: string): unknown[] => {
    const { leads, ...rest } =
      [...units.values()].find(({ _ }) => _ === type) ?? {};

    return [leads, 'led' in rest, 'sheltered' in rest];
  };

  expect(
    'of the Norse, who leads is told and nothing else',
    [standIn('EarlTostig'), standIn('NorseWarrior')],
    [
      [true, false, false],
      [false, false, false],
    ]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL normanConquest: ${
        failures.length
      } of ${checks} checks\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS normanConquest (${checks} checks)\n`);
  process.exit(0);
})().catch((error: any): void => {
  process.stderr.write(`FAIL normanConquest: ${error?.stack ?? error}\n`);
  process.exit(1);
});
