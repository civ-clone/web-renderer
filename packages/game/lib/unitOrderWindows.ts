import chooseDistantTarget, {
  PickTile,
} from '@civ-clone/ui-client/lib/distantOrders';
import {
  chooseUnitAction,
  openArrivalWindow,
  performWithPrompts,
} from '@civ-clone/ui-client/lib/unitActionPrompts';
import { provideOpenWindows } from '@civ-clone/ui-client/lib/carriedOrder';
import { tell } from '@civ-clone/ui-client/lib/messages';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import UnitOrderPrompts from '@civ-clone/ui-client/game/UnitOrderPrompts';
import chooseNeighbourTarget from '@civ-clone/ui-client/lib/neighbourOrders';
import { cityNameText } from '@civ-clone/ui-client/components/lib/city';

// What this page asks the player about a unit's orders (#2178), in its windows and on its map.

const modalOpen = (): boolean =>
  document.querySelector('dialog.window.modal[open]') !== null;

export const unitOrderWindows = ({
  endPickTile = (): void => {},
  pickTile = null,
}: {
  // Lets the player click a tile on the map for a long-range order (M2b), and gives that up: the map's
  //  (`MapRenderer#pickTile`), where there is one.
  endPickTile?: () => void;
  pickTile?: PickTile | null;
} = {}): UnitOrderPrompts => {
  provideOpenWindows(() =>
    Array.from(document.querySelectorAll('dialog.window'))
  );

  return {
    mustAnswerFirst: modalOpen,
    keysTaken: () =>
      modalOpen() || Boolean(document.activeElement?.closest('dialog.window')),
    confirm: (unit, action, offered, perform) =>
      performWithPrompts(unit, action, offered, perform),
    choose: chooseUnitAction,
    chooseDistant: (unit, name, tiles, perform): void => {
      chooseDistantTarget(unit, name, tiles, pickTile, perform);
    },
    chooseNeighbour: (unit, name, perform): void => {
      chooseNeighbourTarget(unit, name, perform);
    },
    endChoosing: endPickTile,
    offerArrival: (unit, offered, perform, closed): boolean => {
      const arrival = openArrivalWindow(unit, offered, perform, {
        halted: true,
      });

      arrival?.on('close', closed);

      return arrival !== null;
    },
    joinRefused: ({ reason, ...details }, city): void => {
      tell({
        title: plainText(`JoinCity.${reason}.title`),
        text: plainText(`JoinCity.${reason}.body`, {
          ...details,
          city: city ? cityNameText(city) : '',
        }),
      });
    },
  };
};

export default unitOrderWindows;
