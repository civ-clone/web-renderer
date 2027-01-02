import { offeredInThisGame } from '@civ-clone/ui-client/lib/playerActions';
import {
  Player,
  PlayerGovernment,
  PlayerTradeRates,
} from '@civ-clone/ui-protocol/types';
import { Element, s } from '@dom111/element';
import Transport from '@civ-clone/ui-client/Transport';
import { confirmRevolution } from '@civ-clone/ui-client/lib/builtInActions/revolution';
import { titledLeader } from '@civ-clone/ui-client/lib/relations';
import {
  openTradeRates,
  refreshTradeRates,
  tradeRatesKey,
} from '@civ-clone/ui-client/lib/tradeRates';
import { empireTotals } from '@civ-clone/ui-client/lib/empireTotals';
import { rateClasses, ratePosition } from '../lib/empire';
import { researchingName } from '@civ-clone/ui-client/lib/advances';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import {
  spriteIcon,
  turnsText,
  yieldIcon,
} from '@civ-clone/ui-city/components/lib/cityYields';
import progressBar from '@civ-clone/ui-component-progress-bar/ProgressBar';
import statPill, {
  StatPillTone,
} from '@civ-clone/ui-component-stat-pill/StatPill';
import tooltip from '@civ-clone/ui-component-tooltip/Tooltip';
import playerStats, {
  PlayerStat,
  PlayerStatContext,
  PlayerStatFigure,
  yieldFigure,
} from '@civ-clone/ui-client/lib/playerStats';
import { drawPicture } from '@civ-clone/ui-city/components/lib/drawnLines';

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
      ? plainText('PlayerDetails.opens', {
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

// A plugin's stat drawn as the built-in ones are: a pill, with its breakdown as its tooltip.
const figurePill = (
  id: string,
  className: string,
  { activate, breakdown, picture, value, ...figure }: PlayerStatFigure
): HTMLElement => {
  if (typeof figure.label !== 'string' || typeof value !== 'string') {
    throw new TypeError('Its label and value must be text.');
  }

  const pill = statPill({
    ...figure,
    className,
    value,
    before: picture === undefined ? [] : [drawPicture(picture)],
    onClick: activate ?? null,
  });

  return breakdown === undefined
    ? pill
    : tooltip(pill, () => ({ title: figure.label, ...breakdown }), {
        key: `player-stat:${id}`,
      });
};

/**
 * A yield's stat (`yieldFigure`) as a pill, for `playerStats`' `pill`: from before a stat could be data (#2184), and
 *  kept for the plugins that use it.
 */
export const yieldStatPill = (
  yieldName: string,
  stored?: (player: Player) => unknown
): ((context: PlayerStatContext) => HTMLElement | null) => {
  const figure = yieldFigure(yieldName, stored);

  return (context) => figurePill(yieldName, 'yield-stat', figure(context));
};

// Where plugins have imported them from.
export { playerStats };
export type { PlayerStat, PlayerStatContext };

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

    const { actions, civilization, government, treasuries, research } =
        this.#player,
      [goldTreasury] = treasuries.filter(
        (treasury) => treasury.yield._ === 'Gold'
      );

    const {
        anarchy,
        gold: totalGold,
        goldElsewhere,
        goldFromCities,
        goldStopped,
        research: totalResearch,
        researchContext,
        researchTurns,
      } = empireTotals(this.#player),
      heading = s('<h3 class="nation"></h3>');

    heading.textContent = plainText('PlayerDetails.header', {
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
      plainText('PlayerDetails.Treasury.title'),
      this.#reports.trade,
      // Every player keeps a treasury of gold.
      plainText('PlayerDetails.Treasury.value', { value: goldTreasury!.value }),
      plainText('PlayerDetails.Treasury.detail', {
        perTurn: totalGold,
        context: goldStopped ? 'anarchy' : undefined,
      }),
      goldStopped
        ? null
        : totalGold < 0
        ? 'negative'
        : totalGold > 0
        ? 'positive'
        : null,
      yieldIcon('Gold')
    );

    // What the cities bring in and what their improvements cost, as the treasury counts them (#742), and what's left.
    tooltip(
      gold,
      () => {
        const { income, upkeep } = goldFromCities;

        return {
          title: plainText('PlayerDetails.Treasury.title'),
          rows: [
            [
              plainText('PlayerDetails.Treasury.Breakdown.treasury'),
              plainText('PlayerDetails.Treasury.value', {
                value: goldTreasury!.value,
              }),
            ],
            [
              plainText('PlayerDetails.Treasury.Breakdown.income'),
              plainText('Progress.per-turn', { count: income }),
            ],
            [
              plainText('PlayerDetails.Treasury.Breakdown.upkeep'),
              plainText('Progress.per-turn', { count: upkeep }),
            ],
            // What agreements come to, say, where a plugin has them, named as the plugin names its part.
            ...goldElsewhere.map(({ source, perTurn }): [string, string] => [
              plainText(`PlayerDetails.Treasury.Breakdown.${source}`, {
                defaultValue: source,
              }),
              plainText('City.Progress.per-turn', { count: perTurn }),
            ]),
          ],
          total: [
            plainText('PlayerDetails.Treasury.Breakdown.net'),
            plainText('City.Progress.per-turn', { count: totalGold }),
          ],
        };
      },
      { key: 'treasury' }
    );

    const researching = reportStat(
      'research',
      plainText('PlayerDetails.Researching.title'),
      this.#reports.science,
      plainText('PlayerDetails.Researching.value', {
        researching: researchingName(research),
        context: research.researching ? 'researching' : 'notresearching',
      }),
      plainText('PlayerDetails.Researching.detail', {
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
          label: plainText('PlayerDetails.Researching.progress', {
            progress: research.progress.value,
            cost: research.cost.value,
            perTurn: totalResearch,
          }),
        })
      );

      tooltip(
        researching,
        () => ({
          title: plainText('PlayerDetails.Researching.value', {
            researching: researchingName(research),
            context: 'researching',
          }),
          rows: [
            [
              plainText('PlayerDetails.Researching.Breakdown.progress'),
              plainText('Progress.data', {
                progress: research.progress.value,
                total: research.cost.value,
              }),
            ],
            [
              plainText('PlayerDetails.Researching.Breakdown.per-turn'),
              plainText('Progress.per-turn', { count: totalResearch }),
            ],
          ],
          total: [
            plainText('PlayerDetails.Researching.Breakdown.turns'),
            turnsText(researchTurns),
          ],
        }),
        { key: 'research' }
      );
    }

    const revolution = actions.find(
        (action) => action._ === 'Revolution' && offeredInThisGame(action)
      ),
      transport = this.#transport,
      governmentName =
        government === null
          ? null
          : plainText('PlayerDetails.Government.body', {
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
      //  None under rules that have no governments (Civ4's).
      governmentStat =
        governmentName === null
          ? null
          : statPill({
              className: 'government',
              label:
                revolution && transport
                  ? plainText('PlayerDetails.Government.revolution', {
                      title: plainText('PlayerDetails.Government.title'),
                    })
                  : plainText('PlayerDetails.Government.title'),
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

    // Nothing to say of research where there is none: a game with no advance in it, as a battle is.
    const noAdvances =
        !research.researching &&
        research.available?.length === 0 &&
        research.complete?.length === 0,
      builtIn = new Map<string, HTMLElement | null>([
        ['research', noAdvances ? null : researching],
      ]);

    // The age the civilization is in, under rules with ages (#1076).
    if (research.age) {
      builtIn.set(
        'age',
        statPill({
          className: 'age',
          label: plainText('PlayerDetails.Age.title'),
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
          label: plainText('PlayerDetails.Warming.title'),
          value: plainText('PlayerDetails.Warming.value', {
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
      .forEach(([id, { figure, pill }]) => {
        let element: object | null | undefined = builtIn.get(id);

        if (figure !== undefined || pill !== undefined) {
          const context = { player: this.#player, transport };

          try {
            if (figure !== undefined) {
              const shown = figure(context);

              element =
                shown === null ? null : figurePill(id, 'plugin-stat', shown);
            } else {
              element = pill!(context);
            }

            if (element !== null && !(element instanceof HTMLElement)) {
              throw new TypeError(`${String(element)} is no element.`);
            }
          } catch (error) {
            console.error(`The ${id} stat couldn't be drawn:`, error);

            element = null;
          }
        }

        if (element instanceof HTMLElement) {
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
            label = plainText('PlayerDetails.TradeRates.rate', {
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
    button.title = plainText('PlayerDetails.TradeRates.title', {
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
