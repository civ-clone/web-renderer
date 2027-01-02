// The empire block in the top bar (#698): the treasury and its change a turn (red when it falls), the research under
//  way with its progress bar, nothing to research, Anarchy, and the tax split, which opens the trade rates window when
//  clicked and isn't there when the engine doesn't offer them.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import plainJson from './lib/plainJson';
import './lib/interfaces';
import './lib/artPacks';

import { Player, PlayerAction } from '@civ-clone/ui-protocol/types';
import { collectsNoGold } from '@civ-clone/ui-client/lib/empireTotals';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { yieldKinds } from '@civ-clone/ui-assets/lib/yieldKinds';
import statPill from '@civ-clone/ui-component-stat-pill/StatPill';
import PlayerDetails, {
  PlayerDetailsReports,
  playerStats,
  yieldStatPill,
} from '@civ-clone/ui-hud/components/PlayerDetails';
import Transport from '@civ-clone/ui-client/Transport';
import { confirmRevolution } from '@civ-clone/ui-client/lib/builtInActions/revolution';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import pluginArt from '@civ-clone/ui-assets/lib/pluginArt';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (plainJson(actual) !== plainJson(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${plainJson(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL player-details: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

// No IndexedDB under node: every picture is its path.
(assetStore as any).get = (path: string) =>
  Promise.resolve({ name: path, uri: path });
(assetStore as any).shownAtURL = (path: string) => Promise.resolve(path);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// The cities' parts of the treasury's gain each turn, as civ1-treasury counts them: none where none is collected.
const cityIncome = (cities: any[]): { source: string; value: number }[] => {
    const collected = cities.filter((city) => city.addsNoGold !== true),
      gold = collected.flatMap((city) =>
        (city.yields ?? [])
          .filter((cityYield: any) => cityYield._ === 'Gold')
          .map((cityYield: any) => cityYield.value)
      );

    return collected.length === 0
      ? []
      : [
          {
            source: 'income',
            value: gold
              .filter((value: number) => value > 0)
              .reduce((a: number, b: number) => a + b, 0),
          },
          {
            source: 'upkeep',
            value: gold
              .filter((value: number) => value < 0)
              .reduce((a: number, b: number) => a + b, 0),
          },
        ];
  },
  cityYielding = (gold: number, research: number) => ({
    yields: [
      { _: 'Gold', __: ['Gold', 'Yield'], value: gold },
      { _: 'Research', __: ['Research', 'Yield'], value: research },
    ],
  }),
  revolution = {
    _: 'Revolution',
    id: 'Revolution-1',
    value: { id: 'PlayerGovernment-1' },
  } as unknown as PlayerAction,
  tradeRates = {
    _: 'AdjustTradeRates',
    id: 'AdjustTradeRates-1',
    value: {
      id: 'PlayerTradeRates-1',
      // As the engine sends them: not in the order they are shown.
      all: [
        { _: 'Luxuries', value: 10 },
        { _: 'Research', value: 60 },
        { _: 'Tax', value: 30 },
      ],
    },
  } as unknown as PlayerAction,
  player = ({
    actions = [tradeRates, revolution],
    government = 'Monarchy',
    anarchyTurns = null,
    gold = 120,
    cities = [cityYielding(5, 4), cityYielding(-8, 2)],
    researching = 'Writing' as string | null,
    progress = 12,
    extraResearchFor = undefined as string[] | undefined,
    elsewhere = [] as { source: string; value: number }[],
  }: {
    actions?: PlayerAction[];
    government?: string;
    anarchyTurns?: number | null;
    gold?: number;
    cities?: object[];
    researching?: string | null;
    progress?: number;
    extraResearchFor?: string[];
    // What the treasury gains each turn besides the cities' (core-treasury's `Income`), such as a plugin's agreements.
    elsewhere?: { source: string; value: number }[];
  } = {}): Player =>
    ({
      id: 'Player-1',
      actions,
      cities,
      civilization: { _: 'Roman', leader: { _: 'Caesar' }, attributes: [] },
      government: { current: { _: government }, anarchyTurns },
      research: {
        complete: [],
        cost: { value: 60 },
        progress: { value: progress },
        researching: researching === null ? null : { _: researching },
        extraResearchFor,
      },
      treasuries: [
        {
          yield: { _: 'Gold' },
          value: gold,
          income: [...cityIncome(cities), ...elsewhere],
        },
      ],
    } as unknown as Player);

let sent: unknown[] = [];

const transport = {
    send: (...args: unknown[]) => sent.push(args),
  } as unknown as Transport,
  opened: string[] = [],
  reports: PlayerDetailsReports = {
    science: {
      key: 'F6',
      open: () => opened.push('science'),
      title: 'Science report',
    },
    trade: {
      key: 'F5',
      open: () => opened.push('trade'),
      title: 'Trade report',
    },
  },
  build = (
    data: Player,
    withTransport: Transport | null = transport,
    withReports: PlayerDetailsReports = reports
  ) => {
    const element = document.createElement('div'),
      details = new PlayerDetails(element, data, withTransport, withReports);

    // On the page, as the top bar is: a tooltip opens only over an item that is (#742).
    document.body.append(element);

    details.build();

    return element;
  },
  text = (element: HTMLElement, selector: string) =>
    element.querySelector(selector)?.textContent ?? null;

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  await import('../../translations/civ1-trade-rate/en');
  await import('../../translations/civ1-civilization/en');
  await import('../../translations/civ1-government/en');
  await import('../../translations/civ2-wonder/en');

  {
    const element = build(player());

    await settle();

    expect(
      'the leader is the heading',
      text(element, 'h3'),
      'Caesar of the Romans'
    );
    expect('the treasury', text(element, '.gold .value'), '120');
    expect(
      "and the cities' gold a turn, signed",
      text(element, '.gold .detail'),
      '-3 / turn'
    );
    expect(
      'a falling treasury is marked',
      element.querySelector('.gold')?.classList.contains('negative'),
      true
    );
    expect(
      'the treasury carries the Gold icon',
      element.querySelector('.gold .yield-icon img')?.getAttribute('src'),
      './assets/city/gold.png'
    );
    expect(
      'and is labelled for a screen reader, with what it opens',
      text(element, '.gold .visually-hidden'),
      'Treasury (Trade report, F5): '
    );
    expect(
      'the advance under way',
      text(element, '.research .value'),
      'Writing'
    );
    expect(
      'with the turns left at the research a turn',
      text(element, '.research .detail'),
      '8 turns'
    );
    expect(
      'research carries the Research icon',
      element.querySelector('.research .yield-icon img')?.getAttribute('src'),
      './assets/city/bulb.png'
    );

    const progress = element.querySelector('.research [role="progressbar"]');

    expect(
      'the progress bar is the progress against the cost',
      [
        progress?.getAttribute('aria-valuenow'),
        progress?.getAttribute('aria-valuemax'),
        (progress?.firstElementChild as HTMLElement | null)?.style.width,
      ],
      ['12', '60', '20%']
    );
    expect(
      'and says so in words',
      progress?.getAttribute('aria-label'),
      '12 / 60 (6 / turn)'
    );
    expect('the government', text(element, '.government .value'), 'Monarchy');
    expect(
      'research comes before the treasury',
      Array.from(element.querySelectorAll('.stat-pill')).map(
        (item) =>
          item.className
            .split(' ')
            .filter((name) => !name.startsWith('btn-'))[1]
      ),
      ['research', 'gold', 'government', 'trade-rates']
    );

    const governmentButton = element.querySelector(
      'button.government'
    ) as HTMLButtonElement | null;

    expect(
      'with a revolution offered, the government is a button',
      governmentButton !== null,
      true
    );

    governmentButton?.click();

    const confirmation = document.querySelector('dialog.window:last-of-type');

    expect(
      'which asks before a revolution',
      confirmation?.querySelector('header h3')?.textContent?.trim(),
      'Revolution'
    );

    sent = [];
    (
      Array.from(confirmation?.querySelectorAll('button') ?? []).find(
        (button) => button.textContent === 'Revolution!'
      ) as HTMLButtonElement | undefined
    )?.click();

    expect('and starts one once confirmed', sent, [
      ['action', { name: 'Revolution', id: 'PlayerGovernment-1' }],
    ]);

    confirmation?.remove();

    (element.querySelector('button.research') as HTMLButtonElement).click();
    (element.querySelector('button.gold') as HTMLButtonElement).click();

    expect(
      'the research opens the Science report, and the treasury the Trade report',
      opened,
      ['science', 'trade']
    );
    expect(
      'and their names say so',
      [
        text(element, '.research .visually-hidden'),
        text(element, '.gold .visually-hidden'),
      ],
      ['Researching (Science report, F6): ', 'Treasury (Trade report, F5): ']
    );

    // Their tooltips are breakdowns (#742), opened at once by keyboard focus, in place of the browser's own.
    const breakdown = (selector: string, within = element) => {
      const anchor = within.querySelector(selector) as HTMLElement;

      anchor.dispatchEvent(new Event('focus'));

      const panel = document.getElementById('tooltip'),
        shown = {
          describedBy: anchor.getAttribute('aria-describedby'),
          title: anchor.getAttribute('title'),
          heading: panel?.querySelector('h4')?.textContent,
          rows: Array.from(panel?.querySelectorAll('dt') ?? []).map((term) => [
            term.textContent,
            term.nextElementSibling?.textContent,
          ]),
          total: panel?.querySelector('dt.total')?.textContent,
        };

      anchor.dispatchEvent(new Event('blur'));

      return shown;
    };

    expect(
      'the treasury breaks down what it gains a turn',
      breakdown('.gold'),
      {
        describedBy: 'tooltip',
        title: null,
        heading: 'Treasury',
        rows: [
          ['In the treasury', '120'],
          ['Income', '5 / turn'],
          ['Upkeep', '8 / turn'],
          ['Net', '-3 / turn'],
        ],
        total: 'Net',
      }
    );
    // Gold from outside the cities (#2133), as a plugin's agreements have it, named by the plugin.
    {
      // An add-on's label for its part, as ui-deals gives one.
      i18next.addResource(
        'en',
        'default',
        'PlayerDetails.Treasury.Breakdown.agreements',
        'Agreements'
      );

      const perTurn = (within: HTMLElement) => text(within, '.gold .detail'),
        alone = perTurn(build(player())),
        agreements = [{ source: 'agreements', value: -6 }],
        withMore = build(player({ elsewhere: agreements }));
      expect(
        'gold from elsewhere is counted each turn, and named',
        [alone, perTurn(withMore), breakdown('.gold', withMore).rows],
        [
          '-3 / turn',
          '-9 / turn',
          [
            ['In the treasury', '120'],
            ['Income', '5 / turn'],
            ['Upkeep', '8 / turn'],
            ['Agreements', '-6 / turn'],
            ['Net', '-9 / turn'],
          ],
        ]
      );

      const uncollected = [
          { ...cityYielding(5, 4), addsNoGold: true },
          { ...cityYielding(-8, 2), addsNoGold: true },
        ],
        inAnarchy = build(
          player({
            government: 'Anarchy',
            anarchyTurns: 2,
            cities: uncollected,
            elsewhere: agreements,
          })
        ),
        taxed = build(
          player({
            government: 'Anarchy',
            anarchyTurns: 2,
            elsewhere: agreements,
          })
        );

      expect(
        'in Anarchy, where the rules collect nothing from cities, it is all there is',
        [perTurn(inAnarchy), breakdown('.gold', inAnarchy).rows],
        [
          '-6 / turn',
          [
            ['In the treasury', '120'],
            ['Income', '0 / turn'],
            ['Upkeep', '0 / turn'],
            ['Agreements', '-6 / turn'],
            ['Net', '-6 / turn'],
          ],
        ]
      );
      expect(
        'and where they go on collecting it, it is with the cities’',
        perTurn(taxed),
        '-9 / turn'
      );
      expect(
        'the reports and the city screen say taxes have stopped only where the rules have them stop',
        [
          collectsNoGold(
            player({ government: 'Anarchy', cities: uncollected }) as never
          ),
          collectsNoGold(player({ government: 'Anarchy' }) as never),
          collectsNoGold(player({}) as never),
        ],
        [true, false, false]
      );

      // Civ2's cities building Capitalization, named as the improvement is, in each language.
      await import('../../translations/civ2-city-improvement/en');
      await import('../../translations/civ2-city-improvement/en-GB');

      const capitalization = (): string[] =>
        breakdown(
          '.gold',
          build(player({ elsewhere: [{ source: 'capitalization', value: 4 }] }))
        ).rows.map(([label]) => label ?? '');

      expect(
        'what cities building Capitalization pay in is named for it',
        capitalization(),
        ['In the treasury', 'Income', 'Upkeep', 'Capitalization', 'Net']
      );

      await i18next.changeLanguage('en-GB');
      expect(
        'and spelt as in each language',
        capitalization()[3],
        'Capitalisation'
      );
      await i18next.changeLanguage('en');
    }

    expect('and the research its progress', breakdown('.research'), {
      describedBy: 'tooltip',
      title: null,
      heading: 'Writing',
      rows: [
        ['Progress', '12 / 60'],
        ['Per turn', '6 / turn'],
        ['Done in', '8 turns'],
      ],
      total: 'Done in',
    });
    expect(
      'research next turn is the striped part of its bar',
      (element.querySelector('.research .progress-bar .next') as HTMLElement)
        ?.style.width,
      '10%'
    );

    const tax = element.querySelector('.trade-rates') as HTMLButtonElement;

    expect(
      'the tax split carries the Trade icon',
      tax.querySelector('.yield-icon img')?.getAttribute('src'),
      './assets/city/trade.png'
    );

    expect(
      'the tax split is one segment a rate, sized by it, Tax first',
      Array.from(tax.querySelectorAll('.segment')).map((segment) => [
        segment.className,
        (segment as HTMLElement).style.flexGrow,
      ]),
      [
        ['segment tax', '30'],
        ['segment luxury', '10'],
        ['segment science', '60'],
      ]
    );
    expect(
      'and read out in words',
      text(tax, '.visually-hidden'),
      'Adjust trade rates (+): Tax 30%, Luxuries 10%, Research 60%'
    );

    tax.click();

    const window = document.querySelector('dialog.adjust-trade-rates');

    expect('clicking it opens the trade rates window', window !== null, true);

    (window as HTMLDialogElement | null)?.dispatchEvent(new Event('close'));
    window?.remove();
  }

  {
    const element = build(player({ gold: 40, cities: [cityYielding(6, 3)] }));

    expect(
      'a growing treasury is not marked',
      element.querySelector('.gold')?.classList.contains('negative'),
      false
    );
    expect('and is signed', text(element, '.gold .detail'), '+6 / turn');
  }

  {
    // Research that counts twice toward the advance (Civ1's Chieftain, #174): 6 a turn and 6 more, 48 bulbs to go.
    const doubled = (extraResearchFor: string[]) =>
      build(
        player({
          cities: [
            { ...cityYielding(5, 4), extraResearch: 4 },
            { ...cityYielding(-8, 2), extraResearch: 2 },
          ],
          extraResearchFor,
        })
      );

    expect(
      'research counting twice toward the advance counts in its turns',
      text(doubled(['Writing']), '.research .detail'),
      '4 turns'
    );
    expect(
      'but not toward another advance',
      text(doubled(['Alphabet']), '.research .detail'),
      '8 turns'
    );

    // A city the rules say adds no research this turn (Civ1's disorder and Anarchy, #1680) is left out, with what it
    //  would have counted twice: 4 a turn, or 8 toward an advance that counts twice.
    const rioting = (extraResearchFor?: string[]) =>
      build(
        player({
          cities: [
            { ...cityYielding(5, 4), extraResearch: 4 },
            { ...cityYielding(-8, 2), extraResearch: 2, addsNoResearch: true },
          ],
          extraResearchFor,
        })
      );

    expect(
      "a city that adds no research isn't counted in the turns",
      text(rioting(), '.research .detail'),
      '12 turns'
    );
    expect(
      'nor is what it would count twice',
      text(rioting(['Writing']), '.research .detail'),
      '6 turns'
    );
  }

  {
    // A battle has no advances in it: none to choose, none known.
    const battle = player({ researching: null });

    battle.research.available = [];
    expect(
      'where there is no advance at all, research is left out',
      build(battle).querySelector('.research'),
      null
    );

    battle.research.complete = [
      { _: 'Writing' },
    ] as unknown as Player['research']['complete'];
    expect(
      'but not where everything has been discovered',
      build(battle).querySelector('.research') === null,
      false
    );
  }

  {
    const element = build(player({ researching: null }));

    expect(
      'with no research, nothing',
      text(element, '.research .value'),
      'Nothing'
    );
    expect(
      'and a prompt to choose',
      text(element, '.research .detail'),
      'choose an advance'
    );
    expect(
      'and no progress bar',
      element.querySelector('.research [role="progressbar"]'),
      null
    );
  }

  {
    const element = build(
      player({
        government: 'Anarchy',
        anarchyTurns: 2,
        actions: [],
        cities: [
          { ...cityYielding(5, 4), addsNoGold: true },
          { ...cityYielding(-8, 2), addsNoGold: true },
        ],
      })
    );

    expect(
      'under Anarchy, no taxes',
      text(element, '.gold .detail'),
      'no taxes during Anarchy'
    );
    expect(
      'and a falling treasury is not marked, as no gold moves',
      element.querySelector('.gold')?.classList.contains('negative'),
      false
    );
    expect(
      'and no research',
      text(element, '.research .detail'),
      'no research during Anarchy'
    );
    expect(
      'the revolution counts down',
      text(element, '.government .value'),
      'Anarchy (2 turns left)'
    );
    expect(
      'with no trade rates offered, no tax bar',
      element.querySelector('.trade-rates'),
      null
    );
    expect(
      'with no revolution offered, the government is not a button',
      element.querySelector('button.government'),
      null
    );
  }

  // Under rules without governments (Civilization IV's, #2604), whose players have civics.
  {
    const element = build(
      { ...player({ actions: [tradeRates] }), government: null } as never,
      transport
    );

    expect(
      'with no government to have, none is shown, and the rest is',
      [
        element.querySelector('.government'),
        element.querySelector('.research') !== null,
        element.querySelector('.trade-rates') !== null,
      ],
      [null, true, true]
    );
  }

  {
    const element = build(player(), null);

    expect(
      'with no reports to open, the research and treasury are not buttons',
      build(player(), transport, {}).querySelectorAll(
        'button.research, button.gold'
      ).length,
      0
    );
    expect(
      'with no transport to send the rates, no tax bar',
      element.querySelector('.trade-rates'),
      null
    );
  }

  {
    // A name with no translation is shown as it is: `&` and `'` are text, not markup to escape.
    const element = build(player({ government: "Rock & Roll's" }));

    expect(
      'a name is shown as written, not escaped',
      text(element, '.government .value'),
      "Rock & Roll's"
    );
  }

  {
    const element = build(
      player({ progress: 60, cities: [cityYielding(0, 0)] })
    );

    expect(
      'research its progress already covers is done this turn, even with no science',
      text(element, '.research .detail'),
      '1 turn'
    );
  }

  {
    const element = build(player());

    // A button's name is built from what's in it, and the bar's `aria-label` is what the bar gives it.
    expect(
      "the progress is named inside the research button, so it's part of the button's name",
      element
        .querySelector('button.research [role="progressbar"]')
        ?.getAttribute('aria-label'),
      '12 / 60 (6 / turn)'
    );
  }

  // The Revolution's question, and a re-choice's in the turn a government was chosen (Civ2's rules, M2d).
  {
    const sent: unknown[] = [],
      revolutionTransport = {
        send: (...args: unknown[]) => sent.push(args),
      } as unknown as Transport,
      asked = (rechoose: boolean): string[] => {
        const window = confirmRevolution(
            { id: 'government', rechoose } as any,
            revolutionTransport
          ),
          dialog = Array.from(
            document.querySelectorAll('dialog.confirmationWindow')
          ).pop()!,
          words = [
            dialog.querySelector('p')?.textContent?.trim() ?? '',
            ...Array.from(dialog.querySelectorAll('footer button')).map(
              (button) => button.textContent?.trim() ?? ''
            ),
          ];

        window.close();

        return words;
      };

    expect(
      'a revolution asks about Anarchy; a re-choice says there is none, and its button says so',
      [asked(false)[0]!.includes('Anarchy for a few turns'), asked(true)],
      [
        true,
        [
          'Choose your government again? You chose it this turn, so you can change your mind at once, with no Anarchy.',
          'Choose again',
          'Cancel',
        ],
      ]
    );
  }

  // The Wonder that shortens Anarchy is the rules' to say, not the interface's (#2439).
  {
    const asked = (shorterAnarchy: unknown): string => {
      const window = confirmRevolution(
          { id: 'government', shorterAnarchy } as any,
          { send: () => {} } as unknown as Transport
        ),
        text =
          Array.from(document.querySelectorAll('dialog.confirmationWindow'))
            .pop()!
            .querySelector('p')
            ?.textContent?.trim() ?? '';

      window.close();

      return text;
    };

    expect(
      'the Revolution’s question names the Wonder the rules say shortens Anarchy, what it does, and whether you have it',
      [
        null,
        { wonder: 'Pyramids', turns: 0, active: false },
        { wonder: 'Pyramids', turns: 0, active: true },
        { wonder: 'StatueOfLiberty', turns: 1, active: false },
        { wonder: 'StatueOfLiberty', turns: 1, active: true },
        { wonder: 'StatueOfLiberty', turns: 2, active: false },
      ].map(asked),
      [
        'Overthrow your government? Your civilization will fall into Anarchy for a few turns before you can choose a new one.',
        'Overthrow your government? Your civilization will fall into Anarchy for a few turns before you can choose a new one. With the Pyramids there would be none.',
        'Overthrow your government? As you have the Pyramids, you can choose a new one at once, with no Anarchy.',
        'Overthrow your government? Your civilization will fall into Anarchy for a few turns before you can choose a new one. With the Statue of Liberty it would last only 1 turn.',
        'Overthrow your government? As you have the Statue of Liberty, your civilization will be in Anarchy for only 1 turn before you can choose a new one.',
        'Overthrow your government? Your civilization will fall into Anarchy for a few turns before you can choose a new one. With the Statue of Liberty it would last only 2 turns.',
      ]
    );
  }

  // How near the world is to warming, as the original's sun shows it (#365): nothing while it isn't, or under rules
  //  that don't say.
  {
    const element = build({ ...player(), warming: null } as Player);

    await settle();

    expect(
      'no sun while nothing warms',
      element.querySelector('.warming'),
      null
    );
    expect(
      'nor under rules without warming',
      build(player()).querySelector('.warming'),
      null
    );
  }

  {
    const element = build({ ...player(), warming: 2 } as Player);

    await settle();

    expect(
      'a stage of warming is said in words',
      text(element, '.warming .value'),
      'High'
    );
    expect(
      'and named for a screen reader',
      text(element, '.warming .visually-hidden'),
      'Global warming: '
    );
    expect(
      "with that stage's sun",
      element.querySelector('.warming .yield-icon img')?.getAttribute('src'),
      './assets/status/pollution_50.png'
    );
    expect(
      'after the research',
      element.querySelector('.research ~ .warming') !== null,
      true
    );
  }

  {
    const element = build({ ...player(), warming: 0 } as Player);

    await settle();

    expect(
      'the first stage has a sun too',
      element.querySelector('.warming .yield-icon img')?.getAttribute('src'),
      './assets/status/pollution_0.png'
    );
    expect('and its word', text(element, '.warming .value'), 'Slight');
  }

  {
    const element = build({ ...player(), warming: 7 } as Player);

    await settle();

    expect(
      'a stage past the last shows the last',
      text(element, '.warming .value'),
      'Imminent'
    );
  }

  // A game's plugin's stat (#166): drawn in its place among the built-in ones, a failing one left out and said, and
  //  gone when the game is left.
  {
    const scope = new GameScope(),
      classes = (element: HTMLElement) =>
        Array.from(element.children)
          .slice(1)
          .map((child) => child.classList[child.classList.length - 1]);

    const before = classes(build(player()));

    scope.register(playerStats, 'fixtureFaith', {
      order: 45,
      pill: ({ player }) =>
        statPill({
          className: 'fixture-faith',
          label: 'Faith',
          value: String(player.cities.length),
        }),
    });
    scope.register(playerStats, 'fixtureBroken', {
      order: 5,
      pill: () => {
        throw new Error('broken');
      },
    });

    const { error } = console,
      errors: string[] = [];

    console.error = (...args: unknown[]) => errors.push(args.join(' '));

    let element: HTMLElement;

    try {
      element = build(player());
    } finally {
      console.error = error;
    }

    expect(
      "a plugin's stat comes in its place, after the treasury",
      Array.from(element.children)
        .map((child) => child.classList.contains('fixture-faith'))
        .indexOf(true) ===
        Array.from(element.children).indexOf(element.querySelector('.gold')!) +
          1,
      true
    );
    expect(
      'a stat that fails is said, and left out',
      errors.some((line) => line.includes('fixtureBroken')),
      true
    );

    // One that's data (#2184): drawn as the built-in ones are, its words as text, with what it's made of as its
    //  tooltip; nothing for a player it has nothing for; and one that isn't text is said and left out.
    const pressed: string[] = [];

    scope.register(playerStats, 'fixtureIron', {
      order: 46,
      figure: ({ player }) => ({
        label: 'Iron & <b>ore</b>',
        value: String(player.cities.length),
        detail: 'of 4',
        tone: 'negative',
        picture: { yield: 'FixtureIron' },
        breakdown: { rows: [['Held', '4']] },
        activate: () => pressed.push('iron'),
      }),
    });
    scope.register(playerStats, 'fixtureNone', {
      order: 47,
      figure: () => null,
    });
    scope.register(playerStats, 'fixtureNoText', {
      order: 48,
      figure: () => ({ label: 'Tin', value: 7 as unknown as string }),
    });
    errors.splice(0);
    console.error = (...args: unknown[]) => errors.push(args.join(' '));

    let drawn: HTMLElement;

    try {
      drawn = build(player());
    } finally {
      console.error = error;
    }

    const iron = Array.from(
      drawn.querySelectorAll<HTMLElement>('.plugin-stat')
    );

    iron[0]?.click();

    // On the page, as a tooltip opens only over an item that is (#742).
    document.body.append(drawn);
    iron[0]?.dispatchEvent(new Event('focus'));

    const made = document.getElementById('tooltip');

    expect(
      'and what it’s made of is its tooltip, as text',
      [
        made?.querySelector('h4')?.textContent,
        made?.querySelector('dt')?.textContent,
        made?.querySelector('dd')?.textContent,
      ],
      ['Iron & <b>ore</b>', 'Held', '4']
    );
    iron[0]?.dispatchEvent(new Event('blur'));
    drawn.remove();

    expect(
      "a plugin's stat that's data is drawn as a pill, and pressed",
      [
        iron.length,
        iron[0]?.tagName,
        iron[0]?.querySelector('.visually-hidden')?.textContent,
        iron[0]?.querySelector('.value')?.textContent,
        iron[0]?.querySelector('.detail')?.textContent,
        iron[0]?.querySelector('.yield-initial')?.textContent,
        iron[0]?.classList.contains('negative'),
        pressed,
      ],
      [1, 'BUTTON', 'Iron & <b>ore</b>: ', '2', 'of 4', 'F', true, ['iron']]
    );
    expect(
      "a plugin's stat that isn't text is said, and left out",
      errors.filter((line) => line.includes('fixtureNoText')).length,
      1
    );

    let refused = false;

    try {
      scope.register(playerStats, 'fixtureUndrawn', { order: 46 });
    } catch {
      refused = true;
    }

    expect(
      "a plugin's stat with nothing to draw it is refused",
      refused && !playerStats.has('fixtureUndrawn'),
      true
    );

    scope.dispose();

    expect(
      "leaving the game takes the plugin's stats out",
      classes(build(player())),
      before
    );
    expect(
      'the built-in stats, in their order',
      playerStats.entries().map(([id, { order }]) => `${id}:${order}`),
      [
        'research:10',
        'age:20',
        'warming:30',
        'treasury:40',
        'government:50',
        'tradeRates:60',
      ]
    );
  }

  // A game's plugin's yield as a stat (#1820): its initial where it has no icon, its name, and what the empire's
  //  cities make of it a turn.
  {
    const scope = new GameScope(),
      faithCity = (value: number) => ({
        yields: [{ _: 'FixtureFaith', __: ['FixtureFaith', 'Yield'], value }],
      });

    scope.register(playerStats, 'fixtureFaithStat', {
      order: 45,
      pill: yieldStatPill('FixtureFaith'),
    });

    const element = build(
        player({ cities: [faithCity(2), faithCity(3), cityYielding(1, 1)] })
      ),
      pill = element.querySelector('.yield-stat');

    expect(
      "a plugin's yield as a stat: its initial, and what the empire makes a turn",
      [
        pill?.querySelector('.yield-initial')?.textContent,
        pill?.querySelector('.value')?.textContent,
      ],
      ['F', '5 / turn']
    );

    scope.dispose();
  }

  // A plugin's yield with a store the player has (#1981): the store as the treasury's gold is, formatted for the
  //  language, and what the empire makes a turn, signed, as its detail.
  {
    const scope = new GameScope(),
      faithCity = (value: number) => ({
        yields: [{ _: 'FixtureFaith', __: ['FixtureFaith', 'Yield'], value }],
      });

    scope.register(playerStats, 'fixtureFaithStat', {
      order: 45,
      pill: yieldStatPill(
        'FixtureFaith',
        (shown) => (shown as { fixtureFaith?: unknown }).fixtureFaith
      ),
    });

    const pillOf = (stored: unknown, cities = [faithCity(30), faithCity(20)]) =>
        build({
          ...player({ cities }),
          fixtureFaith: stored,
        } as Player).querySelector('.yield-stat'),
      withStore = pillOf(6689),
      withoutStore = pillOf(undefined),
      notANumber = pillOf(NaN),
      losing = pillOf(12, [faithCity(-3)]);

    expect(
      "a plugin's yield with a store: the store, formatted, and what the empire makes a turn as its detail",
      [
        withStore?.querySelector('.value')?.textContent,
        withStore?.querySelector('.detail')?.textContent,
      ],
      ['6,689', '+50 / turn']
    );
    expect(
      'and a player it has no number for: what the empire makes a turn, as before',
      withoutStore?.querySelector('.value')?.textContent,
      '50 / turn'
    );
    expect(
      'and a store that is not a number: what the empire makes a turn, as before',
      notANumber?.querySelector('.value')?.textContent,
      '50 / turn'
    );
    expect(
      'a store with a loss a turn: the loss, signed, in the negative tone',
      [
        losing?.querySelector('.value')?.textContent,
        losing?.querySelector('.detail')?.textContent,
        losing?.classList.contains('negative'),
      ],
      ['12', '-3 / turn', true]
    );

    scope.dispose();
  }

  // A plugin's yield with an icon the interface's art has no picture of (#1822): still its initial, not an empty
  //  picture, once the store has said it's not there.
  {
    const scope = new GameScope(),
      faithCity = (value: number) => ({
        yields: [{ _: 'FixtureFaith', __: ['FixtureFaith', 'Yield'], value }],
      });

    scope.register(yieldKinds, 'FixtureFaith', {
      icon: 'city/fixture-faith',
      order: 95,
      row: false,
    });
    scope.register(playerStats, 'fixtureFaithStat', {
      order: 45,
      pill: yieldStatPill('FixtureFaith'),
    });

    const element = build(player({ cities: [faithCity(2)] })),
      pill = element.querySelector('.yield-stat');

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      "a plugin's yield whose icon the art hasn't: its initial, hidden from a screen reader, and no picture",
      [
        pill?.querySelector('.yield-initial')?.textContent,
        pill?.querySelector('.yield-initial')?.getAttribute('aria-hidden'),
        pill?.querySelector('.yield-icon img') ?? null,
      ],
      ['F', 'true', null]
    );

    // And its picture once it's there (#1883): registered, loaded and drawn from after the screen was made.
    const icon = pill!.querySelector('.yield-icon')!,
      shown = () => [
        icon.querySelector('img') !== null,
        icon.textContent,
        icon.classList.contains('yield-initial'),
        icon.getAttribute('aria-hidden'),
      ],
      before = shown();

    scope.register(pluginArt, 'fixtureFaithArt', {
      packs: ['civ1'],
      sprites: {
        'city/fixture-faith': () =>
          Promise.resolve(document.createElement('canvas')),
      },
    });
    await assetStore.loadPluginArt();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      "its picture takes the initial's place as it arrives, the initial's class and hiding gone",
      [before, shown()],
      [
        [false, 'F', true, 'true'],
        [true, '', false, null],
      ]
    );

    scope.dispose();
    await assetStore.loadPluginArt();
  }

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL player-details (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS player-details (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL player-details: ${error.stack ?? error}\n`);
  process.exit(1);
});
