import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import { TellToLeave } from '@civ-clone/civ3/trespass/PlayerActions';
import { canTell } from '@civ-clone/civ3/trespass/lib/telling';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

/**
 * Who would be told to leave our land, and whether it would be an order and not only asking. By their id, as what the
 *  page is sent in place of another player has an id of its own, which the worker wouldn't know.
 */
export const telling = (): AdditionalData =>
  new AdditionalData(
    TellToLeave,
    'telling',
    (action: TellToLeave): { id: string; isOrder: boolean } => ({
      id: action.value().id(),
      isOrder:
        canTell(action.player(), action.value(), defaultGame) === 'order',
    })
  );

export default telling;
