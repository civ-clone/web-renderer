// The loading bar (#1715): what's waited for is said to the tracker, the latest begun is what shows, how far it has
//  come only where that's counted, shown only once a wait has lasted, and put away when nothing is waited for.

// Must stay first: modules read `document` as they load.
import './lib/dom';
import './lib/interfaces';

import {
  ProgressState,
  beginProgress,
  currentProgress,
  endAllProgress,
  holdProgress,
  onProgress,
} from '@civ-clone/ui-platform/lib/progress';
import loadingBar from '@civ-clone/ui-component-progress-bar/LoadingBar';
import NotificationWindow from '@civ-clone/ui-component-window/NotificationWindow';
import { closeAllWindows } from '@civ-clone/ui-component-window/Window';
import prepareStart, {
  provideStartPreparation,
  worldBuilding,
} from '@civ-clone/ui-client/lib/startPreparation';
import { showLoading } from '@civ-clone/ui-game/app/loadingIndicator';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}
    expected: ${JSON.stringify(expected)}
    actual:   ${JSON.stringify(actual)}`
    );
  }
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const run = async (): Promise<void> => {
  // The tracker.
  const heard: (ProgressState | null)[] = [],
    stop = onProgress((state) => heard.push(state));

  expect('nothing is waited for at first', heard, [null]);

  const art = beginProgress('Loading.art');

  expect('a wait that has begun is said, uncounted', heard[heard.length - 1], {
    stage: 'Loading.art',
    done: null,
    total: null,
  });

  art.update(25, 100);

  expect('how far it has come is said', heard[heard.length - 1], {
    stage: 'Loading.art',
    done: 25,
    total: 100,
  });

  art.update(250, 100);

  expect('never more than there is', currentProgress()?.done, 100);

  art.update(5, 0);

  expect('nothing to count leaves it uncounted', currentProgress(), {
    stage: 'Loading.art',
    done: null,
    total: null,
  });

  const world = beginProgress('Loading.world');

  expect(
    'the latest begun is shown',
    currentProgress()?.stage,
    'Loading.world'
  );

  world.end();

  expect(
    'and the one before it once that is over',
    currentProgress()?.stage,
    'Loading.art'
  );

  world.end();
  world.update(1, 2);

  expect(
    'one that is over changes nothing more',
    currentProgress()?.stage,
    'Loading.art'
  );

  beginProgress('Loading.world');
  endAllProgress();

  expect('everything can be ended at once', currentProgress(), null);
  expect('which is said', heard[heard.length - 1], null);

  const said = heard.length;

  endAllProgress();
  art.end();

  expect('and said once', heard.length, said);

  // Standing aside for something that has to be seen.
  expect(
    'nothing to stand aside from when nothing is waited for',
    holdProgress(),
    null
  );

  const building = beginProgress('Loading.world'),
    release = holdProgress()!;

  expect(
    'held: nothing is said, though the wait goes on',
    currentProgress(),
    null
  );

  building.update(1, 4);

  expect('nor as it changes', heard[heard.length - 1], null);

  release();
  release();

  expect('let go, once: said again, as far as it has come', currentProgress(), {
    stage: 'Loading.world',
    done: 1,
    total: 4,
  });

  // A window shown during the wait holds it aside until it closes; one that was there before doesn't.
  const notice = new NotificationWindow('Notice', 'Something to read');

  expect(
    'a window shown while waiting stands the bar aside',
    currentProgress(),
    null
  );

  notice.close();

  expect('until it closes', currentProgress()?.stage, 'Loading.world');

  building.end();

  const before = new NotificationWindow('Notice', 'Already here');

  beginProgress('Loading.art');

  expect(
    'a window there before the wait does not',
    currentProgress()?.stage,
    'Loading.art'
  );

  before.close();
  endAllProgress();

  const saidByThen = heard.length;

  stop();
  beginProgress('Loading.art').end();

  expect('a listener that has stopped hears no more', heard.length, saidByThen);

  // The bar itself.
  const bar = loadingBar(),
    progress = bar.element.querySelector('[role="progressbar"]')!,
    fill = progress.querySelector<HTMLElement>('.fill')!;

  document.body.append(bar.element);

  expect('not shown until asked', bar.element.hasAttribute('open'), false);

  bar.show('Loading <b>');

  expect('shown', bar.element.hasAttribute('open'), true);
  expect(
    'its text set as text',
    bar.element.querySelector('p')!.textContent,
    'Loading <b>'
  );
  expect('no markup made of it', bar.element.querySelector('b'), null);
  expect(
    'uncounted: no value, only its name',
    [
      progress.classList.contains('indeterminate'),
      progress.hasAttribute('aria-valuenow'),
      document.getElementById(progress.getAttribute('aria-labelledby')!)
        ?.textContent,
      bar.element.getAttribute('aria-labelledby') ===
        progress.getAttribute('aria-labelledby'),
    ],
    [true, false, 'Loading <b>', true]
  );

  bar.show('Fetching', { done: 1, total: 4 });

  expect(
    'counted: a value, and the fill as far',
    [
      progress.classList.contains('indeterminate'),
      progress.getAttribute('aria-valuenow'),
      fill.style.transform,
    ],
    [false, '25', 'scaleX(0.25)']
  );

  bar.show('Fetching', { done: 9, total: 4 });

  expect('never past the end', progress.getAttribute('aria-valuenow'), '100');

  const cancel = new Event('cancel', { cancelable: true });

  bar.element.dispatchEvent(cancel);

  expect('Escape does not put it away', cancel.defaultPrevented, true);

  bar.element.removeAttribute('open');
  bar.element.dispatchEvent(new Event('close'));

  expect(
    'closed by the browser all the same, it is shown again',
    bar.element.hasAttribute('open'),
    true
  );

  let reached = 0;
  const count = (): number => reached++;

  document.addEventListener('keydown', count);
  bar.element.dispatchEvent(new Event('keydown', { bubbles: true }));
  document.removeEventListener('keydown', count);

  expect('keys pressed over it reach nothing under it', reached, 0);

  bar.hide();
  bar.hide();

  bar.element.dispatchEvent(new Event('close'));

  expect(
    'put away, and it stays away',
    bar.element.hasAttribute('open'),
    false
  );

  bar.element.remove();

  // The two together, as the page has them.
  const remove = showLoading(document.body, 20),
    shown = () => document.querySelector<HTMLDialogElement>('dialog.loading')!;

  expect('on the page, hidden', shown().hasAttribute('open'), false);

  // How often it has been shown, whether or not it's showing now.
  let opened = 0;
  const showModal = shown().showModal;

  shown().showModal = function (this: HTMLDialogElement): void {
    opened++;

    showModal.call(this);
  };

  const quick = beginProgress('Loading.art');

  await wait(5);

  expect('not shown at once', shown().hasAttribute('open'), false);

  quick.end();
  await wait(40);

  expect('a quick wait is never shown', opened, 0);

  const slow = beginProgress('Loading.saved-game');

  await wait(40);

  expect('one that lasts is', shown().hasAttribute('open'), true);
  expect(
    'saying, until the game has its words, only that it is loading',
    shown().querySelector('p')!.textContent,
    'Loading…'
  );

  slow.update(1, 2);

  expect(
    'and how far along, as it changes',
    shown()
      .querySelector('[role="progressbar"]')!
      .getAttribute('aria-valuenow'),
    '50'
  );

  const held = holdProgress()!;

  expect('put away while it stands aside', shown().hasAttribute('open'), false);

  held();
  await wait(40);

  expect('and back after', shown().hasAttribute('open'), true);

  slow.end();

  expect('put away as soon as it is over', shown().hasAttribute('open'), false);

  beginProgress('Loading.world');
  await wait(5);
  endAllProgress();
  await wait(40);

  expect('one ended before it showed never does', opened, 2);

  const taken = shown();

  remove();

  expect('taken off the page', document.querySelector('dialog.loading'), null);

  beginProgress('Loading.world');
  await wait(40);

  expect('and listening no more', taken.hasAttribute('open'), false);

  endAllProgress();

  // However a window goes, the bar it stood aside for comes back.
  beginProgress('Loading.world');

  new NotificationWindow('Notice', 'One');
  new NotificationWindow('Notice', 'Two');

  expect('windows shown while waiting hold it aside', currentProgress(), null);

  closeAllWindows();

  expect(
    'closed all at once, they let it back',
    currentProgress()?.stage,
    'Loading.world'
  );

  const gone = new NotificationWindow('Notice', 'Taken off the page');

  gone.element().remove();
  gone.element().dispatchEvent(new Event('close'));

  expect(
    'as does one the page lost without closing it',
    currentProgress()?.stage,
    'Loading.world'
  );

  endAllProgress();

  // What a new game waits for is said for as long as it takes, however it ends.
  let during: string | undefined;

  provideStartPreparation(async () => {
    during = currentProgress()?.stage;

    throw new Error('no art');
  });

  const prepared = await prepareStart('square').then(
    () => 'ready',
    () => 'failed'
  );

  expect(
    'a start being readied is said, and over when it fails',
    [during, prepared, currentProgress()],
    ['Loading.preparing', 'failed', null]
  );

  worldBuilding();

  expect(
    'the world being built is said',
    currentProgress()?.stage,
    'Loading.world'
  );

  endAllProgress();
};

run().then(
  () => {
    if (failures.length) {
      process.stdout.write(
        `FAIL loading-bar: ${
          failures.length
        } of ${checks} checks\n\n${failures.join('\n\n')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS loading-bar: ${checks} checks\n`);
  },
  (error) => {
    process.stdout.write(`FAIL loading-bar: ${error?.stack ?? error}\n`);
    process.exit(1);
  }
);
