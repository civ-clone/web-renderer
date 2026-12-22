// A request the worker could not answer, on the page (#580): the player has been told in a window already (#470), so a
//  caller ends its chain with `unlessRequestFailed`, which drops that failure and lets anything else through to the
//  console. A report whose request isn't answered closes rather than staying open and empty, and leaves no unhandled
//  rejection; one whose request fails some other way closes too, and the error still reaches the console.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';

import { RequestFailed } from '@civ-clone/core-data-client/AbstractTransport';
import GameSetup from '@civ-clone/ui-client/lib/gameSetup';
import TopCitiesReport from '@civ-clone/ui-interface-classic/components/TopCitiesReport';
import WondersReport from '@civ-clone/ui-interface-classic/components/WondersReport';
import WondersTable from '@civ-clone/ui-interface-modern/components/WondersTable';
import Transport from '@civ-clone/ui-client/Transport';
import { PlayerAction } from '@civ-clone/ui-protocol/types';
import { cheatRows } from '@civ-clone/ui-game/debug/cheats';
import cityBuild from '@civ-clone/ui-client/lib/builtInActions/cityBuild';
import i18next from 'i18next';
import unlessRequestFailed from '@civ-clone/ui-client/lib/unlessRequestFailed';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL unansweredRequests: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const unhandled: string[] = [];

process.on('unhandledRejection', (reason: unknown): void => {
  unhandled.push(reason instanceof Error ? reason.message : String(reason));
});

// What a request rejects with, for each report opened.
const failingWith = (error: Error): Transport =>
    ({
      request: () => Promise.reject(error),
    } as unknown as Transport),
  settle = (): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, 10)),
  reports = (): number =>
    document.querySelectorAll('dialog.top-cities-report').length;

