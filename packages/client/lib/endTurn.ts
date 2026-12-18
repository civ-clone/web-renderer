import Emitter from './Emitter';
import Transport from '../Transport';

const ending = new Emitter(),
  ended = new Emitter();

/**
 * Tells `listener` just before End Turn is sent, by the player or automatically, so whatever is still open can settle
 *  first: the trade rates window sends what it holds, ahead of End Turn, rather than after the turn has gone (#1058).
 *  Returns what stops it.
 */
export const onBeforeEndTurn = (listener: () => void): (() => void) =>
  ending.on(listener);

/**
 * Tells `listener` once End Turn has been sent for the player, by whichever way they asked, and before the game has
 *  answered it: for anything that lasts "until the end of the turn" (`Notices`). Auto end-turn isn't told: a turn that
 *  ends without being played would clear a notice before it was ever seen. Returns what stops it.
 */
export const onEndTurn = (listener: () => void): (() => void) =>
  ended.on(listener);

/** Says End Turn is about to be sent: for what sends one without `endTurn`, as auto end-turn does. */
export const beforeEndTurn = (): void => ending.emit();

/** Ends the player's turn: every way they do it goes through here. */
export const endTurn = (transport: Pick<Transport, 'send'>): void => {
  beforeEndTurn();

  transport.send('action', {
    name: 'EndTurn',
  });

  ended.emit();
};

export default endTurn;
