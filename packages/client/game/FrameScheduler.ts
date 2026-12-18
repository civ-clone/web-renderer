// When work deferred to the next frame runs: `requestAnimationFrame` on the page, a fake in the tests, or whatever a
//  UI without a page of its own runs its frames with (#2176).

/** Schedules a callback for the next frame, and takes it back. */
export type FrameScheduler = {
  request(callback: () => void): number;
  cancel(handle: number): void;
};

/** The page's animation frames, looked up as each is asked for, so that importing this needs no page. */
export const animationFrames: FrameScheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

export default FrameScheduler;
