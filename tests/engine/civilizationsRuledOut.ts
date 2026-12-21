// The civilizations the setup greys out for each seat (#2298): with Civilization (Enhanced) loaded as a new game loads
//  it, its default add-on, More civilizations, included, the worker's answer to `civilizationsRuledOut` keeps Civilization
//  II's four apart from the neighbours they start too near on the Earth, and leaves a random map alone:
//
// - beside the Romans on the Normal Earth, the Carthaginians are ruled out, and the Romans beside the Carthaginians;
// - the Zulus and the Greeks, both Civilization's own, aren't ruled out beside the Romans, however near;
// - on a random map, and with no seat chosen, nothing is;
// - a seat's own choice is among its ruled-out civilizations where it can't play beside the others;
// - on the Normal hexagonal Earth the Celts are ruled out beside the French, and on the Huge one the Carthaginians can
//   play beside the Romans.

import './lib/seed';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import civilizationsRuledOut from '@civ-clone/ui-worker-client/lib/civilizationsRuledOut';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';

const failures: string[] = [];
let checks = 0;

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

const run = async (): Promise<void> => {
  const plugins = pluginsFrom(pluginSets);

  await plugins.compose!('civ1-enhanced').load();

  const ask = (
      seats: (string | null)[],
      map = { topologyId: 'square', earth: true, width: 80, height: 50 }
    ) =>
      civilizationsRuledOut(
        { map, seats },
        defaultGame.civilizations,
        defaultGame.rules
      ),
    names = defaultGame.civilizations
      .entries()
      .map((CivilizationType) => CivilizationType.name);

  expect(
    'the four from Civilization II are in the game',
    ['Carthaginian', 'Celtic', 'Persian', 'Spanish'].every((name) =>
      names.includes(name)
    ),
    true
  );

  const [, besideRome] = ask(['Roman', null]);

  expect(
    'beside the Romans on the Normal Earth, the Carthaginians are ruled out',
    besideRome!.includes('Carthaginian'),
    true
  );
  expect(
    "beside the Romans, Civilization's own Zulus and Greeks aren't",
    ['Zulu', 'Greek'].filter((name) => besideRome!.includes(name)),
    []
  );
  expect(
    'beside the Carthaginians, the Romans are ruled out',
    ask([null, 'Carthaginian'])[0]!.includes('Roman'),
    true
  );
  expect(
    "a seat's own choice is ruled out where it can't play beside the others",
    ask(['Roman', 'Carthaginian']).map((ruledOut, index) =>
      ruledOut.includes(['Roman', 'Carthaginian'][index]!)
    ),
    [true, true]
  );
  expect(
    'on a random map, nothing is ruled out',
    ask(['Roman', null], {
      topologyId: 'square',
      earth: false,
      width: 80,
      height: 50,
    }),
    [[], []]
  );
  expect('with no seat chosen, nothing is', ask([null, null]), [[], []]);
  expect(
    'on the Normal hexagonal Earth the Celts are ruled out beside the French',
    ask(['French', null], {
      topologyId: 'hex-odd-r',
      earth: true,
      width: 80,
      height: 52,
    })[1]!.includes('Celtic'),
    true
  );
  expect(
    'on the Huge hexagonal Earth the Carthaginians can play beside the Romans',
    ask(['Roman', null], {
      topologyId: 'hex-odd-r',
      earth: true,
      width: 128,
      height: 80,
    })[1]!.includes('Carthaginian'),
    false
  );

  if (failures.length) {
    process.stderr.write(
      `FAIL civilizationsRuledOut (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civilizationsRuledOut (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(
    `FAIL civilizationsRuledOut: ${error?.stack ?? error}\n`
  );
  process.exit(1);
});
