// Why a server lets somebody go (#165), as it closes their connection: a code of its own for each, which the page says
//  in words. After any of these the page doesn't try again by itself, as the answer would be the same.

export const REFUSALS = {
  /** There is no such game here, or no longer. */
  'no-room': 4001,
  /** Everybody the game is for has joined it. */
  full: 4002,
  /** As many games are being played here as the server has room for. */
  busy: 4003,
  /** The page and the server are different versions of the game. */
  version: 4004,
  /** Nobody has done anything for a long time: the game is saved, and put away. */
  idle: 4005,
  /** The same player has opened the game somewhere else. */
  elsewhere: 4006,
  /** The game stopped working. */
  broken: 4007,
  /** Their civilization was destroyed, and the game has been put back since without them. */
  out: 4008,
} as const;

export type Refusal = keyof typeof REFUSALS;

export const refusalOf = (code: number): Refusal | null =>
  (Object.keys(REFUSALS) as Refusal[]).find(
    (refusal) => REFUSALS[refusal] === code
  ) ?? null;

/** A server's answer that it won't have this page. */
export class Refused extends Error {
  readonly refusal: Refusal;

  constructor(refusal: Refusal) {
    super(`The server closed the connection: ${refusal}.`);

    this.name = 'Refused';
    this.refusal = refusal;
  }
}

/** Why `error` came about, where it is a server's answer. By its field, as the connecting code is a script apart. */
export const refusalIn = (error: unknown): Refusal | null => {
  const refusal = (error as { refusal?: unknown } | null)?.refusal;

  return typeof refusal === 'string' &&
    Object.prototype.hasOwnProperty.call(REFUSALS, refusal)
    ? (refusal as Refusal)
    : null;
};
