// The Wonder that shortens Anarchy, as the revolution question has it (#2439): not one that's obsolete, which does nothing
//  for anyone, and sent again in the turn it changes. Capturing its city, losing it, or an advance anyone learns sends
//  no government of its own, so what the question says would wait for the next turn's hand-over.
//
//   node tools/run-suite.js engine shorterAnarchy

import ActionsState from '@civ-clone/ui-worker-client/Client/ActionsState';
import City from '@civ-clone/core-city/City';
import { Communism } from '@civ-clone/civ1-science/Advances';
import Player from '@civ-clone/core-player/Player';
import PlayerGovernment from '@civ-clone/core-government/PlayerGovernment';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import { Pyramids } from '@civ-clone/civ1-wonder/Wonders';
import { obsoletedBy } from '@civ-clone/civ1-wonder/Requirements';
import { getRules as pyramidsRules } from '@civ-clone/civ1-wonder/Rules/Player/anarchy-duration';
import { instance as playerGovernmentRegistryInstance } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as requirementRegistryInstance } from '@civ-clone/core-requirement/RequirementRegistry';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as wonderRegistryInstance } from '@civ-clone/core-wonder/WonderRegistry';
import { shorterAnarchyFor } from '@civ-clone/ui-worker-client/AdditionalData/shorterAnarchy';
import { stubView } from './lib/view';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

ruleRegistryInstance.register(...pyramidsRules());
requirementRegistryInstance.add(null, ...obsoletedBy);

const [us, them] = [0, 1].map(() => {
    const player = new Player(ruleRegistryInstance);

    playerGovernmentRegistryInstance.register(new PlayerGovernment(player));
    playerResearchRegistryInstance.register(new PlayerResearch(player));

    return player;
  }),
  government = playerGovernmentRegistryInstance.getByPlayer(us!),
  // Whose the Pyramids' city is, and whether it stands: all that's read of it.
  city = { owner: them!, destroyed: false },
  sent: any[] = [],
  patches = new PlayerPatches(
    { send: (_: string, data: any[]) => sent.push(...data) } as any,
    (() => (object: any) => object) as any,
    new ActionsState(),
    () => stubView(() => us!)
  ),
  // What the next flush sends of our government: the key, and what it's now.
  flushed = (): unknown[] => {
    patches.flush();

    return sent
      .splice(0)
      .flatMap((patch) =>
        Object.entries(patch as Record<string, any>).map(
          ([id, { index, value }]) => [
            id === government.id(),
            index,
            value.hierarchy,
          ]
        )
      );
  },
  pyramids = (active: boolean) => ({ wonder: 'Pyramids', turns: 0, active }),
  update = (value: unknown) => [[true, 'shorterAnarchy', value]];

wonderRegistryInstance.register(
  Object.assign(Object.create(Pyramids.prototype), {
    city: () =>
      ({
        destroyed: () => city.destroyed,
        player: () => city.owner,
      } as unknown as City),
  })
);

expect('nothing goes before the first data, which has it', flushed(), []);
patches.citiesSent();
expect('nor after it, as it was then', flushed(), []);

city.owner = us!;
expect(
  'the city with the Pyramids captured: it goes at once',
  flushed(),
  update(pyramids(true))
);
expect('and once', flushed(), []);

city.owner = them!;
expect('lost: it goes again', flushed(), update(pyramids(false)));

city.owner = us!;
flushed();
city.destroyed = true;
expect('its city destroyed: likewise', flushed(), update(pyramids(false)));

city.destroyed = false;
flushed();
playerResearchRegistryInstance.getByPlayer(them!).addAdvance(Communism);
expect(
  'a rival learns Communism: obsolete, though it is ours, so no Wonder is named',
  [flushed(), shorterAnarchyFor(us!), shorterAnarchyFor(them!)],
  [update(null), null, null]
);

if (failures.length > 0) {
  process.stderr.write(
    `FAIL shorterAnarchy (${failures.length} of ${checks})\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

console.log(`PASS shorterAnarchy (${checks} checks)`);
process.exit(0);
