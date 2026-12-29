// What a step of the talks with another leader says, and the player's answers to it (#427, #453):
// `lib/interactionLabels.ts`, as the `chooseFromList` receiver uses it, with i18next loaded from the real
// translations as `translations.ts` does.
//
// Every key in the `diplomacy` namespace the helpers can reach is reached from an interaction shaped as the page
// receives it, with the context they build from `kind` and whether it's one of the player's own choices, and renders
// with nothing left unfilled. Then the fallbacks: an answer of the player's own with no `_own` wording uses the plain
// key, and a step with no wording at all shows its class name.

import {
  interactionContext,
  interactionLabel,
  negotiationLine,
  speakerOf,
} from '@civ-clone/ui-client/lib/interactionLabels';
import { Interactions, Player } from '@civ-clone/ui-protocol/types';
import i18next from 'i18next';
import * as Deals from '@civ-clone/library-diplomacy/Proposals';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (actual !== expected) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL interaction-labels: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

// Everything any of the wordings fills in, as the transport sends it: classes as `{ _ }`, players with their
//  civilization and leader.
const egypt = {
    id: 'Player-1',
    civilization: { _: 'Egyptian', leader: { _: 'RamessesII' } },
  },
  babylon = {
    id: 'Player-2',
    civilization: { _: 'Babylonian', leader: { _: 'Hammurabi' } },
  },
  mongols = { civilization: { _: 'Mongol', leader: { _: 'GenghisKhan' } } },
  gold = { _: 'Gold', value: 50 },
  writing = { _: 'Writing' },
  // What a `kind` brings with it: a demand for gold names an amount, for an advance names the advance.
  details = (kind: string | undefined) => ({
    kind,
    by: egypt,
    for: [babylon],
    with: mongols,
    advance: writing,
    advances: [writing],
    tribute: kind === 'advance' ? writing : gold,
    gifts: kind === 'advance' ? [writing] : [{ ...gold, value: 100 }],
    // A call to war: the enemy, and the gold offered.
    against: mongols,
    gift: { ...gold, value: 100 },
  }),
  entity = (className: string, parents: string[], data: object) =>
    ({
      _: className,
      __: [className, ...parents, 'Interaction', 'DataObject'],
      ...data,
    } as unknown as Interactions),
  proposal = (className: string, kind?: string) =>
    entity(className, ['Proposal', 'DiplomacyAction'], details(kind)),
  dialogue = (className: string, key: string) =>
    entity(
      className,
      [
        ...(className === 'Dialogue' ? [] : ['Dialogue']),
        'Proposal',
        'DiplomacyAction',
      ],
      { ...details(undefined), key }
    ),
  resolution = (className: string, proposalClass: string, kind?: string) =>
    entity(className, ['Resolution'], {
      proposal: proposal(proposalClass, kind),
    }),
  action = (className: string) =>
    entity(className, ['DiplomacyAction'], details(undefined));

