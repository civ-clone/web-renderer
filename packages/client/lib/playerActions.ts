import { gameLacks } from './gameLacks';
import {
  CityBuild,
  PlayerAction,
  PlayerResearch,
} from '@civ-clone/ui-protocol/types';
import { Notice } from '../game/Notices';
import { Picture } from './shownLines';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { noticeText } from './noticeText';
import { PutOffer, offerText } from './offerText';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';

// The player's actions as the page places them (#166): which panel each goes to, in what order, and where it comes in
//  the Next Turn button's queue (#702), and what it's called. Read by `partitionActions` and `nextTurnQueue`, and drawn
//  by nothing here: what each does is `playerActionBehaviours`, and
//  what draws its orb is `playerActionComponents` in `@civ-clone/ui-hud/components/Actions`. Built in here, so whatever
//  reads it has the built-in ones without importing anything else.

export type PlayerActionPlacement = {
  /**
   * The end-turn area (`primary`), the panel beside it (`secondary`), or neither, as it is handled elsewhere: on the
   *  unit, or in the city screen (`elsewhere`). An action no entry names goes to `secondary`.
   */
  panel: 'primary' | 'secondary' | 'elsewhere';
  /** Its order in the end-turn area, lowest first, so the highest is last. */
  priority?: number;
  /** Its place in the Next Turn button's queue, lowest first: every one of the primary panel's has one, and no other. */
  queue?: number;
  /**
   * Whether its window opens, and the Next Turn button moves to it, when it's raised part-way through the player's
   *  turn: a question their own order asks, as a Great Prophet's enhancing does, rather than one waiting at the start
   *  of the turn. Only a queued action's.
   */
  opensWhenRaised?: boolean;
  /**
   * Whether, once opened from the Next Turn button, it leaves the queue for the rest of the turn, whether it was put
   *  right or not: one that doesn't hold up the turn, as civil disorder doesn't, which the player may leave for later.
   *  Only a queued action's. One the engine offers again for something else (another city, another unit) is a new item,
   *  and comes back.
   */
  leavesQueueOnceOpened?: boolean;
  /**
   * Whether the turn doesn't end by itself (the `autoEndOfTurn` option) while one raised since the player last ended a
   *  turn is still offered (#2088): one that isn't mandatory, but that their last order, or a rival's turn, may have
   *  brought up, with no chance to take it otherwise, as a promotion won with a last move is. They take it, and the
   *  turn ends, or end the turn themselves. One kept from an earlier turn never has it wait, nor one a loaded game had.
   *  Where one action can stand for several things to take (the levels a unit is owed), a function says how many, and
   *  it's raised again when there are more. `'offered'` for one that never outlasts the turn, so is never one kept: it
   *  holds however it came, in a loaded game too.
   */
  holdsAutoEndTurn?: boolean | 'offered' | ((action: PlayerAction) => number);
  /**
   * What the action is called, where that says what it's about (the city, the notice), as text rather than HTML.
   *  Without one, it's the translation `Actions.<name>.title` (`actionTitle`).
   */
  title?: (action: PlayerAction) => string;
  /** Its picture, for an interface that offers it as one, where nothing else draws it (#2184). */
  picture?: Picture;
  /**
   * What a game must have for it to be offered, by the name the worker says a game lacks it by (`gameLacks`): a
   *  revolution needs `governments`, more than one to rule by (#2353). Offered in any game where this isn't given.
   */
  needs?: string;
};

/** Whether `action` is one to offer in this game: not one about what the game has none of (#2353). */
export const offeredInThisGame = (action: { _: string }): boolean =>
  !gameLacks(playerActions.get(action._)?.needs);

/** Where the units awaiting orders come in the Next Turn button's queue: before the cities in disorder. */
export const unitsInQueue = 40;

const panels = ['primary', 'secondary', 'elsewhere'];

