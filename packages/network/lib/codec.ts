// How a message becomes text and comes back as it went (#162). What the worker sends a page goes by structured clone,
//  which keeps what JSON drops or changes: a key whose value is `undefined`, `NaN`, the infinities, a zero that is negative. The game's data
//  has those (a patch that sets something to `undefined` is not one that leaves it alone), so each goes as a stand-in
//  and is put back at the far end.

const MARK = '\u0000',
  STAND_INS: [string, unknown][] = [
    ['u', undefined],
    ['n', NaN],
    ['+', Infinity],
    ['-', -Infinity],
    ['z', -0],
  ],
  standIn = (value: unknown): unknown => {
    const found = STAND_INS.find(([, original]) => Object.is(original, value));

    return found === undefined ? value : { [MARK]: found[0] };
  },
  isStandIn = (value: unknown): value is { [MARK]: string } =>
    typeof value === 'object' &&
    value !== null &&
    MARK in value &&
    Object.keys(value).length === 1,
  // In place: what was parsed is nobody else's.
  restore = (value: unknown): unknown => {
    if (isStandIn(value)) {
      return STAND_INS.find(([name]) => name === value[MARK])?.[1];
    }

    if (typeof value === 'object' && value !== null) {
      const holder = value as { [key: string]: unknown };

      Object.keys(holder).forEach((key) => {
        const held = holder[key];

        if (typeof held === 'object' && held !== null) {
          holder[key] = restore(held);
        }
      });
    }

    return value;
  };

const encoder = new TextEncoder(),
  decoder = new TextDecoder();

export const toText = (message: unknown): string =>
  JSON.stringify(message, (key, value) => standIn(value)) ??
  JSON.stringify(standIn(undefined));

export const fromText = (text: string): unknown => restore(JSON.parse(text));

/** For a connection that carries bytes. */
export const codec = {
  encode: (message: unknown): Uint8Array => encoder.encode(toText(message)),
  decode: (bytes: Uint8Array): unknown => fromText(decoder.decode(bytes)),
};

export default codec;
