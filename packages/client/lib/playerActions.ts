import { Registry } from '@civ-clone/ui-platform/lib/registry';

// The player's actions as the page places them (#166): which panel each goes to, in what order, and where it comes in
//  the Next Turn button's queue (#702). Pure data, read by `partitionActions` and `nextTurnQueue`; what draws each is
//  the HUD's (`playerActionComponents` in `@civ-clone/ui-hud/components/Actions`). Built in here, so whatever reads it
//  has the built-in ones without importing anything else.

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
};

/** Where the units awaiting orders come in the Next Turn button's queue: before the cities in disorder. */
export const unitsInQueue = 40;

const panels = ['primary', 'secondary', 'elsewhere'];

export const playerActions = new Registry<PlayerActionPlacement>(
  'player action',
  ({ panel, priority, queue, opensWhenRaised }, name): void => {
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

    if (opensWhenRaised !== undefined) {
      if (typeof opensWhenRaised !== 'boolean') {
        throw new TypeError(
          `${name}'s opensWhenRaised must be true or false, not ${String(
            opensWhenRaised
          )}.`
        );
      }

      if (panel !== 'primary') {
        throw new TypeError(
          `${name} can't open when it's raised: only the primary panel's actions are queued.`
        );
      }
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
    ['ChooseResearch', { panel: 'primary', priority: 80, queue: 20 }],
    ['CityBuild', { panel: 'primary', priority: 60, queue: 30 }],
    ['CivilDisorder', { panel: 'primary', priority: 10, queue: 50 }],
    ['Notice', { panel: 'primary', priority: 5, queue: 60 }],
    ['EndTurn', { panel: 'primary', priority: 100, queue: 70 }],
    ['AdjustTradeRates', { panel: 'secondary' }],
    ['LaunchSpaceship', { panel: 'secondary' }],
    ['Revolution', { panel: 'secondary' }],
    ['ActiveUnit', { panel: 'elsewhere' }],
    ['ChangeProduction', { panel: 'elsewhere' }],
    ['ChangeSpecialist', { panel: 'elsewhere' }],
    ['ChangeWorkedTile', { panel: 'elsewhere' }],
    ['CompleteProduction', { panel: 'elsewhere' }],
    ['InactiveUnit', { panel: 'elsewhere' }],
    ['SellImprovement', { panel: 'elsewhere' }],
  ] as [string, PlayerActionPlacement][]
).forEach(([name, placement]) => playerActions.register(name, placement));

export default playerActions;
