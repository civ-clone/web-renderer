// What each canvas is asked to draw, kept, as node has no canvas of its own: every canvas made has a context that
//  notes each call, and reads back as clear pixels, until it's stopped. `./dom` must have been imported.

export type DrawnCall = [method: string, args: unknown[]];

export const recordDrawing = () => {
  const drawnOn = new WeakMap<object, DrawnCall[]>(),
    prototype = Object.getPrototypeOf(document.createElement('canvas')),
    { getContext } = prototype,
    contexts = new WeakMap<object, unknown>();

  prototype.getContext = function (this: HTMLCanvasElement): unknown {
    if (!contexts.has(this)) {
      const calls: DrawnCall[] = [];

      drawnOn.set(this, calls);
      contexts.set(
        this,
        new Proxy(
          {},
          {
            get:
              (_, method: string) =>
              (...args: unknown[]): unknown => {
                calls.push([method, args]);

                return method === 'getImageData'
                  ? {
                      data: new Uint8ClampedArray(
                        (args[2] as number) * (args[3] as number) * 4
                      ),
                      width: args[2],
                      height: args[3],
                    }
                  : undefined;
              },
            set: (): boolean => true,
          }
        )
      );
    }

    return contexts.get(this);
  };

  return {
    /** What `canvas` has been asked to draw, in order. */
    on: (canvas: object): DrawnCall[] => drawnOn.get(canvas) ?? [],
    stop: (): void => {
      prototype.getContext = getContext;
    },
  };
};

export default recordDrawing;
