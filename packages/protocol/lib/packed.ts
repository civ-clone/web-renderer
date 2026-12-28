// Text made small to send between pages (#2128): gzipped, and then as base64, since what carries it carries text. A
//  late game's save is tens of megabytes as text and half a megabyte packed.
//
// Read from `globalThis`: the worker, a page and Node (for the suites) each have these, and the TypeScript this builds
//  with has no type for the streams yet.

type Streams = {
  CompressionStream?: new (format: 'gzip') => TransformStream<
    Uint8Array,
    Uint8Array
  >;
  DecompressionStream?: new (format: 'gzip') => TransformStream<
    Uint8Array,
    Uint8Array
  >;
};

const streams = (): Streams => globalThis as Streams,
  // In pieces: a call can only be given so many arguments.
  PIECE = 0x8000;

/** Whether text can be packed here. Where it can't, nothing is sent packed: unpacked, it is too much to send. */
export const canPack = (): boolean =>
  streams().CompressionStream !== undefined &&
  streams().DecompressionStream !== undefined;

export const pack = async (text: string): Promise<string> => {
  const Compression = streams().CompressionStream;

  if (Compression === undefined) {
    throw new Error('Nothing here packs text.');
  }

  const bytes = new Uint8Array(
      await new Response(
        new Blob([text]).stream().pipeThrough(new Compression('gzip'))
      ).arrayBuffer()
    ),
    pieces: string[] = [];

  for (let index = 0; index < bytes.length; index += PIECE) {
    pieces.push(String.fromCharCode(...bytes.subarray(index, index + PIECE)));
  }

  return btoa(pieces.join(''));
};

/**
 * `packed` as the text it was. Throws where it isn't packed text, or is of more than `most` characters unpacked: what
 * is sent small can be made to unpack to a great deal.
 */
export const unpack = async (
  packed: string,
  most: number = 256 * 1024 * 1024
): Promise<string> => {
  const Decompression = streams().DecompressionStream;

  if (Decompression === undefined) {
    throw new Error('Nothing here unpacks text.');
  }

  const binary = atob(packed),
    bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }

  const reader = new Blob([bytes])
      .stream()
      .pipeThrough(new Decompression('gzip'))
      .getReader(),
    decoder = new TextDecoder(),
    pieces: string[] = [];
  let length = 0;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    const piece = decoder.decode(value, { stream: true });

    length += piece.length;

    if (length > most) {
      await reader.cancel();

      throw new Error('What was sent packed is too much to unpack.');
    }

    pieces.push(piece);
  }

  pieces.push(decoder.decode());

  return pieces.join('');
};
