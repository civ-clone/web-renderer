import { FrameScheduler, animationFrames } from './FrameScheduler';

// When a game's display work runs (#2176), whatever draws it: at most once an animation frame however many updates ask
//  for it, as the display reads only the latest data; at once where what follows must find it drawn, as a turn starting
//  is, whose messages open over the new turn rather than the last; and never again once the game is taken down, so a
//  window of its own closing afterwards can't draw a game that has gone.
//
// What the display work is, and the order its parts run in, is the caller's: `render` is told whether it's the first.

export class RenderPump {
  #disposed: boolean = false;
  #first: boolean = true;
  // The frame a render is waiting for, if any.
  #frame: number | null = null;
  #frames: FrameScheduler;
  #render: (first: boolean) => void;

  constructor(
    render: (first: boolean) => void,
    frames: FrameScheduler = animationFrames
  ) {
    this.#render = render;
    this.#frames = frames;
  }

  /** Asks for a render next frame, unless one is waiting for it already. */
  schedule(): void {
    if (this.#disposed || this.#frame !== null) {
      return;
    }

    this.#frame = this.#frames.request((): void => {
      this.#frame = null;

      this.#run();
    });
  }

  /** Renders now, in place of any waiting for its frame. */
  now(): void {
    this.#cancel();

    if (!this.#disposed) {
      this.#run();
    }
  }

  /** Whether a render is waiting for its frame. */
  pending(): boolean {
    return this.#frame !== null;
  }

  /** Drops a render waiting for its frame, and refuses any asked for after. */
  dispose(): void {
    this.#disposed = true;

    this.#cancel();
  }

  #cancel(): void {
    if (this.#frame !== null) {
      this.#frames.cancel(this.#frame);

      this.#frame = null;
    }
  }

  #run(): void {
    const first = this.#first;

    this.#first = false;

    this.#render(first);
  }
}

export default RenderPump;
