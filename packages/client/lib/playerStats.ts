import { Picture } from './shownLines';
import { Player } from '@civ-clone/ui-protocol/types';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import Transport from '../Transport';
import { empireYield } from './playerYields';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';

// The empire's stats, beside the leader's name (#166): which there are, in what order, and what a plugin's says. Drawn
//  by nothing here.

/** What a player's stat is worked out from: the player, and the transport to the worker, if there is one. */
export type PlayerStatContext = {
  player: Player;
  transport: Transport | null;
};

/** One figure, as text in the player's language: `Faith`, `6,689`, `+50 / turn`. */
export type PlayerStatFigure = {
  label: string;
  value: string;
  /** After the value, and less than it. */
  detail?: string;
  /** Whether the detail is good or bad news. */
  tone?: 'positive' | 'negative' | null;
  picture?: Picture;
  /** What it's made up of, for the player who asks. */
  breakdown?: { rows: [string, string][]; total?: [string, string] };
  /** What choosing it does, where it does something. */
  activate?: () => void;
};

/**
 * One of the empire's stats, in `order`, lowest first. A game's plugin says what its own is (`figure`), or nothing for
 *  a player it has nothing to show for, and the interface draws it; or it draws its own (`pill`), as an element of a
 *  DOM page's. The built-in ones (research 10, age 20, warming 30, treasury 40, government 50, trade rates 60) only
 *  take their place from here.
 */
export type PlayerStat = {
  order: number;
  figure?: (context: PlayerStatContext) => PlayerStatFigure | null;
  pill?: (context: PlayerStatContext) => object | null;
};

const builtIn = [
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
    const { order, figure, pill } = (stat ?? {}) as Partial<PlayerStat>;

    if (!Number.isFinite(order)) {
      throw new TypeError(`${id}'s order must be a number.`);
    }

    [figure, pill].forEach((shows) => {
      if (shows !== undefined && typeof shows !== 'function') {
        throw new TypeError(`${id}'s figure or pill must be a function.`);
      }
    });

    // Only the built-in ones have neither.
    if (
      figure === undefined && pill === undefined
        ? !builtIn.includes(id)
        : figure !== undefined && pill !== undefined
    ) {
      throw new TypeError(`${id} must have a figure or a pill, and not both.`);
    }
  }
);

builtIn.forEach((id, index) =>
  playerStats.register(id, { order: (index + 1) * 10 })
);

/**
 * What the empire makes of a yield (a game's plugin's `Faith`, say, #1820), for `playerStats`' `figure`:
 *  `scope.register(playerStats, 'faith', { order: 45, figure: yieldFigure('Faith') })`.
 *
 * Given `stored`, what the player has of it (a store the plugin sends with the player, say), that's the value, as the
 *  treasury's is its gold, with what's made a turn, signed, as its detail (#1981):
 *  `yieldFigure('Faith', (player) => player.faith)`. A player `stored` gives no number for has what's made alone.
 */
export const yieldFigure =
  (yieldName: string, stored?: (player: Player) => unknown) =>
  ({ player }: Pick<PlayerStatContext, 'player'>): PlayerStatFigure => {
    const perTurn = empireYield(player, yieldName),
      store = stored?.(player);

    return {
      label: t(`${yieldName}.name`, { defaultValue: yieldName, ns: 'yield' }),
      ...(typeof store === 'number' && Number.isFinite(store)
        ? {
            value: plainText('PlayerDetails.Yield.value', { value: store }),
            detail: plainText('PlayerDetails.Yield.detail', { perTurn }),
          }
        : { value: plainText('Progress.per-turn', { count: perTurn }) }),
      tone: perTurn < 0 ? 'negative' : perTurn > 0 ? 'positive' : null,
      picture: { yield: yieldName },
    };
  };

export default playerStats;