// Rendered, with nothing left over from a nested `$t` or an `{{…}}` that found no value.
const rendered = (label: string): boolean =>
  label !== '' &&
  !/\{\{|\}\}|\$t\(|undefined|NaN|\.name\b/.test(label) &&
  !label.startsWith('Generic.');

(async () => {
  await i18next.init({ lng: 'en', defaultNS: 'default', ns: ['default'] });
  await import('./lib/strings');
  await import('../../translations/civ1-city/en');
  await import('../../translations/civ1-civilization/en');
  await import('../../translations/civ1-diplomacy/en');
  await import('../../translations/civ1-science/en');

  // The context: `own` for the player's own choices, then the proposal's `kind`.
  expect(
    'context: theirs, no kind',
    interactionContext(proposal('OfferPeace'), false),
    undefined
  );
  expect(
    'context: own, no kind',
    interactionContext(proposal('OfferPeace'), true),
    'own'
  );
  expect(
    'context: theirs, gold',
    interactionContext(proposal('DemandTribute', 'gold'), false),
    'gold'
  );
  expect(
    'context: own, gold',
    interactionContext(proposal('DemandTribute', 'gold'), true),
    'own-gold'
  );
  expect(
    "context: a resolution takes its proposal's kind",
    interactionContext(resolution('Accept', 'DemandTribute', 'advance'), true),
    'own-advance'
  );

  // Each key in the namespace, from the interaction that reaches it.
  // i18next keeps the dotted keys nested.
  const keys = (tree: object, prefix = ''): string[] =>
      Object.entries(tree).flatMap(([key, value]) =>
        typeof value === 'string'
          ? [prefix + key]
          : keys(value, `${prefix}${key}.`)
      ),
    // Not reached through these helpers: named from other wording.
    notReached = (key: string) => key.startsWith('Declaration.'),
    reached: string[] = [];

  keys(i18next.getResourceBundle('en', 'diplomacy')).forEach((fullKey) => {
    if (notReached(fullKey)) {
      return;
    }

    const [key, context] = fullKey.split('_') as [string, string | undefined],
      own = context?.startsWith('own') ?? false,
      kind = (own ? context?.replace(/^own-?/, '') : context) || undefined,
      parts = key.split('.');

    const interaction =
      parts[0] === 'Resolution'
        ? resolution(parts[2], parts[1], kind)
        : parts[0] === 'Action'
        ? action(parts[1])
        : parts.length > 1
        ? dialogue(parts[0], parts.slice(1).join('.'))
        : proposal(key, kind);

    const label = interactionLabel(interaction, own);

    reached.push(fullKey);

    expect(
      `${fullKey} is the wording reached`,
      label,
      i18next.t(fullKey, { interaction, ns: 'diplomacy' })
    );

    expect(
      `${fullKey} renders`,
      rendered(label) ? 'rendered' : label,
      'rendered'
    );
  });

  // Some of each kind, word for word.
  expect(
    'their demand for gold',
    interactionLabel(proposal('DemandTribute', 'gold')),
    'Our armies grow restless. A tribute of 50 Gold would keep them at home.'
  );
  expect(
    'our own demand for gold',
    interactionLabel(proposal('DemandTribute', 'gold'), true),
    'Demand tribute.'
  );
  expect(
    'giving in to a demand for an advance',
    interactionLabel(resolution('Accept', 'DemandTribute', 'advance'), true),
    'Very well, take it.'
  );
  expect(
    'their welcome',
    interactionLabel(dialogue('Dialogue', 'welcome.no-peace')),
    'Greetings from Ramesses II, leader of the powerful Egyptians.'
  );
  expect(
    'the advance they took (#453)',
    interactionLabel(dialogue('AdvanceTaken', 'exchange-knowledge.taken')),
    'In exchange, the Egyptians take Writing.'
  );
  expect(
    'ending the talks',
    interactionLabel(action('Terminate')),
    'Good bye!'
  );

  // An answer of the player's own with no `_own` wording falls back to the plain key.
  expect(
    'our own answer, no own wording',
    interactionLabel(resolution('Accept', 'Initiate'), true),
    'Yes'
  );
  expect(
    'our own answer to a proposal of a kind, no own wording',
    interactionLabel(resolution('Accept', 'OfferPeaceWithGift', 'gold'), true),
    'Accept'
  );

  // Nothing to say it with: the class name.
  expect(
    'a proposal with no wording',
    interactionLabel(proposal('Unheard')),
    'Unheard'
  );
  expect(
    'a resolution with no wording',
    interactionLabel(resolution('Abstain', 'Unheard')),
    'Abstain'
  );
  expect(
    'an action with no wording',
    interactionLabel(action('Unheard')),
    'Unheard'
  );

  // Who said a line of the talks (#751): a proposal's `by`, a resolution's answerer (the one it was proposed to), and
  //  the line with its speaker, the player as You and in their own words.
  const demand = proposal('DemandTribute', 'gold'),
    accept = entity('Accept', ['Resolution'], { proposal: demand }),
    answered = entity('Accept', ['Resolution'], {
      proposal: demand,
      by: mongols,
    }),
    line = (interaction: Interactions, us: object | null) =>
      JSON.stringify(negotiationLine(interaction, us as Player | null));

  expect(
    'a proposal is said by whoever made it',
    speakerOf(demand),
    egypt as unknown as Player
  );
  expect(
    'a resolution by whoever answered it',
    speakerOf(answered),
    mongols as unknown as Player
  );
  expect(
    'or, sent without, by the one it was proposed to',
    speakerOf(accept),
    babylon as unknown as Player
  );
  expect('nothing said has no speaker', speakerOf(null), null);
  expect(
    "the other side's line is said by their leader",
    line(demand, babylon),
    JSON.stringify({
      speaker: 'Ramesses II',
      text: 'Our armies grow restless. A tribute of 50 Gold would keep them at home.',
      own: false,
    })
  );
  expect(
    "the player's own line is said by You, in their own words, and marked theirs",
    line(demand, egypt),
    JSON.stringify({ speaker: 'You', text: 'Demand tribute.', own: true })
  );

  // A deal agreed to that couldn't be carried out has words for every proposal it can be, Civ1's talks' and Civ2's,
  //  whoever says it, and never its class name (#2229).
  await import('../../translations/civ2-diplomacy/en');

  Object.keys(Deals).forEach((name) => {
    const lapsed = resolution('Lapsed', name);

    [
      ['theirs', interactionLabel(lapsed)],
      ['ours', interactionLabel(lapsed, true)],
      ['their answer to us', interactionLabel(lapsed, false, true)],
    ].forEach(([who, label]) =>
      expect(
        `a lapsed ${name}, ${who}, has words`,
        label !== 'Lapsed' && rendered(label),
        true
      )
    );
  });
  expect(
    'their answer to our proposal that lapsed (Civ2)',
    interactionLabel(resolution('Lapsed', 'ShareMaps'), false, true),
    'We would agree, but that can no longer be done.'
  );

  // Civ2's: a computer player that answers our exchange by selling us an advance has agreed with nothing left to hand
  //  over (#2206), so it doesn't say that knowledge is exchanged. After the rest, as its words are added to Civ1's.
  await import('../../translations/civ2-diplomacy/en');

  const accepted = (name: string, ...terms: object[]) =>
    interactionLabel(
      entity('Accept', ['Resolution'], {
        proposal: {
          ...(proposal(name) as object),
          settled: { terms },
        },
      }),
      false,
      true
    );

  expect(
    'their answer to an exchange they sold us an advance for',
    accepted('ExchangeKnowledge'),
    'You have what you paid for.'
  );
  expect(
    'their answer to an exchange they make',
    accepted('ExchangeKnowledge', { _: 'AdvanceTerm' }),
    "OK, let's exchange knowledge."
  );

  expect(
    'their answer to a call for help they sold us an advance for',
    accepted('AskAlly'),
    'You have what you paid for.'
  );
  expect(
    'their answer to a call for help they give',
    accepted('AskAlly', { _: 'AdvanceTerm' }),
    'We will help you, as allies should.'
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL interaction-labels (${
        failures.length
      } of ${checks} checks)\n  ${failures.slice(0, 20).join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(
    `PASS interaction-labels (${checks} checks; ${reached.length} diplomacy keys)\n`
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
