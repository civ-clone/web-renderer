import {
  Player,
  PlayerGovernment,
  PlayerTradeRates,
} from '@civ-clone/ui-protocol/types';
import { Element, s } from '@dom111/element';
import Transport from '@civ-clone/ui-client/Transport';
import { confirmRevolution } from './Actions/Revolution';
import { titledLeader } from '@civ-clone/ui-client/lib/relations';
import {
  openTradeRates,
  refreshTradeRates,
  tradeRatesKey,
} from './Actions/AdjustTradeRates';
import {
  empireTotals,
  empireYield,
  rateClasses,
  ratePosition,
} from '../lib/empire';
import { researchingName } from '@civ-clone/ui-client/lib/advances';
import { TOptions, t } from 'i18next';
import {
  spriteIcon,
  turnsText,
  yieldData,
  yieldIcon,
} from '@civ-clone/ui-city/components/lib/cityYields';
import progressBar from '@civ-clone/ui-component-progress-bar/ProgressBar';
import statPill, {
  StatPillTone,
} from '@civ-clone/ui-component-stat-pill/StatPill';
import tooltip from '@civ-clone/ui-component-tooltip/Tooltip';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

// Every string here is set as text, not markup, so i18next's HTML escaping would show a name with `&` or `'` in it as
//  `&amp;` or `&#39;` (#704).
const text = (key: string, options: TOptions = {}): string =>
  t(key, { ...options, interpolation: { escapeValue: false } });

// An item that opens a report when clicked, when there is one to open (#698), or a plain item: a stat pill (#742).
const reportStat = (
  className: string,
  title: string,
  report: Report | undefined,
  value: string,
  detail: string,
  tone: StatPillTone,
  ...before: Node[]
): HTMLElement =>
  statPill({
    className,
    label: report
      ? text('PlayerDetails.opens', {
          title,
          opens: report.title,
          key: report.key,
        })
      : title,
    value,
    detail,
    tone,
    before,
    onClick: report?.open ?? null,
  });

/** What a player stat's pill is drawn from: the player, and the transport to the worker, if there is one. */
export type PlayerStatContext = {
  player: Player;
  transport: Transport | null;
};

/**
 * One of the empire's stats in the top bar (#166), in `order`, lowest first. A game's plugin draws its own (`pill`,
 *  with `statPill` from `@civ-clone/ui-component-stat-pill/StatPill`, say), or nothing for a player it has nothing to
 *  show for. The built-in ones (research 10, age 20, warming 30, treasury 40, government 50, trade rates 60) are drawn
 *  here, from what they share, and only take their place from the registry.
 */
export type PlayerStat = {
  order: number;
  pill?: (context: PlayerStatContext) => HTMLElement | null;
};

const builtInStats = [
  'research',
  'age',
  'warming',
  'treasury',
  'government',
  'tradeRates',
];

export const playerStats = new Registry<PlayerStat>(
  'player stat',
  (stat, id): void => {
    const { order, pill } = (stat ?? {}) as Partial<PlayerStat>;

    if (!Number.isFinite(order)) {
      throw new TypeError(`${id}'s order must be a number.`);
    }

    // Only the built-in ones, drawn here, have none.
    if (
      (pill !== undefined || !builtInStats.includes(id)) &&
      typeof pill !== 'function'
    ) {
      throw new TypeError(`${id}'s pill must be a function.`);
    }
  }
);

(
  [
    ['research', 10],
    ['age', 20],
    ['warming', 30],
    ['treasury', 40],
    ['government', 50],
    ['tradeRates', 60],
  ] as [string, number][]
).forEach(([id, order]) => playerStats.register(id, { order }));

/**
 * A stat's pill for a yield the empire makes (a game's plugin's `Faith`, say, #1820): its icon, its name, and what the
 *  empire's cities make of it a turn, for `playerStats`' `pill`:
 *  `scope.register(playerStats, 'faith', { order: 45, pill: yieldStatPill('Faith') })`.
 *
 * Given `stored`, what the player has of it (a store the plugin sends with the player, say), the pill shows that as the
 *  treasury's shows its gold, formatted for the player's language, with what's made a turn, signed, as its detail
 *  (#1981): `yieldStatPill('Faith', (player) => player.faith)`. A player `stored` gives no number for has the pill
 *  without it.
 */
export const yieldStatPill =
  (
    yieldName: string,
    stored?: (player: Player) => unknown
  ): PlayerStat['pill'] =>
  ({ player }) => {
    const perTurn = empireYield(player, yieldName),
      store = stored?.(player),
      hasStore = typeof store === 'number' && Number.isFinite(store);

    return statPill({
      className: 'yield-stat',
      label: t(`${yieldName}.name`, { defaultValue: yieldName, ns: 'yield' }),
      ...(hasStore
        ? {
            value: text('PlayerDetails.Yield.value', { value: store }),
            detail: text('PlayerDetails.Yield.detail', { perTurn }),
          }
        : { value: text('Progress.per-turn', { count: perTurn }) }),
      tone: perTurn < 0 ? 'negative' : perTurn > 0 ? 'positive' : null,
      before: [yieldIcon(yieldName)],
    });
  };

