// The civ2-enhanced set (M2d, #1007): loaded, it registers civ2-enhanced's rule sets beneath its own, the three fixes,
//  the fixed research costs (#1072), the ages (#1076) and the research cost by age (#1077) (#1597), units that
//  don't repeat (#1828) and the twelve sets civ1-enhanced has too on to start with; new cities that build nothing
//  (#1828), M2e’s barbarian and score corrections, the computer players’ launch wait (M2e part 2) and their upkeep
//  (#1670) off; and the game setup can switch each off and on again (`ruleSets` request), each named and described in
//  our own words (`translations/civ2-enhanced`).

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import {
  ruleSetDescription,
  ruleSetName,
} from '@civ-clone/ui-menus/lib/ruleSetControls';
import { ruleSetsData } from '@civ-clone/ui-worker-client/lib/ruleSets';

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

process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL civ2EnhancedSets: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

// On to start with, sorted as `on` sorts: the three fixes, since #1597 the fixed research costs (#1072), the ages
//  (#1076) and the research cost by age (#1077), a city asking after each unit (#1828), the war offered only on
//  civilizations met (#1085), and the twelve sets civ1-enhanced has too.
const ENHANCED = [
    'civ2-enhanced:ages',
    'civ2-enhanced:attitude-drift',
    'civ2-enhanced:barbarian-leader-ransom',
    'civ2-enhanced:border-intruders',
    'civ2-enhanced:captured-city-build',
    'civ2-enhanced:civil-war-by-captor',
    'civ2-enhanced:coastal-wonders',
    'civ2-enhanced:contact-by-any-unit',
    'civ2-enhanced:crowding-keeps-city-spacing',
    'civ2-enhanced:even-advance-stealing',
    'civ2-enhanced:fixed-research-costs',
    'civ2-enhanced:obsolete-builds',
    'civ2-enhanced:pollution-in-every-city',
    'civ2-enhanced:research-cost-by-age',
    'civ2-enhanced:settlers-wait-for-size-two',
    'civ2-enhanced:talks-before-an-empty-city',
    'civ2-enhanced:treaty-breaking',
    'civ2-enhanced:units-dont-repeat',
    'civ2-enhanced:uprisings-in-every-city',
    'civ2-enhanced:war-menu-met',
  ],
  // Off to start with: the barbarian and score corrections (M2e), the computer players’ launch wait (M2e part 2), a new
  //  city building nothing (#1828), and the computer players’ upkeep (#1670).
  STARTS_OFF = [
    'civ2-enhanced:barbarian-uprisings',
    'civ2-enhanced:barbarian-cities',
    'civ2-enhanced:pollution-score',
    'civ2-enhanced:computer-launch-wait',
    'civ2-enhanced:new-cities-build-nothing',
    'civ2-enhanced:computer-players-pay-upkeep',
  ],
  ALL = [...ENHANCED, ...STARTS_OFF];

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('../../translations/civ2-enhanced/en');

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ2-enhanced')!
    .load();

  const nodes = (list: any[]): any[] =>
      list.flatMap((node) => [node, ...nodes(node.members ?? [])]),
    on = (answer: any): string[] =>
      nodes(answer.sets)
        .filter(({ id, state }) => ALL.includes(id) && state === 'on')
        .map(({ id }) => id)
        .sort(),
    first = ruleSetsData(null);

  expect(
    'civ2-enhanced’s rule sets are offered, the three fixes, the research sets and units that don’t repeat on to start with and the rest off',
    [
      ALL.every((id) =>
        first.sets.some((set: any) => JSON.stringify(set).includes(id))
      ),
      on(first),
    ],
    [true, ENHANCED]
  );

  let choices = first.choices;

  for (const id of ENHANCED) {
    const off = ruleSetsData({ choices, change: { id, value: false } });

    expect(`${id} can be switched off`, on(off).includes(id), false);

    choices = ruleSetsData({
      choices: off.choices,
      change: { id, value: true },
    }).choices;

    expect(`and on again`, on(ruleSetsData({ choices })).includes(id), true);
  }

  for (const id of STARTS_OFF) {
    const ticked = ruleSetsData({ choices, change: { id, value: true } });

    expect(`${id} can be switched on`, on(ticked).includes(id), true);

    choices = ruleSetsData({
      choices: ticked.choices,
      change: { id, value: false },
    }).choices;

    expect(`and off again`, on(ruleSetsData({ choices })).includes(id), false);
  }

  expect(
    'each is named and described in our own words',
    ['civ2-enhanced', ...ALL].map((id) => [
      ruleSetName(id) !== id,
      ruleSetDescription(id) !== '',
    ]),
    ['civ2-enhanced', ...ALL].map(() => [true, true])
  );

  finished = true;
};

run().then(
  () => {
    if (failures.length > 0) {
      process.stderr.write(
        `FAIL civ2EnhancedSets (${
          failures.length
        } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS civ2EnhancedSets (${checks} checks)\n`);
    process.exit(0);
  },
  (error) => {
    process.stderr.write(`FAIL civ2EnhancedSets: ${error?.stack ?? error}\n`);
    process.exit(1);
  }
);
