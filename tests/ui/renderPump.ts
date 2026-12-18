// When a game's display work runs (#2176): `RenderPump` asks for one frame however many times it's asked before that
//  frame comes, runs the render once the frame does, and tells it whether it's the first; renders at once, in place of
//  one waiting, when asked to; and once disposed drops the one waiting and refuses any more, by frame or at once. No
//  page: the frames are the test's.

import RenderPump from '@civ-clone/ui-client/game/RenderPump';
import { FrameScheduler } from '@civ-clone/ui-client/game/FrameScheduler';

const failures: string[] = [];
let checks = 0,
  finished = false;

const check = (description: string, passed: boolean): void => {
  checks++;

  if (!passed) {
    failures.push(description);
  }
};

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL render-pump: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

// Frames run only when the test says so.
class TestFrames implements FrameScheduler {
  #next = 1;
  #pending = new Map<number, () => void>();
  requested = 0;
  cancelled = 0;

  request(callback: () => void): number {
    const handle = this.#next++;

    this.#pending.set(handle, callback);
    this.requested++;

    return handle;
  }

  cancel(handle: number): void {
    if (this.#pending.delete(handle)) {
      this.cancelled++;
    }
  }

  pending(): number {
    return this.#pending.size;
  }

  run(): void {
    const callbacks = [...this.#pending.values()];

    this.#pending.clear();

    callbacks.forEach((callback) => callback());
  }
}

const setup = () => {
  const frames = new TestFrames(),
    renders: boolean[] = [],
    pump = new RenderPump((first) => renders.push(first), frames);

  return { frames, pump, renders };
};

// Asked for many times before its frame: one frame, one render.
{
  const { frames, pump, renders } = setup();

  pump.schedule();
  pump.schedule();
  pump.schedule();

  check('one frame is asked for however often', frames.requested === 1);
  check('nothing is rendered before the frame', renders.length === 0);
  check('a render is pending', pump.pending());

  frames.run();

  check('the frame renders once', renders.length === 1);
  check('the first render is told it is', renders[0] === true);
  check('nothing is pending after it', !pump.pending());

  pump.schedule();
  frames.run();

  check('the next frame renders again', renders.length === 2);
  check('a later render is not the first', renders[1] === false);
}

// At once: in place of the one waiting.
{
  const { frames, pump, renders } = setup();

  pump.schedule();
  pump.now();

  check('now renders at once', renders.length === 1);
  check('now gives up the frame waiting', frames.cancelled === 1);
  check('nothing is pending after now', !pump.pending());

  frames.run();

  check('the frame given up renders nothing', renders.length === 1);

  pump.now();

  check('now with nothing waiting renders too', renders.length === 2);
  check('only the first is the first', renders.join() === 'true,false');
}

// Disposed: the one waiting is dropped, and nothing more is drawn.
{
  const { frames, pump, renders } = setup();

  pump.schedule();
  pump.dispose();

  check('dispose gives up the frame waiting', frames.cancelled === 1);

  frames.run();
  pump.schedule();
  pump.now();

  check('nothing is drawn once disposed', renders.length === 0);
  check('no frame is asked for once disposed', frames.requested === 1);
}

// A render that asks for another as it runs gets one, next frame.
{
  const frames = new TestFrames();
  let renders = 0;

  const pump: RenderPump = new RenderPump(() => {
    renders++;

    if (renders === 1) {
      pump.schedule();
    }
  }, frames);

  pump.schedule();
  frames.run();

  check('a render asking for another gets a frame', frames.pending() === 1);

  frames.run();

  check('and runs in it', renders === 2);
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL render-pump (${failures.length} of ${checks} checks)\n  ${failures
      .slice(0, 20)
      .join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS render-pump (${checks} checks)\n`);