(async () => {
  await i18next.init({ lng: 'en', resources: { en: { translation: {} } } });

  const thrown = (error: Error): string | null => {
    try {
      unlessRequestFailed(error);
    } catch (caught) {
      return (caught as Error).message;
    }

    return null;
  };

  expect(
    'a request the worker could not answer stops there',
    thrown(new RequestFailed('topCities', 'no answer')),
    null
  );
  expect('anything else goes on', thrown(new TypeError('a bug')), 'a bug');

  new TopCitiesReport(failingWith(new RequestFailed('topCities', 'no answer')));

  await settle();

  expect(
    'a report the worker could not answer closes, with nothing unhandled',
    [reports(), unhandled],
    [0, []]
  );

  new TopCitiesReport(failingWith(new TypeError('a bug')));

  await settle();

  expect(
    'one that fails some other way closes too, and the error reaches the console',
    [reports(), unhandled],
    [0, ['a bug']]
  );

  // The Wonders of the World (#992), in both interfaces, the same way.
  new WondersReport(failingWith(new RequestFailed('wonders', 'no answer')));
  new WondersTable(
    {} as any,
    {} as any,
    failingWith(new RequestFailed('wonders', 'no answer'))
  );

  await settle();

  expect(
    'the Wonders of the World, unanswered, closes in both interfaces, with nothing unhandled',
    [document.querySelectorAll('dialog.wonders-report').length, unhandled],
    [0, ['a bug']]
  );

  // linkedom's select doesn't track selected state when `value` is assigned.
  const selectPrototype = Object.getPrototypeOf(
    document.createElement('select')
  );

  Object.defineProperty(selectPrototype, 'value', {
    configurable: true,
    get(this: HTMLSelectElement): string {
      return (
        (this.querySelector('option[selected]') as HTMLOptionElement | null)
          ?.value ??
        (this.querySelector('option') as HTMLOptionElement | null)?.value ??
        ''
      );
    },
    set(this: HTMLSelectElement, value: string) {
      for (const option of Array.from(this.querySelectorAll('option'))) {
        const opt = option as HTMLOptionElement;

        if (opt.value === value) {
          opt.setAttribute('selected', '');
          opt.selected = true;
        } else {
          opt.removeAttribute('selected');
          opt.selected = false;
        }
      }
    },
  });

  // GameSetup#start: a rejected `setOptions` returns without finishing or sending `start`.
  const sent: string[] = [];
  let setOptionsCalls = 0,
    setupFinished = false;
  const setup = new GameSetup(
      {
        aiClients: ['SimpleAIClient'],
        civilizations: [],
        difficulties: [],
        existing: {},
        game: {
          id: 'civ1-enhanced',
          games: ['civ1-enhanced'],
          originals: {},
          grid: null,
          addOns: [],
        },
      } as any,
      {}
    ),
    startResult = await setup.start(
      {
        request: (req: { channel(): string }) => {
          if (req.channel() === 'setOptions') {
            setOptionsCalls++;

            return Promise.reject(new RequestFailed('setOptions', 'no answer'));
          }

          return Promise.reject(
            new Error(`unexpected request: ${req.channel()}`)
          );
        },
        send: (name: string) => sent.push(name),
      } as unknown as Transport,
      () => {
        setupFinished = true;
      }
    );

  await settle();

  expect(
    'GameSetup#start: rejected setOptions keeps the menu open without sending start',
    [setOptionsCalls, startResult, setupFinished, sent, unhandled],
    [1, true, false, [], ['a bug']]
  );

  // cityBuild: a rejected CityBuildAvailable resets the busy flag so pressing again retries.
  let cityBuildRequests = 0;
  const cityBuildTransport = {
      request: () => {
        cityBuildRequests++;

        return Promise.reject(
          new RequestFailed('CityBuildAvailable', 'no answer')
        );
      },
    } as unknown as Transport,
    cityBuildAction = {
      value: { id: 'build-1', city: { id: 'city-1' } },
    } as unknown as PlayerAction,
    cityBuildContext = {
      portal: {} as any,
      transport: cityBuildTransport,
      complete: () => {},
    };

  await cityBuild(cityBuildAction, cityBuildContext);
  await cityBuild(cityBuildAction, cityBuildContext);
  await settle();

  expect(
    'cityBuild: a rejected request resets the busy flag so the button works again',
    [cityBuildRequests, unhandled],
    [2, ['a bug']]
  );

  // cheatGrantWindow: a failed player change restores the select to the player whose list is shown.
  let p2Requests = 0;
  const cheatTransport = {
      request: (req: { channel(): string; args(): unknown[] }) => {
        if (req.channel() === 'cheatPlayers') {
          return Promise.resolve([
            { id: 'p1', isLocal: true, civilization: 'Roman' },
            { id: 'p2', isLocal: false, civilization: 'Greek' },
          ]);
        }

        if (req.channel() === 'cheatAdvances') {
          if (req.args()[0] === 'p2') {
            p2Requests++;

            return Promise.reject(
              new RequestFailed('cheatAdvances', 'no answer')
            );
          }

          return Promise.resolve(['Alphabet']);
        }

        return Promise.reject(
          new Error(`unexpected request: ${req.channel()}`)
        );
      },
    } as unknown as Transport,
    grantAdvance = cheatRows({} as any, cheatTransport)[1]!;

  grantAdvance.action();
  await settle();

  const dialogs = document.querySelectorAll('dialog'),
    cheatDialog = dialogs[dialogs.length - 1]!,
    playerSelect = cheatDialog.querySelector('select:not([multiple])') as HTMLSelectElement,
    advancesSelect = cheatDialog.querySelector('select[multiple]') as HTMLSelectElement,
    optionsBefore = Array.from(advancesSelect.querySelectorAll('option')).map(
      (option) => (option as HTMLOptionElement).value
    );

  playerSelect.value = 'p2';
  playerSelect.dispatchEvent(new Event('change'));
  await settle();

  const optionsAfter = Array.from(advancesSelect.querySelectorAll('option')).map(
    (option) => (option as HTMLOptionElement).value
  );

  expect(
    'cheatGrantWindow: a failed player change puts the select back and keeps the shown list',
    [p2Requests, playerSelect.value, playerSelect.disabled, optionsBefore, optionsAfter, unhandled],
    [1, '', false, ['Alphabet'], ['Alphabet'], ['a bug']]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL unansweredRequests (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS unansweredRequests (${checks} checks)\n`);
})().catch((error) => {
  process.stderr.write(`FAIL unansweredRequests: ${error?.stack ?? error}\n`);
  process.exit(1);
});
