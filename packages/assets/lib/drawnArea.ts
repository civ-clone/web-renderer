import { imageSize } from './imageSize';

// The part of a picture that has anything drawn in it, as [left, top, width, height]: a Civ1 unit is 15 pixels of
//  drawing in a 16 pixel square, its empty column and row on the right and at the bottom, so centring the square
//  leaves the unit up and to the left. Kept per picture, as the pictures are shared and never change.
const drawnAreas = new WeakMap<object, [number, number, number, number]>();

export const drawnArea = (
  image: CanvasImageSource
): [number, number, number, number] => {
  const [width, height] = imageSize(image),
    known = drawnAreas.get(image);

  if (known) {
    return known;
  }

  let area: [number, number, number, number] = [0, 0, width, height];

  try {
    const canvas = document.createElement('canvas'),
      context = canvas.getContext('2d');

    if (context) {
      canvas.width = width;
      canvas.height = height;
      context.drawImage(image, 0, 0);

      const { data } = context.getImageData(0, 0, width, height);
      let left = width,
        right = -1,
        top = height,
        bottom = -1;

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3]! > 0) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        }
      }

      if (right >= left) {
        area = [left, top, right - left + 1, bottom - top + 1];
      }
    }
  } catch {
    // A picture that can't be read is centred by its size.
  }

  drawnAreas.set(image, area);

  return area;
};

export default drawnArea;
