/** A picture an extractor cut: its name, its size, and its pixels as RGBA. */
export type CutSprite = {
  name: string;
  width: number;
  height: number;
  data: ArrayLike<number>;
};

/**
 * `sprite` as a PNG, drawn on a canvas, which the browser encodes. `createImageData` rather than `new ImageData`, so
 *  the canvas alone is needed.
 */
export const spritePng = ({
  name,
  width,
  height,
  data,
}: CutSprite): Promise<Blob> => {
  const canvas = document.createElement('canvas');

  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');

  if (context === null) {
    return Promise.reject(new Error(`Could not draw ${name}.`));
  }

  const image = context.createImageData(width, height);

  image.data.set(data);
  context.putImageData(image, 0, 0);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob === null
          ? reject(new Error(`Could not encode ${name}.`))
          : resolve(blob),
      'image/png'
    )
  );
};

export default spritePng;