// A report an item opens: its title and key for the tooltip, and how to open it.
export type Report = {
  key: string;
  open: () => void;
  title: string;
};

export type PlayerDetailsReports = {
  science?: Report;
  trade?: Report;
};

/**
 * The empire block in the top bar (#698): the leader, the treasury and what it gains a turn, the research under way and
 *  how far along it is, the age under rules with ages (#1076), the government, and the tax split, which opens the
 *  trade rates as `+` and `-` do (#662).
 */
export class PlayerDetails extends Element {
  #player: Player;
  #reports: PlayerDetailsReports;
  #transport: Transport | null;

  constructor(
    element: HTMLElement,
    player: Player,
    transport: Transport | null = null,
    // The research opens the Science report, and the treasury the Trade report, as F6 and F5 do.
    reports: PlayerDetailsReports = {}
  ) {
    super(element);

    this.#player = player;
    this.#reports = reports;
    this.#transport = transport;
  }

  build(): void {
    this.empty();

    const { actions, civilization, government, treasuries, research, cities } =
        this.#player,
      [goldTreasury] = treasuries.filter(
        (treasury) => treasury.yield._ === 'Gold'
      );

    const {
        anarchy,
        gold: totalGold,
        research: totalResearch,
        researchContext,
        researchTurns,
      } = empireTotals(this.#player),
      heading = s('<h3 class="nation"></h3>');

    heading.textContent = text('PlayerDetails.header', {
      // With the title their government gives them, under rules with titles (Civ2's, M2d).
      leader: titledLeader(
        t(`Leader.${civilization.leader._}.name`, {
          defaultValue: civilization.leader._,
          ns: 'civilization',
        }),
        civilization.leaderTitle
      ),
      nation: t(`${civilization._}.plural`, {
        defaultValue: civilization._,
        ns: 'civilization',
      }),
    });

    const gold = reportStat(
      'gold',
      text('PlayerDetails.Treasury.title'),
      this.#reports.trade,
      // Every player keeps a treasury of gold.
      text('PlayerDetails.Treasury.value', { value: goldTreasury!.value }),
      text('PlayerDetails.Treasury.detail', {
        perTurn: totalGold,
        context: anarchy ? 'anarchy' : undefined,
      }),
      anarchy
        ? null
        : totalGold < 0
        ? 'negative'
        : totalGold > 0
        ? 'positive'
        : null,
      yieldIcon('Gold')
    );

    // What the cities bring in, what their improvements cost, and what's left, as the Trade report counts them (#742).
    tooltip(
      gold,
      () => {
        const [income, upkeep, net] = cities.reduce(
          ([income, upkeep, net], city) => {
            const [cityIncome, cityUpkeep, cityNet] = yieldData(city, 'Gold');

            return [income + cityIncome, upkeep + cityUpkeep, net + cityNet];
          },
          [0, 0, 0]
        );

        return {
          title: text('PlayerDetails.Treasury.title'),
          rows: [
            [
              text('PlayerDetails.Treasury.Breakdown.treasury'),
              text('PlayerDetails.Treasury.value', {
                value: goldTreasury!.value,
              }),
            ],
            [
              text('PlayerDetails.Treasury.Breakdown.income'),
              text('Progress.per-turn', { count: income }),
            ],
            [
              text('PlayerDetails.Treasury.Breakdown.upkeep'),
              text('Progress.per-turn', { count: Math.abs(upkeep) }),
            ],
          ],
          total: [
            text('PlayerDetails.Treasury.Breakdown.net'),
            text('City.Progress.per-turn', { count: net }),
          ],
        };
      },
      { key: 'treasury' }
    );

    const researching = reportStat(
      'research',
      text('PlayerDetails.Researching.title'),
      this.#reports.science,
      text('PlayerDetails.Researching.value', {
        researching: researchingName(research),
        context: research.researching ? 'researching' : 'notresearching',
      }),
      text('PlayerDetails.Researching.detail', {
        turns: researchTurns,
        context: researchContext,
      }),
      null,
      yieldIcon('Research')
    );

    if (research.researching) {
      // Named inside the item, so it's part of a button's name; next turn's research is the striped part (#742).
      researching.querySelector('.detail')!.before(
        progressBar({
          group: 'Research',
          stored: research.progress.value,
          capacity: Math.max(research.cost.value, 1),
          perTurn: totalResearch,
          label: text('PlayerDetails.Researching.progress', {
            progress: research.progress.value,
            cost: research.cost.value,
            perTurn: totalResearch,
          }),
        })
      );

      tooltip(
        researching,
        () => ({
          title: text('PlayerDetails.Researching.value', {
            researching: researchingName(research),
            context: 'researching',
          }),
          rows: [
            [
              text('PlayerDetails.Researching.Breakdown.progress'),
              text('Progress.data', {
                progress: research.progress.value,
                total: research.cost.value,
              }),
            ],
            [
              text('PlayerDetails.Researching.Breakdown.per-turn'),
              text('Progress.per-turn', { count: totalResearch }),
            ],
          ],
          total: [
            text('PlayerDetails.Researching.Breakdown.turns'),
            turnsText(researchTurns),
          ],
        }),
        { key: 'research' }
      );
    }

    const revolution = actions.find((action) => action._ === 'Revolution'),
      transport = this.#transport,
      governmentName = text('PlayerDetails.Government.body', {
        government: t(`${government.current?._}.name`, {
          defaultValue: government.current?._,
          ns: 'government',
        }),
        turns: government.anarchyTurns,
        context:
          government.anarchyTurns === null ||
          government.anarchyTurns === undefined
            ? 'settled'
            : government.anarchyTurns > 0
            ? 'anarchy'
            : 'choosing',
      }),
      // Starts a revolution, as its button does, when the engine offers one (#274).
      governmentStat = statPill({
        className: 'government',
        label:
          revolution && transport
            ? text('PlayerDetails.Government.revolution', {
                title: text('PlayerDetails.Government.title'),
              })
            : text('PlayerDetails.Government.title'),
        value: governmentName,
        onClick:
          revolution && transport
            ? () =>
                confirmRevolution(
                  revolution.value as PlayerGovernment,
                  transport
                )
            : null,
      });

    const builtIn = new Map<string, HTMLElement | null>([
      ['research', researching],
    ]);

    // The age the civilization is in, under rules with ages (#1076).
    if (research.age) {
      builtIn.set(
        'age',
        statPill({
          className: 'age',
          label: text('PlayerDetails.Age.title'),
          value: t(`Age.${research.age}.title`, {
            defaultValue: research.age,
            ns: 'science',
          }),
        })
      );
    }

    // How near the world is to warming, as the original's sun shows it, under rules that say (#365): nothing while it
    //  isn't, then four stages, each its own sun in the art.
    const stage = this.#player.warming;

    if (typeof stage === 'number') {
      // Four stages, as the art has four suns.
      const warming = Math.min(Math.max(Math.trunc(stage), 0), 3);

      builtIn.set(
        'warming',
        statPill({
          className: 'warming',
          label: text('PlayerDetails.Warming.title'),
          value: text('PlayerDetails.Warming.value', {
            context: String(warming),
          }),
          before: [spriteIcon(`status/pollution_${warming * 25}`)],
        })
      );
    }

    builtIn.set('treasury', gold);
    builtIn.set('government', governmentStat);
    builtIn.set('tradeRates', this.#tradeRates(actions));

    this.append(heading);

    // In the registry's order (#166): the built-in ones as drawn above, and a game's plugins' as they draw them. One
    //  that fails is logged and left out, so the rest of the bar is drawn.
    playerStats
      .entries()
      .sort(([, a], [, b]) => a.order - b.order)
      .forEach(([id, { pill }]) => {
        let element: HTMLElement | null | undefined = builtIn.get(id);

        if (pill !== undefined) {
          try {
            element = pill({ player: this.#player, transport });

            if (element !== null && !(element instanceof HTMLElement)) {
              throw new TypeError(`${String(element)} is no element.`);
            }
          } catch (error) {
            console.error(`The ${id} stat couldn't be drawn:`, error);

            element = null;
          }
        }

        if (element) {
          this.append(element);
        }
      });
  }

  // The tax split, only while the engine offers to change it (#274).
  #tradeRates(actions: Player['actions']): HTMLElement | null {
    const action = actions.find((action) => action._ === 'AdjustTradeRates'),
      transport = this.#transport;

    if (!action || !transport) {
      return null;
    }

    const tradeRates = action.value as PlayerTradeRates,
      button = s<HTMLButtonElement>(
        '<button type="button" class="btn-bare stat-pill trade-rates"><span class="bar"></span><span class="visually-hidden"></span></button>'
      ),
      bar = button.querySelector('.bar') as HTMLElement,
      labels = [...tradeRates.all]
        .sort((a, b) => ratePosition(a._) - ratePosition(b._))
        .map((rate) => {
          const segment = s(`<span class="segment"></span>`),
            label = text('PlayerDetails.TradeRates.rate', {
              name: t(`${rate._}.name`, { defaultValue: rate._, ns: 'trade' }),
              // A percentage, as the trade rates window's sliders take it.
              value: rate.value,
            });

          segment.classList.add(rateClasses[rate._] ?? 'other');
          segment.style.flexGrow = `${rate.value}`;
          segment.title = label;
          bar.append(segment);

          return label;
        });

    // The Trade icon says what the bar splits.
    button.prepend(yieldIcon('Trade'));
    button.title = text('PlayerDetails.TradeRates.title', {
      key: tradeRatesKey,
    });
    button.querySelector('.visually-hidden')!.textContent = `${
      button.title
    }: ${labels.join(', ')}`;
    button.addEventListener('click', () =>
      openTradeRates(tradeRates, transport)
    );

    // An Adjust trade rates window open across a change (of government, say) takes the rates' new limits (M2d).
    refreshTradeRates(tradeRates, this.#player);

    return button;
  }
}

export default PlayerDetails;
