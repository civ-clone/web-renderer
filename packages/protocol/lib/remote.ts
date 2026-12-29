// A player whose page is somewhere else (#162), as the worker and the host's page speak of one. The host's page has
//  the connection to that player's page, so everything between that page and its seat in the worker goes through the
//  host's page, inside the `remote` channel, marked with the seat it is for.

/** One message of a seat's own transport: what the page's transport would have posted. */
export type RemoteMessage = {
  channel: string;
  data?: unknown;
  id?: number;
};

/** From the worker: a message for the page that plays `seat`. */
export type RemoteOutbound = {
  seat: string;
  message: RemoteMessage;
};

/**
 * From the host's page: a message from the page that plays `seat`, or word of that page. `here` when it has
 * connected, or connected again, and wants the game as it stands; `gone` when its connection has closed.
 */
export type RemoteInbound =
  | { seat: string; message: unknown }
  // `copy`, the fingerprint of the copy of the game that page says it holds (#2128), which only ever says whether it
  //  is sent the game whole.
  | { seat: string; here: true; copy?: string }
  | { seat: string; gone: true };

/**
 * The option the host's page sets to say who is connected: as a game starts, each takes a computer's seat, and as a
 *  save is loaded, the seat the host gives them (#2128).
 */
export const REMOTE_SEATS = 'remoteSeats';
