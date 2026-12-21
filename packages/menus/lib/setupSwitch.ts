// Switching a setup to another game, or to the same game's other rules (#668, #1248), as both interfaces' setups do: a new
//  setup is opened for it, keeping what the player has chosen where the other game has it, and takes this one's place.

import GameSetup, { GameSetupPreset } from '@civ-clone/ui-client/lib/gameSetup';
import { RuleSwitch, focusRuleSwitch } from './ruleSetControls';
import { holdControls } from './setupControls';
import { switchSetupGame } from './pluginSets';

/** A setup's window, of either interface. */
export interface SetupWindow {
  element(): HTMLElement;
  close(): void;
}

/**
 * What the Rules section calls to switch `window`'s setup to the set named, with the add-ons ticked when it's a tick that
 *  switches it. `open` asks about the other game and shows its setup, with what it's given kept from this one.
 */
export const setupSwitch = (
  window: SetupWindow,
  setup: GameSetup,
  open: (
    kept: Partial<GameSetupPreset> & { pluginSet: string }
  ) => Promise<SetupWindow>,
  preset: GameSetupPreset
): ((pluginSet: string, focus: RuleSwitch, addOns?: string[]) => void) => {
  const switchTo = async (
    pluginSet: string,
    focus: RuleSwitch,
    addOns?: string[]
  ): Promise<void> => {
    // Once every rule set switched has been answered, for the rules to go with it as the player left them.
    await setup.settled();

    if (setup.closed) {
      return;
    }

    let opened: SetupWindow | null = null;

    await switchSetupGame(
      async (game, ticked) => {
        // Nothing opens for a setup closed meanwhile (#1248): while its rule sets are answered, or the other is asked.
        if (setup.closed) {
          return;
        }

        const next = await open({
          ...setup.carried(preset),
          // The add-ons as a tick has them (#1817), or else as the setup has them now: with either, those kept for
          //  another game, and the default add-ons cleared (#2298).
          ...(ticked === undefined
            ? {}
            : {
                addOns: setup.keptAddOns(preset, ticked),
                clearedAddOns: setup.keptClearedAddOns(preset, ticked),
              }),
          pluginSet: game,
        });

        if (setup.closed) {
          next.close();

          return;
        }

        opened = next;
      },
      setup.data.game!.id,
      pluginSet,
      () => window.close(),
      addOns
    );

    // The keyboard is put back on what it was switched with once this one has closed, which would otherwise give it to
    //  the new window.
    if (opened !== null) {
      focusRuleSwitch((opened as SetupWindow).element(), focus);
    }
  };

  return (pluginSet, focus, addOns) => {
    // One switch at a time: a second change, or a start, while one is on its way would reach a worker part way to
    //  another game.
    if (setup.switching) {
      return;
    }

    setup.switching = true;
    holdControls(window.element());

    void switchTo(pluginSet, focus, addOns);
  };
};

export default setupSwitch;
