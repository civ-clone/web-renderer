// A `createImageBitmap` for node, which has none: a PNG really read (`tools/lib/png`), so that a suite can tell a
//  picture that loads from one that doesn't. What it gives has the picture's size and its pixels; it can't be drawn.
//  Only 8-bit RGBA PNGs are read, which is what our packs and plugins are drawn as: any other is refused.
const { readPng } = require('../../../tools/lib/png') as {
  readPng: (buffer: Buffer, name: string) => DecodedPng;
};

export interface DecodedPng {
  width: number;
  height: number;
  data: Uint8Array;
}

Object.assign(globalThis, {
  createImageBitmap: async (blob: Blob): Promise<unknown> => ({
    ...readPng(Buffer.from(await blob.arrayBuffer()), 'The picture'),
    close: (): void => {},
  }),
});