export const playerActions = new Registry<PlayerActionPlacement>(
  'player action',
  (
    {
      panel,
      priority,
      queue,
      opensWhenRaised,
      leavesQueueOnceOpened,
      holdsAutoEndTurn,
      title,
    },
    name
  ): void => {
    if (!panels.includes(panel)) {
      throw new TypeError(
        `${name}'s panel must be one of ${panels.join(', ')}, not ${String(
          panel
        )}.`
      );
    }

    [priority, queue].forEach((value) => {
      if (value !== undefined && !Number.isFinite(value)) {
        throw new TypeError(
          `${name}'s priority and queue must be numbers, not ${String(value)}.`
        );
      }
    });

    (
      [
        ['opensWhenRaised', opensWhenRaised, "open when it's raised"],
        [
          'leavesQueueOnceOpened',
          leavesQueueOnceOpened,
          'leave the queue once opened',
        ],
      ] as [string, unknown, string][]
    ).forEach(([key, value, does]) => {
      if (value === undefined) {
        return;
      }

      if (typeof value !== 'boolean') {
        throw new TypeError(
          `${name}'s ${key} must be true or false, not ${String(value)}.`
        );
      }

      if (panel !== 'primary') {
        throw new TypeError(
          `${name} can't ${does}: only the primary panel's actions are queued.`
        );
      }
    });

    if (
      holdsAutoEndTurn !== undefined &&
      typeof holdsAutoEndTurn !== 'boolean' &&
      holdsAutoEndTurn !== 'offered' &&
      typeof holdsAutoEndTurn !== 'function'
    ) {
      throw new TypeError(
        `${name}'s holdsAutoEndTurn must be true, false, 'offered' or a function, not ${String(
          holdsAutoEndTurn
        )}.`
      );
    }

    if (title !== undefined && typeof title !== 'function') {
      throw new TypeError(
        `${name}'s title must be a function, not ${String(title)}.`
      );
    }

    // The primary panel's actions are reached under the new interface only through the Next Turn button's queue.
    if ((queue !== undefined) !== (panel === 'primary')) {
      throw new TypeError(
        panel === 'primary'
          ? `${name} must have a place in the Next Turn queue, as the primary panel's actions are reached through it.`
          : `${name} can't be queued: only the primary panel's actions are.`
      );
    }
  }
);

(
  [
    // The questions the engine is waiting on, then the units, then the standing notices, then End turn, which the
    //  engine offers only once nothing it must have is left.
    ['ChooseGovernment', { panel: 'primary', priority: 90, queue: 10 }],
    [
      'ChooseResearch',
      {
        panel: 'primary',
        priority: 80,
        queue: 20,
        // Another choice for each advance learnt, as one can be given the moment it's chosen (Philosophy's free one,
        //  Darwin's Voyage's): the next is then owed at once, and the action never goes.
        holdsAutoEndTurn: ({ value }) =>
          1 + ((value as PlayerResearch | undefined)?.complete?.length ?? 0),
      },
    ],
    [
      'CityBuild',
      {
        panel: 'primary',
        priority: 60,
        queue: 30,
        title: ({ value }) =>
          plainText('Actions.CityBuild.title', {
            city: (value as CityBuild).city,
          }),
      },
    ],
    [
      'CivilDisorder',
      {
        panel: 'primary',
        priority: 10,
        queue: 50,
        leavesQueueOnceOpened: true,
        title: ({ value }) =>
          plainText('Actions.CivilDisorder.title', {
            city: value,
          }),
      },
    ],
    [
      'Notice',
      {
        panel: 'primary',
        priority: 5,
        queue: 60,
        leavesQueueOnceOpened: true,
        title: ({ value }) =>
          noticeText((value as unknown as Notice).notification, 'title', true),
      },
    ],
    [
      'AnswerOffer',
      {
        // Another person's offer (#1835): it can be left for later, and lapses with the turn.
        panel: 'primary',
        priority: 7,
        queue: 65,
        leavesQueueOnceOpened: true,
        holdsAutoEndTurn: 'offered',
        title: ({ value }) => offerText(value as unknown as PutOffer),
      },
    ],
    ['EndTurn', { panel: 'primary', priority: 100, queue: 70 }],
    ['AdjustTradeRates', { panel: 'secondary' }],
    ['LaunchSpaceship', { panel: 'secondary' }],
    ['Revolution', { panel: 'secondary', needs: 'governments' }],
    ['ActiveUnit', { panel: 'elsewhere' }],
    ['ChangeProduction', { panel: 'elsewhere' }],
    ['ChangeSpecialist', { panel: 'elsewhere' }],
    ['ChangeWorkedTile', { panel: 'elsewhere' }],
    ['CompleteProduction', { panel: 'elsewhere' }],
    ['InactiveUnit', { panel: 'elsewhere' }],
    ['SellImprovement', { panel: 'elsewhere' }],
  ] as [string, PlayerActionPlacement][]
).forEach(([name, placement]) => playerActions.register(name, placement));

/**
 * What one of the player's actions is called, as text: for a text node or an attribute set by the page, never in HTML,
 *  as a city's name is the player's own. A title that fails is logged, and the action called by its name's.
 */
export const actionTitle = (action: PlayerAction): string => {
  const title = playerActions.get(action._)?.title;

  if (title !== undefined) {
    try {
      return title(action);
    } catch (error) {
      console.error(`The ${action._} action's title failed:`, error);
    }
  }

  return t(`Actions.${action._}.title`);
};

export default playerActions;
