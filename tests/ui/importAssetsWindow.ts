// The library of art and sound (#1063) lists each set, says whether it's ready, and opens each set's own import window,
//  which reads only that set's files, each set whenever and in any order (#1063).
//
// The import window says which file it could not read, and lets the player choose files again, rather than
//  sitting on "Building image assets..." for good. A file the extractor can't decode (not a Civilization sheet, or one
//  cut differently from the originals) threw inside the FileReader's `load` listener, where nothing caught it: that
//  file's promise never settled, so neither did the import.
//
// A file still being extracted when another fails must not write its progress over the reason the import stopped: the
//  files are read side by side, and in the browser the custom TER257.PIC that showed this failed while SP257.PIC was
//  still being cut up. Nor is it cut up at all, now that nothing will come of it. A file the browser can't read, and
//  a store that won't open or write, stop the import the same way, with their own reasons.
//
// linkedom has no `FileReader`, so a small one is played here, and no canvas: a fake one takes the extractor's drawing,
//  so a sheet that decodes is cut up as in the browser, logging each sprite, and one that doesn't throws as it would.
//  The sheet that decodes is made here: a palette chunk, then an image chunk of one literal and a run of the run-length
//  flag, LZW-coded with the growing code width the extractor reads.
//
// Civilization II's sheets (#97) are GIFs made here too, by the Civ2 extractor's own test encoder, laid out as its
//  `extract-data.json` says, with marker pixels and flags painted in: no Civilization II art is needed.

// Must stay first: `Window.ts` reads `document.body` as it loads. Imported for its globals alone: a binding nothing
//  uses would be dropped from the bundle, and the shim with it.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import {
  PackImport,
  packImportOf,
  packImports,
} from '@civ-clone/ui-assets/lib/packImports';
import {
  applyUiTheme,
  currentUiTheme,
  uiThemes,
} from '@civ-clone/ui-widgets/lib/theme';
import ImportAssetsWindow, {
  provideImportFinisher,
} from '@civ-clone/ui-menus/components/ImportAssetsWindow';
import { currentProgress } from '@civ-clone/ui-platform/lib/progress';
import LibraryWindow, {
  themeArtLine,
} from '../../packages/menus/components/LibraryWindow';
import {
  registerSoundSet,
  soundFileKey,
} from '@civ-clone/ui-assets/sounds/SoundDescriptor';
import { civ1Sound } from '@civ-clone/ui-menus/lib/civ1Sound';
import {
  bundledTilesets,
  chooseMapTileset,
  installTilesets,
  mapTileset,
  mapTilesetOption,
  setMapGrid,
  setRuleSetTileset,
} from '@civ-clone/ui-assets/lib/tilesets';
import { instance as gameOptions } from '@civ-clone/ui-platform/GameOptionsRegistry';
import { ensureTilesetLoaded } from '@civ-clone/ui-assets/lib/installPacks';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import { SOUND_DRIVER, assetStore } from '@civ-clone/ui-assets/AssetStore';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { Colour, encodeGif } from './lib/encodeGif';
import {
  civ2Definition,
  civ2FilesToImport,
  civ2MapFiles,
  civ2OptionalFiles,
  civ2Pack,
} from '@civ-clone/ui-tileset-civ2/lib/civ2Import';
import civ2Json from '@civ-clone/ui-tileset-civ2/civ2.json';
import { metadataKey } from '@civ-clone/ui-assets/lib/packs';
import civ2ExtractData from '@civ-clone/civ2-asset-extractor/extract-data.json';
import extractData from '@civ-clone/civ1-asset-extractor/extract-data.json';
import i18next from 'i18next';
import { creditedUnits } from '@civ-clone/ui-models-hosted';
import { readFileSync } from 'fs';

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
      `FAIL import-assets-window: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

// How long after it is asked each file's reader takes, so the order the files finish in is the test's to choose, and
//  the files the reader fails on, as a browser does one it can't open.
const readDelays: { [name: string]: number } = {},
  readFailures: { [name: string]: Error } = {};

// Enough of a `FileReader` for the window: `readAsBinaryString` sets `result` and fires `load`, or `error` with the
//  reason in `error`. Each listener gets an event with the reader as its target, as the window once read it, and one
//  that throws is reported and the rest carry on, as in a browser, which is how the import came to hang.
class FakeFileReader {
  #listeners: { [type: string]: ((event: Event) => void)[] } = {};
  result: string | null = null;
  error: Error | null = null;

  addEventListener(type: string, listener: (event: Event) => void): void {
    (this.#listeners[type] ??= []).push(listener);
  }

  #fire(type: string): void {
    (this.#listeners[type] ?? []).forEach((listener) => {
      try {
        listener({ target: this } as unknown as Event);
      } catch (error) {
        console.error(error);
      }
    });
  }

  readAsBinaryString(file: File): void {
    file.arrayBuffer().then((buffer) => {
      this.result = Array.from(new Uint8Array(buffer), (byte) =>
        String.fromCharCode(byte)
      ).join('');

      setTimeout(() => {
        if (file.name in readFailures) {
          this.error = readFailures[file.name];
          this.#fire('error');

          return;
        }

        this.#fire('load');
      }, readDelays[file.name] ?? 0);
    });
  }
}

(globalThis as any).FileReader = FakeFileReader;

// A browser reports a promise nobody caught and carries on; node would stop here. It is how an import that never
//  finished got that far.
process.on('unhandledRejection', (error) => console.error(error));

// A canvas that takes what the extractor draws and reads back blank pixels. A sheet the extractor couldn't decode is
//  drawn as nothing at all, which a browser's canvas refuses to read back, and this one does too.
const fakeCanvas = (): HTMLCanvasElement => {
  const context = {
    clearRect: () => {},
    drawImage: () => {},
    getImageData: (x: number, y: number, width: number, height: number) => {
      if (width === 0 || height === 0) {
        throw Object.assign(new Error('The source width is 0.'), {
          name: 'IndexSizeError',
        });
      }

      return {
        data: new Uint8ClampedArray(width * height * 4),
        width,
        height,
      };
    },
    createImageData: (width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
      width,
      height,
    }),
    putImageData: (image: { data: Uint8ClampedArray }) => {
      drawn = image.data;
    },
  };

  let drawn: Uint8ClampedArray = new Uint8ClampedArray(4);

  const canvas = {
    width: 0,
    height: 0,
    getContext: () => context,
    toDataURL: () => {
      spritesCut++;

      return 'data:image/png;base64,';
    },
    // A Civ2 sprite's "PNG": its size and its first pixel, from what was put on the canvas.
    toBlob: (callback: (blob: Blob | null) => void, type: string) => {
      civ2Encoded++;
      callback(
        new Blob(
          [`${canvas.width}x${canvas.height} ${Array.from(drawn.slice(0, 4))}`],
          { type }
        )
      );
    },
  };

  return canvas as unknown as HTMLCanvasElement;
};

// How many sprites the extractor has cut out: each one is read back as a data URL. Civ2's are encoded as PNGs instead.
let spritesCut = 0,
  civ2Encoded = 0;

const createElement = document.createElement.bind(document);

document.createElement = ((tag: string) =>
  tag === 'canvas' ? fakeCanvas() : createElement(tag)) as any;

// The extractor's LZW: codes of 8 + n bits, n starting at 1 and growing by one each time the count of codes read
//  reaches 256, 512, 1024, …, and back to 1 once 8 + n would pass the byte mode (11).
const lzwEncode = (codes: number[]): number[] => {
  const bytes: number[] = [];
  let bits = 0,
    bitCount = 0,
    width = 9,
    threshold = 256,
    counted = 0;

  codes.forEach((code) => {
    bits |= code << bitCount;
    bitCount += width;

    while (bitCount >= 8) {
      bytes.push(bits & 0xff);
      bits >>>= 8;
      bitCount -= 8;
    }

    if (++counted === threshold) {
      counted = 0;
      width++;
      threshold <<= 1;

      if (width > 11) {
        width = 9;
        threshold = 256;
      }
    }
  });

  if (bitCount > 0) {
    bytes.push(bits & 0xff);
  }

  return bytes;
};

// A 320×200 sheet of one colour: a palette, then one literal pixel and runs of 254 more of it (the 0x90 flag and a
//  count), which the extractor decodes and cuts into every sprite it asks for.
const sheet = (name: string): File => {
  const palette = [0, 255];

  for (let i = 0; i < 256; i++) {
    palette.push(i & 0x3f, (i >> 2) & 0x3f, 0x3f - (i & 0x3f));
  }

  const codes = [5];

  for (let pixels = 1; pixels < 320 * 200; pixels += 254) {
    codes.push(0x90, 0xff);
  }

  const coded = lzwEncode(codes),
    length = 5 + coded.length,
    bytes = [
      ...'M0'.split('').map((c) => c.charCodeAt(0)),
      palette.length & 0xff,
      palette.length >> 8,
      ...palette,
      ...'X0'.split('').map((c) => c.charCodeAt(0)),
      length & 0xff,
      length >> 8,
      320 & 0xff,
      320 >> 8,
      200 & 0xff,
      200 >> 8,
      0x0b,
      ...coded,
    ];

  return new File([new Uint8Array(bytes)], name);
};

// linkedom's `innerText` has no setter, and the window's messages go through it.
Object.defineProperty((globalThis as any).HTMLElement.prototype, 'innerText', {
  get(this: HTMLElement) {
    return this.textContent ?? '';
  },
  set(this: HTMLElement, text: string) {
    this.textContent = text;
  },
});

// There is no IndexedDB (see lib/dom.ts): nothing is stored yet, nothing is, and what's stored falls short.
const store = assetStore as any;

const storeWorks = (): void => {
  store.keys = async (): Promise<string[]> => [];
  store.setAll = async (): Promise<void> => {};
  store.hasAllAssets = async (): Promise<boolean> => false;
  store.missingAssets = async (): Promise<string[]> => [
    './assets/units/warrior.png',
  ];
  store.readMetadata = async (): Promise<null> => null;
};

storeWorks();

const logged: unknown[][] = [],
  consoleError = console.error;

console.error = (...args: unknown[]) => logged.push(args);

// Each set's own import window: Civ1's, Civ2's and the music's.
const pack = (id: string): PackImport => packImportOf(id)!,
  civ1Window = (): ImportAssetsWindow => new ImportAssetsWindow(pack('civ1')),
  civ2Window = (): ImportAssetsWindow => new ImportAssetsWindow(pack('civ2')),
  soundWindow = (): ImportAssetsWindow =>
    new ImportAssetsWindow(pack('civ1-adlib'));

const notASheet = (name: string): File =>
    new File(
      [new Uint8Array([0x4d, 0x30, 0x02, 0x03, 0x00, 0xff, 0x00])],
      name
    ),
  upload = (window: ImportAssetsWindow, files: File[]): Promise<void> =>
    window.handleFileUpload({ target: { files } } as unknown as InputEvent),
  // The bug was an import that never finished; a check that waits for it would wait with it.
  settles = (
    promise: Promise<void>,
    ms: number
  ): Promise<'resolved' | 'rejected' | 'hung'> =>
    Promise.race([
      promise.then(
        () => 'resolved' as const,
        () => 'rejected' as const
      ),
      new Promise<'hung'>((resolve) => setTimeout(() => resolve('hung'), ms)),
    ]),
  progress = (window: ImportAssetsWindow): HTMLParagraphElement =>
    window.element().querySelector('p.loading') as HTMLParagraphElement,
  fileInput = (window: ImportAssetsWindow): HTMLInputElement =>
    window.element().querySelector('input[type="file"]') as HTMLInputElement;

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('./lib/strings');

  // The browser's file input can't take the theme (#739): it's hidden, a button of the system opens it, and the
  //  names of the files chosen show beside the button.
  {
    const window = civ1Window(),
      input = fileInput(window),
      choose = window
        .element()
        .querySelector('.file-picker button') as HTMLButtonElement,
      chosen = () =>
        window.element().querySelector('.file-picker .chosen')?.textContent;
    let opened = false;

    input.click = () => {
      opened = true;
    };

    expect(
      "the file input is hidden, and out of the tab order, and offers the set's own files",
      [
        input.classList.contains('visually-hidden'),
        input.tabIndex,
        input.accept,
      ],
      [true, -1, '.pic']
    );
    expect(
      "the window is the set's own",
      window.element().querySelector('h3')?.textContent,
      'Import Civilization'
    );
    expect(
      'a secondary button chooses the files',
      [choose?.textContent, choose?.classList.contains('btn-secondary')],
      ['Choose files', true]
    );
    expect('before any are chosen, it says so', chosen(), 'No files chosen');

    choose.click();

    expect('the button opens the file input', opened, true);

    // The names alone, without starting an import of them.
    const uploads: number[] = [];

    window.handleFileUpload = async () => {
      uploads.push(1);
    };

    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [{ name: 'README.TXT' }, { name: 'R&D <1>.PIC' }],
    });
    input.dispatchEvent(new Event('change'));

    expect(
      "the chosen files' names show beside the button, as they are",
      chosen(),
      'README.TXT and R&D <1>.PIC'
    );
    expect('and the import starts', uploads.length, 1);

    Object.defineProperty(input, 'files', { configurable: true, value: [] });
    input.dispatchEvent(new Event('change'));

    expect(
      'closing the picker with nothing chosen says so, and imports nothing',
      [chosen(), uploads.length],
      ['No files chosen', 1]
    );

    window.close();
  }

  // A file that can't be read: the import stops, says which file, and the player can choose again. The other file,
  //  which reads fine but finishes later, doesn't write over that, and isn't cut up.
  {
    readDelays['SP257.PIC'] = 50;

    const window = civ1Window(),
      files = [notASheet('TER257.PIC'), sheet('SP257.PIC')];

    // As the picker would have left it.
    (
      window.element().querySelector('.file-picker .chosen') as HTMLElement
    ).textContent = 'TER257.PIC and SP257.PIC';

    const settled = await settles(upload(window, files), 5000);

    expect('an unreadable file: the import finishes', settled, 'resolved');

    // Long enough for the other file to be read and cut up.
    await new Promise((resolve) => setTimeout(resolve, 200));

    const message = progress(window).innerText,
      named = message.match(/^(TER257\.PIC) /)?.[1] ?? null;

    expect(
      'an unreadable file: the message names the file, after the other file is done',
      named,
      'TER257.PIC'
    );
    expect(
      'an unreadable file: the message says it is not supported',
      message.includes("doesn't look like a supported Civilization file"),
      true
    );
    expect(
      'an unreadable file: the message is shown as an error',
      progress(window).classList.contains('failed'),
      true
    );
    expect(
      'an unreadable file: the message is not hidden',
      progress(window).hasAttribute('hidden'),
      false
    );
    expect(
      'an unreadable file: the file input takes files again',
      fileInput(window).hasAttribute('disabled'),
      false
    );
    expect(
      'an unreadable file: the names chosen are cleared with the input',
      window.element().querySelector('.file-picker .chosen')?.textContent,
      'No files chosen'
    );
    expect(
      'an unreadable file: the button to choose them is back too',
      (
        window
          .element()
          .querySelector('.file-picker button') as HTMLButtonElement
      ).disabled,
      false
    );
    // The extractor logs its own complaint about the file first.
    const error = logged
      .map(([first]) => first as { file?: string; cause?: unknown })
      .find((first) => first?.file !== undefined);

    expect(
      'an unreadable file: the error reaches the console, with the file',
      error?.file ?? null,
      named
    );
    expect(
      'an unreadable file: the console has the cause',
      error?.cause instanceof Error,
      true
    );
    expect(
      'an unreadable file: the other file is not cut up once the import has failed',
      spritesCut,
      0
    );
  }

  // A file the browser can't read: the same, with the reader's reason.
  {
    logged.length = 0;
    delete readDelays['SP257.PIC'];
    readFailures['SP257.PIC'] = Object.assign(
      new Error('The file is locked.'),
      {
        name: 'NotReadableError',
      }
    );

    const window = civ1Window(),
      files = [sheet('TER257.PIC'), sheet('SP257.PIC')],
      settled = await settles(upload(window, files), 5000);

    delete readFailures['SP257.PIC'];

    expect(
      'a file the reader fails on: the import finishes',
      settled,
      'resolved'
    );
    expect(
      'a file the reader fails on: the message names the file',
      progress(window).innerText.startsWith('SP257.PIC '),
      true
    );
    expect(
      "a file the reader fails on: the console has the reader's reason",
      (
        logged
          .map(([first]) => first as { cause?: { name?: string } })
          .find((first) => first?.cause !== undefined)?.cause ?? {}
      ).name,
      'NotReadableError'
    );
    expect(
      'a file the reader fails on: the file input takes files again',
      fileInput(window).hasAttribute('disabled'),
      false
    );
  }

  // The store won't open: the import stops with that reason, not blamed on a file.
  {
    logged.length = 0;
    store.keys = async (): Promise<string[]> => {
      throw new Error('The database is blocked.');
    };

    const window = civ1Window(),
      files = [sheet('TER257.PIC'), sheet('SP257.PIC')],
      settled = await settles(upload(window, files), 5000);

    storeWorks();

    expect('the store fails: the import finishes', settled, 'resolved');
    expect(
      'the store fails: the message gives the reason',
      progress(window).innerText,
      'Importing the assets failed (The database is blocked.). Try again, and check that the browser lets this site store data.'
    );
    expect(
      'the store fails: the message is shown as an error',
      progress(window).classList.contains('failed'),
      true
    );
    expect(
      'the store fails: the file input takes files again',
      fileInput(window).hasAttribute('disabled'),
      false
    );
  }

  // Both files read, but the store ends up short: it says what is missing, and the player can choose again.
  {
    logged.length = 0;
    spritesCut = 0;

    const window = civ1Window(),
      files = [sheet('TER257.PIC'), sheet('SP257.PIC')],
      settled = await settles(upload(window, files), 5000);

    expect(
      'sprites missing after writing: the import finishes',
      settled,
      'resolved'
    );
    expect(
      'sprites missing after writing: both files were cut up',
      spritesCut > 0,
      true
    );
    expect(
      'sprites missing after writing: the message names what is missing',
      progress(window).innerText.includes('warrior.png'),
      true
    );
    expect(
      'sprites missing after writing: the file input takes files again',
      fileInput(window).hasAttribute('disabled'),
      false
    );
  }

  // Not every expected file: the import doesn't start, and says which files it needs.
  {
    const window = civ1Window(),
      settled = await settles(upload(window, [notASheet('SP257.PIC')]), 5000);

    expect('a file missing: the import finishes', settled, 'resolved');
    expect(
      'a file missing: the message lists the files needed',
      progress(window).innerText.includes('TER257.PIC'),
      true
    );
    expect(
      'a file missing: the file input takes files again',
      fileInput(window).hasAttribute('disabled'),
      false
    );
  }

  // A browser that blocks this site's data keeps nothing imported (#850): the window says so before any files are
  //  chosen, and the choosing is out of reach. One that doesn't is as before.
  {
    const usable = assetStore.usable,
      notice = (window: ImportAssetsWindow) =>
        window.element().querySelector('.storage-blocked') as HTMLElement,
      chooseOf = (window: ImportAssetsWindow) =>
        window
          .element()
          .querySelector('.file-picker button') as HTMLButtonElement;

    assetStore.usable = async () => false;

    const blocked = civ1Window();

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      'storage blocked: the window says so first, as an alert, and no files can be chosen',
      [
        notice(blocked).hasAttribute('hidden'),
        notice(blocked).getAttribute('role'),
        notice(blocked).textContent?.startsWith(
          'Your browser is blocking this site from storing data'
        ),
        blocked.element().querySelector('.import-assets')?.firstElementChild ===
          notice(blocked),
        chooseOf(blocked).disabled,
        fileInput(blocked).hasAttribute('disabled'),
      ],
      [false, 'alert', true, true, true, true]
    );

    blocked.close();

    assetStore.usable = async () => true;

    const open = civ1Window();

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      'storage usable: nothing is said, and files can be chosen',
      [
        notice(open).hasAttribute('hidden'),
        notice(open).textContent,
        chooseOf(open).disabled,
        fileInput(open).hasAttribute('disabled'),
      ],
      [true, '', false, false]
    );

    open.close();

    assetStore.usable = usable;
  }

  // No window names a set (#97, #1063): each set's package registers its import, Civ1's and Civ2's (`tileset-civ1` and
  //  `tileset-civ2`) beside their tilesets, and the music's beside the library. Each set's window takes its files, and
  //  no other's.
  {
    const civ1Files = Object.keys(extractData.files),
      civ2Files = Object.keys(civ2ExtractData.files),
      takes = (window: ImportAssetsWindow, names: string[]): boolean[] =>
        names.map((name) => window.takes({ name })),
      [civ1, civ2, sound] = [civ1Window(), civ2Window(), soundWindow()];

    // The others' as their packages were loaded: here the interfaces, which load the library, come before Civ2's.
    expect(
      "the registry finds Civ1's and Civ2's tilesets, and the imports, the interface's (Civ1's) first",
      [
        bundledTilesets().map(({ id }) => id),
        [
          packImports()[0]!.id,
          ...packImports()
            .slice(1)
            .map(({ id }) => id)
            .sort(),
        ],
      ],
      [
        ['civ1', 'civ2', 'civ1-pixelart', 'hex-pixelart', 'iso-pixelart'],
        ['civ1', 'civ1-adlib', 'civ2'],
      ]
    );
    expect(
      "each set's required and optional files",
      ['civ1', 'civ2', 'civ1-adlib'].map((id) => [
        pack(id).requiredFiles,
        pack(id).optionalFiles,
      ]),
      [
        [['SP257.PIC', 'TER257.PIC'], ['SP299.PIC']],
        [
          ['TERRAIN1.GIF', 'TERRAIN2.GIF', 'UNITS.GIF', 'CITIES.GIF'],
          ['ICONS.GIF', 'PEOPLE.GIF'],
        ],
        [['ASOUND.CVL'], []],
      ]
    );
    expect(
      "Civ1's window takes Civilization's files, whatever the case of their names, and not Civ2's or the music's",
      [
        takes(
          civ1,
          civ1Files.map((name) => name.toLowerCase())
        ),
        takes(civ1, [...civ2Files, 'RULES.TXT', 'ASOUND.CVL', 'README.TXT']),
      ],
      [civ1Files.map(() => true), [...civ2Files, 1, 2, 3].map(() => false)]
    );
    expect(
      "Civ2's window takes its sheets, and RULES.TXT, which it leaves alone, and not Civ1's",
      [
        takes(civ2, [
          ...civ2Files.map((name) => name.toLowerCase()),
          'RULES.TXT',
        ]),
        takes(civ2, [...civ1Files, 'ASOUND.CVL', 'TER257.PIC.bak']),
        pack('civ2').accepts({ name: 'RULES.TXT' }),
      ],
      [
        [...civ2Files, 1].map(() => true),
        [...civ1Files, 1, 2].map(() => false),
        false,
      ]
    );
    expect(
      "the music's window takes ASOUND.CVL alone, and offers only it",
      [
        takes(sound, ['asound.cvl', ...civ1Files, ...civ2Files]),
        fileInput(sound).accept,
        fileInput(civ2).accept,
      ],
      [
        [true, ...civ1Files.map(() => false), ...civ2Files.map(() => false)],
        '.cvl',
        '.gif',
      ]
    );

    [civ1, civ2, sound].forEach((window) => window.close());
  }

  // SP299.PIC, the improvement and Wonder icons, is optional (#64): the instructions say so, an import goes ahead
  //  without it, and the files asked for when one is missing are the required ones.
  {
    const window = civ1Window(),
      instructions = (window: ImportAssetsWindow) =>
        window.element().querySelector('.import-assets p')?.textContent;

    expect(
      "the instructions are the set's own: Civ1's ask for the required files, and the icons as well",
      instructions(window),
      'Upload SP257.PIC and TER257.PIC from the original Civilization files to extract assets (these will be stored locally). This only takes a moment. Add SP299.PIC as well for the improvement and Wonder icons.'
    );

    const [civ2, sound] = [civ2Window(), soundWindow()];

    expect(
      "and Civ2's and the music's, theirs",
      [instructions(civ2), instructions(sound)],
      [
        'Upload TERRAIN1.GIF, TERRAIN2.GIF, UNITS.GIF, and CITIES.GIF from Civilization II to draw the isometric map with its art (these will be stored locally). You can add them a few at a time. Add ICONS.GIF and PEOPLE.GIF too for Civilization II’s own icons, pictures of improvements and Wonders, and citizens in its games (optional).',
        'Upload ASOUND.CVL from the original Civilization files for the music (it will be stored locally).',
      ]
    );

    const replaceShown = (window: ImportAssetsWindow) =>
      !(window.element().querySelector('.replace-existing') as HTMLElement)
        .hidden;

    expect(
      "Replace existing assets is offered where an import can leave what's stored, not for the music, kept whole; and the progress is said as it changes",
      [
        replaceShown(window),
        replaceShown(civ2),
        replaceShown(sound),
        progress(window).getAttribute('aria-live'),
      ],
      [true, true, false, 'polite']
    );

    civ2.close();
    sound.close();

    await upload(window, [sheet('SP257.PIC')]);

    expect(
      'a required file missing: only the required ones are asked for',
      progress(window).textContent,
      'Please provide all files to generate assets: SP257.PIC and TER257.PIC.'
    );

    const written: string[] = [],
      setAll = store.setAll;

    store.setAll = async (assets: { name: string }[]): Promise<void> => {
      written.push(...assets.map(({ name }) => name));
    };

    await upload(window, [sheet('SP257.PIC'), sheet('TER257.PIC')]);

    const required = [...written],
      { hasAllAssets } = store;

    // A finished import reloads the page to use what it wrote.
    (globalThis as any).location = { reload: () => {} };
    written.length = 0;
    store.hasAllAssets = async (): Promise<boolean> => true;
    await upload(window, [sheet('SP299.PIC')]);
    store.hasAllAssets = hasAllAssets;
    store.setAll = setAll;
    delete (globalThis as any).location;

    const iconsAlone = [...written];

    written.splice(0, written.length, ...required);

    expect(
      "SP299.PIC alone, once Civ1's sprites are in: its icons are added, as the library offers",
      [
        iconsAlone.some((name) => name.includes('/wonders/')),
        iconsAlone.includes('./assets/units/warrior.png'),
      ],
      [true, false]
    );
    expect(
      "without SP299.PIC, the import goes ahead: the required files' sprites are written, and no icons",
      [
        written.includes('./assets/terrain/land.png'),
        written.includes('./assets/units/warrior.png'),
        written.some((name) => name.includes('/wonders/')),
      ],
      [true, true, false]
    );

    window.close();
  }

  // A first import of Civ1's art right through (#1106): the store holds every sprite once they're written, so the
  //  window says Done and reloads the page to use them. Named in lower case, as some copies' files are.
  {
    const window = civ1Window(),
      written: string[] = [],
      { setAll, hasAllAssets, missingAssets } = store;
    let reloads = 0;

    store.setAll = async (assets: { name: string }[]): Promise<void> => {
      written.push(...assets.map(({ name }) => name));
    };
    store.hasAllAssets = async (): Promise<boolean> =>
      written.includes('./assets/units/warrior.png') &&
      written.includes('./assets/terrain/land.png');
    store.missingAssets = async (): Promise<string[]> =>
      (await store.hasAllAssets()) ? [] : ['./assets/units/warrior.png'];
    (globalThis as any).location = { reload: () => reloads++ };

    await upload(window, [sheet('sp257.pic'), sheet('ter257.pic')]);

    store.setAll = setAll;
    store.hasAllAssets = hasAllAssets;
    store.missingAssets = missingAssets;
    delete (globalThis as any).location;

    expect(
      "a first import of Civ1's art, its files named in lower case: its sprites written, Done said, and the page reloaded",
      [
        written.includes('./assets/units/warrior.png'),
        written.includes('./assets/terrain/land.png'),
        progress(window).textContent,
        progress(window).classList.contains('failed'),
        reloads,
      ],
      [
        true,
        true,
        'Done! Please reload the page to utilize the fresh assets.',
        false,
        1,
      ]
    );

    window.close();
  }

  // Replace existing assets left unticked: a group of sprites already imported isn't cut again. It never was skipped,
  //  as the paths it checked had the definition's index in them (#64).
  {
    const window = civ1Window(),
      written: string[] = [],
      { keys, setAll } = store,
      units = (extractData as any).files['SP257.PIC']['units/'].flatMap(
        (definition: any) =>
          definition.contents.map(
            ({ name }: any) => `./assets/units/${name}.png`
          )
      );

    store.keys = async (): Promise<string[]> => units;
    store.setAll = async (assets: { name: string }[]): Promise<void> => {
      written.push(...assets.map(({ name }) => name));
    };
    (
      window
        .element()
        .querySelector('input[type="checkbox"]') as HTMLInputElement
    ).checked = false;

    await upload(window, [sheet('SP257.PIC'), sheet('TER257.PIC')]);

    store.keys = keys;
    store.setAll = setAll;

    expect(
      'not replacing: the units already imported are skipped, the rest written',
      [
        written.some((name) => units.includes(name)),
        written.includes('./assets/terrain/land.png'),
      ],
      [false, true]
    );

    window.close();
  }

  // ASOUND.CVL (#126), a set of its own (#1063): kept as the file it is, once cvl/Image has read it as the AdLib driver,
  //  under the key the music reads. A made-up driver here: an MZ header, the ID string, and a data segment long enough
  //  with the AdLib's operator table in it.
  {
    const cvl = ({
        id = 'RLND Cvlzatn12-03-91',
        mz = true,
        adlib = true,
      } = {}): File => {
        const header = 0x200,
          ds = header + 0x1e20,
          bytes = new Uint8Array(ds + 0x7400);

        if (mz) {
          bytes.set([0x4d, 0x5a], 0);
        }

        bytes[8] = header / 16;
        bytes.set(
          id.split('').map((c) => c.charCodeAt(0)),
          header + 0x10
        );

        if (adlib) {
          bytes.set(
            [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 16, 17, 18, 19, 20, 21],
            ds + 0x73d8
          );
        }

        return new File([bytes], 'ASOUND.CVL');
      },
      written: { name: string; blob?: Blob }[] = [],
      { setAll, hasAllAssets } = store,
      importWith = async (
        files: File[],
        hasAssets = true,
        window: ImportAssetsWindow = soundWindow()
      ) => {
        written.length = 0;
        store.hasAllAssets = async (): Promise<boolean> => hasAssets;
        await upload(window, files);
        window.close();

        return progress(window).innerText;
      };

    store.setAll = async (assets: { name: string; blob?: Blob }[]) => {
      written.push(...assets);
    };
    // A finished import reloads the page to use what it wrote.
    let reloads = 0;

    (globalThis as any).location = {
      reload: () => {
        reloads++;
      },
    };

    expect(
      'ASOUND.CVL alone, with the sprites already in: it is added, as its own bytes, and the page reloaded',
      [
        await importWith([cvl()]),
        written.map(({ name }) => name),
        written[0]?.blob?.size,
        reloads,
      ],
      [
        'Done! Please reload the page to utilize the fresh assets.',
        ['./sources/ASOUND.CVL'],
        cvl().size,
        1,
      ]
    );
    // Where the page can put an import to use as it is (#673), it does, and isn't reloaded.
    let finished = 0;

    provideImportFinisher(async (): Promise<void> => {
      finished++;
    });

    expect(
      'a finished import is put to use on the page as it is, where that can be, with no reload',
      [await importWith([cvl()]), finished, reloads, currentProgress()],
      ['Done!', 1, 1, null]
    );

    provideImportFinisher(async (): Promise<void> => {
      throw new Error('could not be read again');
    });
    logged.length = 0;

    await importWith([cvl()]);

    expect(
      'and one that cannot be is used by a new page after all, with nothing left waited for',
      [reloads, logged.length > 0, currentProgress()],
      [2, true, null]
    );

    provideImportFinisher(null);

    expect(
      "the key the music reads it from is its manifest's storage with the file's name (#1106)",
      [
        SOUND_DRIVER,
        soundFileKey(civ1Sound, 'ASOUND.CVL') === SOUND_DRIVER,
        soundFileKey({ storage: { prefix: './music/', ext: '.bin' } }, 'X'),
      ],
      ['./sources/ASOUND.CVL', true, './music/X.bin']
    );

    for (const [description, file] of [
      ['not an MZ file', cvl({ mz: false })],
      ["another driver's ID string", cvl({ id: 'Tandy CIVIL 12-02-91' })],
      ['the MT-32 driver, without the AdLib table', cvl({ adlib: false })],
      [
        'too short',
        new File([new Uint8Array([0x4d, 0x5a, 0, 0])], 'ASOUND.CVL'),
      ],
    ] as const) {
      const message = await importWith([file]);

      expect(
        `junk as ASOUND.CVL (${description}): refused by name, nothing written`,
        [message.startsWith('ASOUND.CVL '), written.length],
        [true, 0]
      );
    }

    expect(
      "ASOUND.CVL without Civ1's sprites (#1063): added all the same, as no set's import waits on Civ1's",
      [await importWith([cvl()], false), written.map(({ name }) => name)],
      [
        'Done! Please reload the page to utilize the fresh assets.',
        ['./sources/ASOUND.CVL'],
      ]
    );

    spritesCut = 0;

    expect(
      "the music's window reads ASOUND.CVL alone: Civ1's files chosen with it are left out, and none of the set's files is said so",
      [
        await importWith([sheet('SP257.PIC'), cvl()]),
        written.map(({ name }) => name),
        spritesCut,
        await importWith([sheet('SP257.PIC')]),
        written.length,
      ],
      [
        'Done! Please reload the page to utilize the fresh assets.',
        ['./sources/ASOUND.CVL'],
        0,
        'None of those files is for Civilization’s music (AdLib): choose ASOUND.CVL.',
        0,
      ]
    );

    await importWith(
      [sheet('SP257.PIC'), sheet('TER257.PIC'), cvl()],
      false,
      civ1Window()
    );

    expect(
      "and Civ1's leaves ASOUND.CVL out: its sprites are written, and no sound",
      [
        written.some(({ name }) => name === './assets/units/warrior.png'),
        written.some(({ name }) => name === './sources/ASOUND.CVL'),
      ],
      [true, false]
    );

    // The player's own copy, where there is one: CVL=/path/to/ASOUND.CVL.
    if (process.env.CVL) {
      await importWith([
        new File([readFileSync(process.env.CVL)], 'ASOUND.CVL'),
      ]);

      expect(
        'the real ASOUND.CVL is accepted',
        written.map(({ name }) => name),
        ['./sources/ASOUND.CVL']
      );
    } else {
      process.stdout.write(
        'SKIP import-assets-window: set CVL to the path of ASOUND.CVL to import the real one\n'
      );
    }

    expect('each finished import reloads the page', reloads > 0, true);

    store.setAll = setAll;
    store.hasAllAssets = hasAllAssets;
    delete (globalThis as any).location;
  }

  // Civilization II's sheets (#97): recognised by name, whatever its case, and cut up by the Civ2 extractor. Each sprite
  //  is kept as its PNG under Civ2's pack's key, and the anchors and flag colours in one record beside them. RULES.TXT
  //  is taken and left alone: its units keep their default names. Nothing else changes for a Civ1 import.
  {
    type GridDefinition = {
      path: string;
      x: number;
      y: number;
      width: number;
      height: number;
      columns: number;
      stepX?: number;
      stepY?: number;
      names: (string | null)[];
    };
    type FileDefinition = {
      optional?: boolean;
      grids: GridDefinition[];
      flags?: {
        x: number;
        width: number;
        height: number;
        count: number;
        stepX?: number;
        rows: { name: string; y: number }[];
      };
    };

    const definitions = (
        civ2ExtractData as unknown as {
          files: { [file: string]: FileDefinition };
        }
      ).files,
      SHIELD = 1,
      SIZE = 2,
      POLE = 10,
      // A palette laid out like Civ2's: the last three are "transparent 1, border, transparent 2". The markers are
      //  the extractor's own colours.
      palette: Colour[] = Array.from({ length: 256 }, (_, i): Colour => {
        switch (i) {
          case SHIELD:
            return [0, 0, 255];
          case SIZE:
            return [255, 155, 0];
          case 253:
            return [255, 0, 255];
          case 254:
            return [0, 255, 0];
          case 255:
            return [255, 0, 254];
          default:
            return [i, (i * 7) % 256, (i * 13) % 256];
        }
      }),
      // Every cell of `file` as the extractor will cut it, and the flags, on a sheet just big enough for them. The
      //  sheet is a pattern, so every sprite has something in it and the GIF's dictionary stays small; the first unit
      //  and the first city have marker pixels on their borders, and the flags have a pole every flag shares and
      //  colours of their own.
      civ2Sheet = (file: string, name: string = file): File => {
        const { grids, flags } = definitions[file]!,
          right = Math.max(
            ...grids.map(
              ({ x, width, columns, names, stepX = width + 1 }) =>
                x + (Math.min(columns, names.length) - 1) * stepX + width
            ),
            flags
              ? flags.x +
                  (flags.count - 1) * (flags.stepX ?? flags.width + 1) +
                  flags.width
              : 0
          ),
          bottom = Math.max(
            ...grids.map(
              ({ y, height, columns, names, stepY = height + 1 }) =>
                y + (Math.ceil(names.length / columns) - 1) * stepY + height
            ),
            ...(flags?.rows ?? []).map(({ y }) => y + flags!.height)
          ),
          width = right + 1,
          height = bottom + 1,
          pixels = new Uint8Array(width * height),
          set = (x: number, y: number, index: number) => {
            pixels[y * width + x] = index;
          };

        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            set(x, y, 30 + ((x * 7 + y * 11) % 200));
          }
        }

        if (file === 'UNITS.GIF') {
          // units/settlers, at (1, 1): its shield at (12, 20).
          set(1 + 12, 0, SHIELD);
          set(0, 1 + 20, SHIELD);
        }

        if (file === 'CITIES.GIF') {
          // The first city, at (1, 39): its flag at (5, 7) and its size at (30, 31).
          set(1 + 5, 38, SHIELD);
          set(0, 39 + 7, SHIELD);
          set(1 + 30, 38, SIZE);
          set(0, 39 + 31, SIZE);
        }

        flags?.rows.forEach(({ y }) => {
          for (let flag = 0; flag < flags.count; flag++) {
            const x = flags.x + flag * (flags.stepX ?? flags.width + 1);

            for (let dy = 0; dy < flags.height; dy++) {
              for (let dx = 0; dx < flags.width; dx++) {
                set(
                  x + dx,
                  y + dy,
                  dx < 3 && dy < 3
                    ? 40 + flag
                    : dx < 9 && dy < 9
                    ? 20 + flag
                    : POLE
                );
              }
            }
          }
        });

        return new File(
          [Uint8Array.from(encodeGif({ width, height, palette, pixels }))],
          name
        );
      },
      sheets = Object.fromEntries(
        Object.keys(definitions).map((file) => [file, civ2Sheet(file)])
      ),
      allSprites = Object.values(definitions).flatMap(({ grids }) =>
        grids.flatMap(({ path, names }) =>
          names.flatMap((name) => (name === null ? [] : [path + name]))
        )
      ),
      civ2Key = (name: string): string =>
        `${civ2Pack.storage.prefix}${name}${civ2Pack.storage.ext}`,
      written: { name: string; blob?: Blob }[] = [],
      warned: unknown[][] = [],
      { setAll, hasAllAssets, keys } = store,
      consoleWarn = console.warn,
      importWith = async (
        files: File[],
        hasAssets = true,
        replace = true
      ): Promise<string> => {
        const window = civ2Window();

        written.length = 0;
        spritesCut = 0;
        civ2Encoded = 0;
        store.hasAllAssets = async (): Promise<boolean> => hasAssets;
        (
          window
            .element()
            .querySelector('input[type="checkbox"]') as HTMLInputElement
        ).checked = replace;
        await upload(window, files);
        window.close();

        return progress(window).innerText;
      },
      writtenNames = () => written.map(({ name }) => name),
      metadata = async () => {
        const record = written.find(
          ({ name }) => name === metadataKey(civ2Pack)
        );

        return record?.blob ? JSON.parse(await record.blob.text()) : null;
      };

    store.setAll = async (assets: { name: string; blob?: Blob }[]) => {
      written.push(...assets);
    };
    console.warn = (...args: unknown[]) => warned.push(args);
    (globalThis as any).location = { reload: () => {} };

    expect(
      "Civ2: the sheets the extractor cuts up, the map's four and the ones it marks optional, ICONS.GIF's yield icons among them (#999)",
      [
        civ2MapFiles().sort(),
        civ2OptionalFiles(),
        Object.keys(definitions).filter(
          (file) => definitions[file]!.optional === true
        ),
        Object.keys(definitions).length,
      ],
      [
        ['CITIES.GIF', 'TERRAIN1.GIF', 'TERRAIN2.GIF', 'UNITS.GIF'],
        ['ICONS.GIF', 'PEOPLE.GIF'],
        ['ICONS.GIF', 'PEOPLE.GIF'],
        6,
      ]
    );

    const done = await importWith([
      ...Object.values(sheets),
      new File(['@UNITS\nSettlers, 0\n'], 'RULES.TXT'),
    ]);

    expect(
      "Civ2's sheets alone, with Civ1's sprites already in: every sprite is kept under Civ2's key, as its PNG, and nothing of Civ1's",
      [
        done,
        writtenNames()
          .filter((name) => name !== metadataKey(civ2Pack))
          .sort(),
        written.every(({ blob }) => blob instanceof Blob),
        civ2Encoded,
        spritesCut,
      ],
      [
        'Done! Please reload the page to utilize the fresh assets.',
        allSprites.map(civ2Key).sort(),
        true,
        allSprites.length,
        0,
      ]
    );
    expect(
      'Civ2: the river mouths, the flags and the shield are among them',
      [
        'terrain/river-mouth/ne',
        'terrain/river-mouth/se',
        'terrain/river-mouth/sw',
        'terrain/river-mouth/nw',
        'city/flag',
        'city/flag-2',
        'units/shield',
      ].every((name) => writtenNames().includes(civ2Key(name))),
      true
    );

    const settlers = written.find(
      ({ name }) => name === civ2Key('units/settlers')
    );

    expect(
      "Civ2: a sprite's PNG is drawn from the pixels cut from the sheet",
      await settlers?.blob?.text(),
      // The pattern's index at (1, 1), 48, is the colour (48, 80, 112).
      '64x48 48,80,112,255'
    );

    const stored = await metadata();

    expect(
      "Civ2: the anchors are kept by sprite name, each unit's and city's, with the flags' colours",
      [
        stored?.anchors['units/settlers'],
        stored?.anchors['units/engineers'],
        stored?.anchors['city/stone-bronze/0'],
        stored?.anchors['terrain/desert/base-0'],
        stored?.colours.flag.length,
        stored?.colours.flag[0],
        stored?.colours['flag-2'][1],
      ],
      [
        { shield: { x: 12, y: 20 } },
        {},
        { flag: { x: 5, y: 7 }, size: { x: 30, y: 31 } },
        undefined,
        9,
        {
          primary: palette[20],
          secondary: palette[40],
        },
        {
          primary: palette[21],
          secondary: palette[41],
        },
      ]
    );
    expect(
      'Civ2: RULES.TXT is taken without a word, and not cut up',
      warned,
      []
    );

    expect(
      "Civ2: a sheet's name in any case",
      [
        await importWith([civ2Sheet('UNITS.GIF', 'units.gif')]),
        writtenNames().includes(civ2Key('units/settlers')),
      ],
      ['Done! Please reload the page to utilize the fresh assets.', true]
    );

    expect(
      "Civ2's sheets without Civ1's sprites (#1063): read all the same, as no set's import waits on Civ1's",
      [
        (await importWith([sheets['UNITS.GIF']!], false)).startsWith(
          'Please provide all files'
        ),
        writtenNames().includes(civ2Key('units/settlers')),
      ],
      [false, true]
    );

    warned.length = 0;

    await importWith([sheet('SP257.PIC'), sheets['UNITS.GIF']!]);

    expect(
      "Civ2's window reads its own sheets alone: Civ1's files chosen with them are left out, with a warning",
      [
        writtenNames().includes('./assets/units/warrior.png'),
        writtenNames().includes(civ2Key('units/settlers')),
        writtenNames().includes(metadataKey(civ2Pack)),
        spritesCut,
        warned.map(([message]) => message),
      ],
      [false, true, true, 0, ['No definitions found for SP257.PIC, skipping.']]
    );
    expect(
      'and none of its files chosen: it says so, and writes nothing',
      [
        await importWith([sheet('SP257.PIC'), sheet('TER257.PIC')]),
        written.length,
      ],
      [
        'None of those files is for Civilization II: choose TERRAIN1.GIF, TERRAIN2.GIF, UNITS.GIF, CITIES.GIF, ICONS.GIF, or PEOPLE.GIF.',
        0,
      ]
    );

    // An import of some of the sheets keeps what an earlier one said about the others.
    store.readMetadata = async () => ({
      anchors: {
        'city/stone-bronze/0': { flag: { x: 1, y: 2 } },
        'units/settlers': { shield: { x: 0, y: 0 } },
      },
      colours: { flag: [{ primary: [1, 2, 3], secondary: [4, 5, 6] }] },
    });

    await importWith([sheets['UNITS.GIF']!]);

    const merged = await metadata();

    expect(
      "Civ2: a later import of one sheet keeps the others' anchors and colours, and replaces its own",
      [
        merged?.anchors['city/stone-bronze/0'],
        merged?.anchors['units/settlers'],
        merged?.colours.flag,
      ],
      [
        { flag: { x: 1, y: 2 } },
        { shield: { x: 12, y: 20 } },
        [{ primary: [1, 2, 3], secondary: [4, 5, 6] }],
      ]
    );

    store.readMetadata = async (): Promise<null> => null;

    // Not replacing: a grid of sprites already imported, with their anchors, isn't cut again, and a sheet with nothing
    //  new isn't read.
    const units = definitions['UNITS.GIF']!.grids[0]!.names.flatMap((name) =>
        name === null ? [] : [civ2Key(`units/${name}`)]
      ),
      full = stored,
      without = (change: (metadata: any) => void): (() => Promise<unknown>) => {
        const metadata = JSON.parse(JSON.stringify(full));

        change(metadata);

        return async () => metadata;
      };

    store.readMetadata = async () => full;
    store.keys = async (): Promise<string[]> => units;

    await importWith([sheets['UNITS.GIF']!], true, false);

    expect(
      'Civ2, not replacing: the units already imported are skipped, the shields cut',
      [
        writtenNames().some((name) => units.includes(name)),
        writtenNames().includes(civ2Key('units/shield')),
      ],
      [false, true]
    );

    store.keys = async (): Promise<string[]> => allSprites.map(civ2Key);

    await importWith([sheets['UNITS.GIF']!], true, false);

    expect(
      'Civ2, not replacing, with everything in: nothing is written, not even the anchors',
      [written.length, civ2Encoded],
      [0, 0]
    );

    // ICONS.GIF, the yield icons (#999): optional, so imported on its own it stores its icons and nothing else, and
    //  isn't read again once they're in.
    const icons = definitions['ICONS.GIF']!.grids.flatMap(({ path, names }) =>
      names.flatMap((name) => (name === null ? [] : [civ2Key(path + name)]))
    );

    store.readMetadata = async (): Promise<null> => null;
    store.keys = async (): Promise<string[]> =>
      allSprites.map(civ2Key).filter((name) => !icons.includes(name));

    const iconsDone = await importWith([sheets['ICONS.GIF']!], true, false);

    expect(
      "Civ2: ICONS.GIF on its own, not replacing, with the map's sprites in: its 86 icons, meters and pictures are stored, and no record of anchors, as it has none to give",
      [iconsDone, writtenNames().sort(), civ2Encoded],
      [
        'Done! Please reload the page to utilize the fresh assets.',
        [...icons].sort(),
        86,
      ]
    );
    expect(
      'Civ2: the icons are the 14 px ones and the small 10 px ones, by the names the yields take',
      icons
        .map((name) => name.slice(civ2Pack.storage.prefix.length, -4))
        .filter((name) => /^icons\/(small\/)?[a-z]+$/.test(name)),
      [
        'icons/food',
        'icons/shield',
        'icons/trade',
        'icons/luxury',
        'icons/gold',
        'icons/science',
        'icons/small/food',
        'icons/small/shield',
        'icons/small/trade',
        'icons/small/luxury',
        'icons/small/gold',
        'icons/small/science',
      ]
    );
    expect(
      "Civ2, not replacing: ICONS.GIF is wanted only while its icons aren't all in",
      [
        civ2Definition({ name: 'icons.gif' }, allSprites.map(civ2Key), false),
        civ2Definition(
          { name: 'ICONS.GIF' },
          allSprites
            .map(civ2Key)
            .filter((name) => name !== civ2Key('icons/small/trade')),
          false
        )?.grids.map(({ path }) => path),
      ],
      [null, ['icons/small/']]
    );

    store.keys = async (): Promise<string[]> => allSprites.map(civ2Key);

    // A unit's anchors missing from the record: the units are cut again for them, and the rest kept.
    store.readMetadata = without((metadata) => {
      delete metadata.anchors['units/settlers'];
    });

    await importWith([sheets['UNITS.GIF']!], true, false);

    const recut = await metadata();

    expect(
      "Civ2, not replacing: a grid whose anchors the record hasn't got is cut again, and only that one",
      [
        writtenNames().includes(civ2Key('units/settlers')),
        writtenNames().includes(civ2Key('units/shield')),
        recut?.anchors['units/settlers'],
        recut?.anchors['city/stone-bronze/0'],
      ],
      [
        true,
        false,
        { shield: { x: 12, y: 20 } },
        { flag: { x: 5, y: 7 }, size: { x: 30, y: 31 } },
      ]
    );

    // The flags' colours missing: they are read again, and no sprite cut.
    store.readMetadata = without((metadata) => {
      delete metadata.colours['flag-2'];
    });

    await importWith([sheets['CITIES.GIF']!], true, false);

    expect(
      "Civ2, not replacing: colours the record hasn't got are read again, without cutting a sprite",
      [writtenNames(), (await metadata())?.colours['flag-2']?.length],
      [[metadataKey(civ2Pack)], 9]
    );

    // Only the colours wanted, from a sheet that isn't laid out as Civ2's: refused by name, as a sheet whose sprites
    //  are cut would be, rather than its empty flags stored as colours.
    for (const [description, palette] of [
      [
        'two colours',
        [
          [0, 0, 0],
          [255, 255, 255],
        ] as Colour[],
      ],
      [
        '256 colours, one pixel',
        Array.from({ length: 256 }, (): Colour => [0, 0, 0]),
      ],
    ] as const) {
      const tiny = new File(
        [
          Uint8Array.from(
            encodeGif({ width: 1, height: 1, palette, pixels: [0] })
          ),
        ],
        'CITIES.GIF'
      );

      expect(
        `Civ2, only the colours wanted, from a one-pixel GIF (${description}): refused by name, nothing written`,
        [
          (await importWith([tiny], true, false)).startsWith(
            "CITIES.GIF doesn't look like a supported Civilization file"
          ),
          written.length,
        ],
        [true, 0]
      );
    }

    // Colours already kept and a city sprite missing: the sprite is cut, and the kept colours aren't read again from
    //  this sheet, whose flags (left as they are) they might not match.
    const keptColours = Object.fromEntries(
      Object.entries(full.colours).map(([row, flags]) => [
        row,
        (flags as unknown[]).map(() => ({
          primary: [1, 2, 3],
          secondary: [4, 5, 6],
        })),
      ])
    );

    store.readMetadata = without((metadata) => {
      metadata.colours = keptColours;
    });
    store.keys = async (): Promise<string[]> =>
      allSprites
        .map(civ2Key)
        .filter((key) => key !== civ2Key('city/stone-bronze/0'));

    await importWith([sheets['CITIES.GIF']!], true, false);

    expect(
      'Civ2, not replacing, colours kept: a missing city is cut, and the colours are left as they were',
      [
        writtenNames().includes(civ2Key('city/stone-bronze/0')),
        writtenNames().includes(civ2Key('city/flag')),
        (await metadata())?.colours,
      ],
      [true, false, keptColours]
    );

    store.keys = async (): Promise<string[]> => allSprites.map(civ2Key);

    // A record that can't be read: every grid with anchors in the sheets chosen is cut again, rather than a part of the
    //  record written over it.
    store.readMetadata = async () => {
      throw new SyntaxError('Unexpected end of JSON input');
    };

    await importWith(
      [sheets['UNITS.GIF']!, sheets['CITIES.GIF']!],
      true,
      false
    );

    const rewritten = await metadata();

    expect(
      "Civ2, not replacing: a record that can't be read has every grid with anchors cut again, and only those",
      [
        writtenNames().includes(civ2Key('units/settlers')),
        writtenNames().includes(civ2Key('city/stone-bronze/0')),
        writtenNames().includes(civ2Key('units/shield')),
        writtenNames().includes(civ2Key('map/fortify')),
        rewritten?.anchors['units/settlers'],
        rewritten?.anchors['city/modern-alt/walled-3'],
        rewritten?.colours.flag.length,
      ],
      [true, true, false, false, { shield: { x: 12, y: 20 } }, {}, 9]
    );

    store.readMetadata = async (): Promise<null> => null;
    store.keys = keys;

    expect(
      'Civ2: a file named as a sheet that is not one is refused by name, and nothing is written',
      [
        (await importWith([new File(['not a GIF'], 'UNITS.GIF')])).startsWith(
          "UNITS.GIF doesn't look like a supported Civilization file"
        ),
        written.length,
      ],
      [true, 0]
    );

    const whole = await sheets['UNITS.GIF']!.arrayBuffer(),
      truncated = () =>
        new File([whole.slice(0, whole.byteLength / 2)], 'UNITS.GIF');

    expect(
      'Civ2: a sheet cut short is refused by name, and nothing is written',
      [
        (await importWith([truncated()])).startsWith(
          "UNITS.GIF doesn't look like a supported Civilization file"
        ),
        written.length,
      ],
      [true, 0]
    );

    // What the window says of Civ2's art (#97): nothing until some is imported, then whether it's complete, naming the
    //  sheets still to import, and the page left to reload when it isn't.
    const { importedCount, missingAssets, readMetadata } = store,
      civ2Required = civ2Json.assets.required,
      fullMetadata = {
        anchors: Object.fromEntries(
          allSprites
            .filter((name) => /^(units|city)\//.test(name))
            .map((name) => [name, { shield: { x: 1, y: 1 } }])
        ),
        colours: {
          flag: [{ primary: [243, 0, 0], secondary: [167, 0, 0] }],
          'flag-2': [{ primary: [167, 0, 0], secondary: [243, 0, 0] }],
        },
      },
      civ2State = (imported: number, missing: string[], metadata: unknown) => {
        store.importedCount = async (pack?: { id: string }) =>
          pack?.id === 'civ2' ? imported : 0;
        store.missingAssets = async (pack?: { id: string }) =>
          pack?.id === 'civ2' ? missing.map(civ2Key) : [];
        store.readMetadata = async () => metadata;
      },
      statusOf = (window: ImportAssetsWindow): string | null => {
        const element = window
          .element()
          .querySelector('p.pack-status') as HTMLElement;

        return element.hasAttribute('hidden') ? null : element.textContent;
      },
      settle = () => new Promise((resolve) => setTimeout(resolve, 10)),
      opened = async (): Promise<string | null> => {
        const window = civ2Window();

        await settle();
        window.close();

        return statusOf(window);
      };

    let civ2Reloads = 0;

    (globalThis as any).location = { reload: () => civ2Reloads++ };

    civ2State(0, civ2Required, null);

    expect(
      'Civ2 status: nothing is said before any of its art is imported, as it is optional',
      await opened(),
      null
    );

    // ICONS.GIF alone (#999): some of Civ2's art is in, so the window says the map's sheets are still to import, and
    //  not ICONS.GIF.
    civ2State(civ2Json.assets.optional.length, civ2Required, null);

    expect(
      "Civ2 status: with only ICONS.GIF's icons in, the map's four sheets are still to import",
      await opened(),
      'Civilization II’s map art is not complete yet: add TERRAIN1.GIF, TERRAIN2.GIF, UNITS.GIF, and CITIES.GIF to draw the isometric map with it.'
    );

    civ2State(civ2Required.length, [], fullMetadata);

    expect(
      'Civ2 status: with every sprite and the record of their anchors, it is complete',
      await opened(),
      'Civilization II’s map art is imported: new games on the isometric map are drawn with it.'
    );
    expect(
      'Civ2 status: ICONS.GIF is never a sheet still to import, as the map can do without it (#999): not with everything the map needs in, nor with nothing in',
      [
        civ2FilesToImport([], fullMetadata as any),
        civ2FilesToImport(civ2Required, null),
        // Its icons and pictures (ICONS.GIF, #1052), and its citizens (M2c, PEOPLE.GIF): optional too.
        civ2Json.assets.optional.every((name) =>
          ['icons/', 'people/', 'buildings/', 'wonders/'].some((prefix) =>
            name.startsWith(prefix)
          )
        ),
      ],
      [[], ['TERRAIN1.GIF', 'TERRAIN2.GIF', 'UNITS.GIF', 'CITIES.GIF'], true]
    );

    civ2State(
      civ2Required.length - 2,
      ['units/settlers', 'terrain/coast/n-011'],
      fullMetadata
    );

    expect(
      'Civ2 status: the sheets holding its missing sprites are named',
      await opened(),
      'Civilization II’s map art is not complete yet: add TERRAIN2.GIF and UNITS.GIF to draw the isometric map with it.'
    );

    // Flag colours the map can't draw a flag from, held to the installer's rule (`isFlagRow`): CITIES.GIF to import
    //  again, and choosing it cuts the flags again rather than keeping them.
    const badFlags = [
      [],
      [{ primary: 'red' }],
      [{ primary: [243, 0, 0], secondary: [300, 0, 0] }],
    ];
    const badStatuses: (string | null)[] = [];

    for (const flag of badFlags) {
      civ2State(civ2Required.length, [], {
        ...fullMetadata,
        colours: { ...fullMetadata.colours, flag },
      });
      badStatuses.push(await opened());
    }

    expect(
      "Civ2 status: a record whose flags' colours can't be drawn from isn't complete, and CITIES.GIF is to import again",
      badStatuses,
      badFlags.map(
        () =>
          'Civilization II’s map art is not complete yet: add CITIES.GIF to draw the isometric map with it.'
      )
    );
    expect(
      "Civ2: choosing CITIES.GIF again with such a record cuts its flags again, even without replacing what's there",
      badFlags.map(
        (flag) =>
          civ2Definition(
            { name: 'CITIES.GIF' },
            allSprites.map(civ2Key),
            false,
            {
              ...fullMetadata,
              colours: { ...fullMetadata.colours, flag },
            } as any
          )?.flags !== undefined
      ),
      [true, true, true]
    );
    expect(
      'Civ2: and with good colours kept, the flags are left as they are',
      civ2Definition(
        { name: 'CITIES.GIF' },
        allSprites.map(civ2Key),
        false,
        fullMetadata as any
      )?.flags,
      undefined
    );

    civ2State(civ2Required.length, [], 'unreadable');

    expect(
      "Civ2 status: a record of anchors that can't be read names the sheets that say them",
      await opened(),
      'Civilization II’s map art is not complete yet: add UNITS.GIF and CITIES.GIF to draw the isometric map with it.'
    );

    civ2State(
      civ2Required.length - 2,
      ['units/settlers', 'terrain/coast/n-011'],
      fullMetadata
    );
    civ2Reloads = 0;

    {
      const window = civ2Window();

      written.length = 0;
      store.hasAllAssets = async (): Promise<boolean> => true;
      await upload(window, [sheets['TERRAIN1.GIF']!]);
      window.close();

      expect(
        "Civ2 status: an import that leaves its art incomplete names the sheets still to import, and the page isn't reloaded from under it, so files can be chosen again",
        [
          progress(window).innerText,
          statusOf(window),
          civ2Reloads,
          fileInput(window).hasAttribute('disabled'),
          (
            window
              .element()
              .querySelector('.file-picker button') as HTMLButtonElement
          ).disabled,
        ],
        [
          'Done! Please reload the page to utilize the fresh assets.',
          'Civilization II’s map art is not complete yet: add TERRAIN2.GIF and UNITS.GIF to draw the isometric map with it.',
          0,
          false,
          false,
        ]
      );
    }

    civ2State(civ2Required.length, [], fullMetadata);

    {
      const window = civ2Window();

      await upload(window, [sheets['UNITS.GIF']!]);
      window.close();

      expect(
        'Civ2 status: an import that completes it says so, and reloads to use it',
        [statusOf(window), civ2Reloads],
        [
          'Civilization II’s map art is imported: new games on the isometric map are drawn with it.',
          1,
        ]
      );
    }

    store.importedCount = importedCount;
    store.missingAssets = missingAssets;
    store.readMetadata = readMetadata;
    store.setAll = setAll;
    store.hasAllAssets = hasAllAssets;
    console.warn = consoleWarn;
    delete (globalThis as any).location;
  }

  // The library (#1063): the map's art by grid, the themes and the sound, each set saying what it gives, where it comes
  //  from and whether it's ready, with its own import, in any order; and with the browser keeping nothing for this site
  //  (#850), every import is disabled. Each installed map set can be chosen for its grid.
  {
    // As the page starts: Civ1's installed (the store below says what it holds), and the pixel art, which ships.
    installTilesets({});

    // A set that comes with civ.one, with a licence, as later ones will: it is ready without an import.
    registerSoundSet({
      schema: 1,
      kind: 'sound',
      id: 'test-chimes',
      name: 'Test chimes',
      source: 'hosted',
      licence: {
        name: 'CC BY 4.0',
        url: 'https://example.com/licence',
        attribution: 'By A. Composer',
      },
      storage: { prefix: './sources/', ext: '' },
    });
    // One whose licence isn't at an https: address: named, not linked.
    registerSoundSet({
      schema: 1,
      kind: 'sound',
      id: 'test-bells',
      name: 'Test bells',
      source: 'hosted',
      licence: { name: 'Odd licence', url: 'javascript:alert(1)' },
      storage: { prefix: './sources/', ext: '' },
    });

    const civ1Keys = (file: string): string[] =>
        Object.entries(
          (extractData as any).files[file] as {
            [path: string]: { contents: { name: string }[] }[];
          }
        ).flatMap(([path, definitions]) =>
          definitions.flatMap(({ contents }) =>
            contents.map(({ name }) => `./assets/${path}${name}.png`)
          )
        ),
      civ2Sprites = Object.values(
        (civ2ExtractData as any).files as {
          [file: string]: { grids: { path: string; names: string[] }[] };
        }
      ).flatMap(({ grids }) =>
        grids.flatMap(({ path, names }) =>
          names.flatMap((name) =>
            name === null ? [] : [`./assets/civ2/${path}${name}.png`]
          )
        )
      ),
      civ2Metadata = {
        anchors: Object.fromEntries(
          civ2Sprites
            .map((key) => key.slice('./assets/civ2/'.length, -'.png'.length))
            .filter((name) => /^(units|city)\//.test(name))
            .map((name) => [name, { shield: { x: 1, y: 1 } }])
        ),
        colours: {
          flag: [{ primary: [243, 0, 0], secondary: [167, 0, 0] }],
          'flag-2': [{ primary: [167, 0, 0], secondary: [243, 0, 0] }],
        },
      },
      { importedCount, usable } = store,
      // What the store holds: Civ1's sprites (with SP299.PIC's or not), Civ2's (all, some, or none) and the music.
      holds = ({
        civ1 = 'none',
        civ2 = 'none',
        sound = false,
        canStore = true,
      }: {
        civ1?: 'none' | 'partial' | 'required' | 'all';
        civ2?: 'none' | 'some' | 'all';
        sound?: boolean;
        canStore?: boolean;
      }): void => {
        const civ1Stored =
            civ1 === 'none'
              ? []
              : [
                  // Partly: all but a unit SP257.PIC holds, as after an extractor that gained one.
                  ...civ1Keys('SP257.PIC').filter(
                    (key) =>
                      civ1 !== 'partial' || key !== './assets/units/warrior.png'
                  ),
                  ...civ1Keys('TER257.PIC'),
                  ...(civ1 === 'all' ? civ1Keys('SP299.PIC') : []),
                ],
          // Some of Civ2's: all but a unit and a coast quarter, and none of the icons or citizens.
          civ2Missing =
            civ2 === 'all'
              ? []
              : civ2 === 'some'
              ? ['units/settlers', 'terrain/coast/n-011'].map(
                  (name) => `./assets/civ2/${name}.png`
                )
              : civ2Json.assets.required.map(
                  (name: string) => `./assets/civ2/${name}.png`
                ),
          civ2Stored =
            civ2 === 'all'
              ? civ2Sprites
              : civ2 === 'some'
              ? civ2Sprites.filter(
                  (key) =>
                    !civ2Missing.includes(key) &&
                    !/\/(icons|people)\//.test(key)
                )
              : [],
          missing: { [id: string]: string[] } = {
            civ1:
              civ1 === 'none' || civ1 === 'partial'
                ? ['./assets/units/warrior.png']
                : [],
            civ2: civ2Missing,
          };

        store.keys = async (): Promise<string[]> => [
          ...civ1Stored,
          ...civ2Stored,
          ...(sound ? ['./sources/ASOUND.CVL'] : []),
        ];
        store.importedCount = async (pack?: { id: string }) =>
          (pack?.id ?? 'civ1') === 'civ1'
            ? civ1Stored.length
            : civ2Stored.length;
        store.missingAssets = async (pack?: { id: string }) =>
          missing[pack?.id ?? 'civ1'] ?? [];
        store.hasAllAssets = async (pack?: { id: string }) =>
          (missing[pack?.id ?? 'civ1'] ?? []).length === 0;
        store.readMetadata = async () =>
          civ2 === 'none' ? null : civ2Metadata;
        assetStore.usable = async () => canStore;
      },
      settle = () => new Promise((resolve) => setTimeout(resolve, 10)),
      entryOf = (library: LibraryWindow, id: string) => {
        const entry = library
            .element()
            .querySelector(`[data-set="${id}"]`) as HTMLElement,
          button = entry.querySelector(
            '.actions button'
          ) as HTMLButtonElement | null;

        return {
          entry,
          status: entry.querySelector('.status')?.textContent ?? null,
          button: button?.textContent ?? null,
          disabled: button?.disabled ?? null,
        };
      },
      opened = async (): Promise<LibraryWindow> => {
        const library = new LibraryWindow();

        await settle();

        return library;
      };

    holds({});

    let library = await opened();

    const texts = (selector: string): string[] =>
      Array.from(
        library.element().querySelectorAll(selector),
        (element) => element.textContent ?? ''
      );

    expect(
      'the library is Art and sound: map art by grid, themes and sound',
      [
        library.element().querySelector('h3')?.textContent,
        texts('.library-section h4'),
        texts('[data-section="map"] h5'),
        Array.from(
          library.element().querySelectorAll('[data-section="map"] [data-set]'),
          (entry) => (entry as HTMLElement).dataset.set
        ),
        Array.from(
          library
            .element()
            .querySelectorAll('[data-section="sound"] [data-set]'),
          (entry) => (entry as HTMLElement).dataset.set
        ),
      ],
      [
        'Art and sound',
        ['Map art', 'Themes', 'Sound'],
        ['Square', 'Isometric', 'Hex'],
        ['civ1', 'civ1-pixelart', 'civ2', 'iso-pixelart', 'hex-pixelart'],
        ['civ1-adlib', 'test-chimes', 'test-bells'],
      ]
    );
    // Hex is offered to every new game (#1122), so its art is listed with the rest.
    expect(
      'hex is listed with the hexagonal pixel art, ready as it ships',
      [
        entryOf(library, 'hex-pixelart').status,
        entryOf(library, 'hex-pixelart').entry.querySelector('.name')
          ?.textContent,
      ],
      ['Ready', 'Pixel art (hexagonal)']
    );
    expect(
      'and the isometric grid with the isometric pixel art, ready as it ships, beside Civilization II’s',
      [
        entryOf(library, 'iso-pixelart').status,
        entryOf(library, 'iso-pixelart').entry.querySelector('.name')
          ?.textContent,
      ],
      ['Ready', 'Pixel art (isometric)']
    );

    expect(
      'each set says its name, what it gives, and where it comes from',
      ['civ1', 'civ2', 'civ1-adlib', 'test-chimes'].map((id) => {
        const { entry } = entryOf(library, id);

        return [
          entry.querySelector('.name')?.textContent,
          Array.from(
            entry.querySelectorAll('.provides span'),
            (span) => span.textContent
          ),
          entry.querySelector('.source')?.textContent,
        ];
      }),
      [
        [
          'Civilization',
          ['Square map art', 'Interface art'],
          'From your copy of Civilization',
        ],
        [
          'Civilization II',
          ['Isometric map art'],
          'From your copy of Civilization II',
        ],
        [
          'Civilization’s music (AdLib)',
          ['Music'],
          'From your copy of Civilization',
        ],
        [
          'Test chimes',
          ['Music'],
          'Comes with civ.one · License: CC BY 4.0 · By A. Composer',
        ],
      ]
    );
    expect(
      'a set that comes with civ.one is ready, links its licence, and has nothing to import',
      [
        entryOf(library, 'test-chimes').status,
        (
          entryOf(library, 'test-chimes').entry.querySelector(
            '.source a'
          ) as HTMLAnchorElement
        ).href,
        entryOf(library, 'test-chimes').button,
      ],
      ['Ready', 'https://example.com/licence', null]
    );
    // Where the 3D map is chosen: its units' set, 0 A.D.'s, which ships with civ.one, in a section of its own,
    //  with its licence linked and the credit it asks for. None where it didn't.
    {
      const with3D = new LibraryWindow({}, { search: '', map3d: true }),
        without = new LibraryWindow({}, { search: '', map3d: false }),
        // Asked to try another set, which the map draws with instead.
        trying = new LibraryWindow(
          {},
          { search: '?models=/sets/other/manifest.json', map3d: true }
        );

      await settle();

      const section = with3D
          .element()
          .querySelector('[data-section="models"]') as HTMLElement | null,
        units = section?.querySelector('[data-set="0ad-ancient"]');

      expect(
        'asked for the 3D map, the library lists its units’ set, which ships with civ.one, with its licence linked and the credit it asks for, its addresses linked; not otherwise, nor where another set’s asked for',
        [
          section?.querySelector('h4')?.textContent,
          units?.querySelector('.name')?.textContent,
          Array.from(
            units?.querySelectorAll('.provides span') ?? [],
            (span) => span.textContent
          ),
          units?.querySelector('.status')?.textContent,
          (units?.querySelector('.source a') as HTMLAnchorElement | null)?.href,
          units?.querySelector('.source')?.textContent,
          without.element().querySelector('[data-section="models"]'),
          trying.element().querySelector('[data-section="models"]'),
          Array.from(
            units?.querySelectorAll('.source a') ?? [],
            (link) => (link as HTMLAnchorElement).href
          ),
        ],
        [
          'Units on the 3D map',
          '0 A.D.: ancient units, plants, Wonders and buildings',
          ['Units for the 3D map'],
          'Ready',
          'https://creativecommons.org/licenses/by-sa/3.0/',
          "Comes with civ.one · License: CC BY-SA 3.0 · Copyright (C) 2009 Wildfire Games. Adapted from 0 A.D. by Wildfire Games (https://www.wildfiregames.com/), CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/): posed, put together, converted and atlased by dom111, some turned and cut at the ground, some simplified, their textures baked afresh, some with their owner's colour taken off, and the Norman Conquest's with their clothes dyed or painted over, and dressed in parts made by dom111.",
          null,
          null,
          [
            'https://creativecommons.org/licenses/by-sa/3.0/',
            'https://www.wildfiregames.com/',
            'https://creativecommons.org/licenses/by-sa/3.0/',
          ],
        ]
      );

      // Beside it, the realistic units, made for civ.one and adapted from their authors', which ship with civ.one too.
      const credited = section?.querySelector('[data-set="realistic-by"]'),
        credits = credited?.querySelector('details.credits'),
        first = credits?.querySelector('li');

      expect(
        'asked for the 3D map, the library lists every set of units that ships with civ.one, 0 A.D.’s first, then the realistic ones, each with its licence linked and the credit it gives',
        [
          Array.from(
            section?.querySelectorAll('[data-set]') ?? [],
            (entry) => (entry as HTMLElement).dataset.set
          ),
          credited?.querySelector('.name')?.textContent,
          credited?.querySelector('.status')?.textContent,
          credited?.querySelector('.source')?.textContent,
          Array.from(
            credited?.querySelectorAll('.source a') ?? [],
            (link) => (link as HTMLAnchorElement).href
          ),
        ],
        [
          ['0ad-ancient', 'realistic-cc0', 'realistic-by'],
          'Realistic: CC BY',
          'Ready',
          "Comes with civ.one · License: CC BY 4.0 · Models by the authors listed at https://github.com/civ-clone/models-realistic-by/blob/main/CREDITS.md, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/): reduced, rebaked, assembled, given their owner's colour and converted by dom111.",
          [
            'https://creativecommons.org/licenses/by/4.0/',
            'https://github.com/civ-clone/models-realistic-by/blob/main/CREDITS.md',
            'https://creativecommons.org/licenses/by/4.0/',
          ],
        ]
      );

      // And whose work each is made from, as its manifest credits each (D3), in a list the player opens: each work
      //  linked, its author, and its licence linked.
      expect(
        'each set lists whose work it’s made from, closed until opened: each work linked, by its author, under its licence, linked',
        [
          Array.from(section?.querySelectorAll('[data-set]') ?? [], (entry) => [
            (entry as HTMLElement).dataset.set,
            entry.querySelector('details.credits summary')?.textContent,
            entry.querySelectorAll('details.credits li').length,
          ]),
          (credits as HTMLDetailsElement | null)?.open,
          first?.textContent,
          Array.from(first?.querySelectorAll('a') ?? [], (link) => [
            link.href,
            link.target,
            link.rel,
          ]),
        ],
        [
          [
            ['0ad-ancient', 'Credits (1)', 1],
            ['realistic-cc0', 'Credits (9)', 9],
            ['realistic-by', 'Credits (62)', 62],
          ],
          false,
          'Business Man - Low Polygon game character by manoeldarochadeoliveira · CC BY 4.0',
          [
            [
              'https://sketchfab.com/3d-models/business-man-low-polygon-game-character-b6f6740f883b4749abac47af0045a9dd',
              '_blank',
              'noopener noreferrer',
            ],
            [
              'https://creativecommons.org/licenses/by/4.0/',
              '_blank',
              'noopener noreferrer',
            ],
          ],
        ]
      );

      // Every credit listed as its manifest gives it: the work, by its author, under its licence, as text, the work and
      //  licence linked where they're at https: addresses.
      expect(
        'every credit is listed, each as its manifest gives it, linked where it’s at an https: address',
        Array.from(credits?.querySelectorAll('li') ?? [], (item) => [
          item.textContent,
          Array.from(item.querySelectorAll('a'), (link) => link.href),
          item.querySelectorAll('*').length - item.querySelectorAll('a').length,
        ]),
        creditedUnits.credits.map(({ work, author, url, licence }) => [
          `${work} by ${author} · ${licence.name}`,
          [url, licence.url],
          0,
        ])
      );

      // The line is one translation, so a language can put its parts in its own order (#1325).
      {
        const { work, author, licence } = creditedUnits.credits[0]!,
          line = i18next.getResource('en', 'default', 'LibraryWindow.credit');

        i18next.addResource(
          'en',
          'default',
          'LibraryWindow.credit',
          '{{author}}: “{{work}}” ({{licence}})'
        );

        try {
          const turned = new LibraryWindow({}, { search: '', map3d: true });

          await settle();

          const item = turned
            .element()
            .querySelector('[data-set="realistic-by"] details.credits li');

          expect(
            'a translation can put a credit’s work, author and licence in its own order',
            [item?.textContent, item?.querySelectorAll('a').length],
            [`${author}: “${work}” (${licence.name})`, 2]
          );
          turned.close();
        } finally {
          i18next.addResource('en', 'default', 'LibraryWindow.credit', line);
        }
      }

      // A credit whose words are markup, or have an apostrophe, says them as they are; and one whose work or licence
      //  isn't at an https: address names it, not links it: a manifest's words aren't markup, nor its addresses scripts.
      {
        const credit = creditedUnits.credits[0]!,
          { work, author, url, licence } = credit;

        try {
          credit.work = "<b>Work</b> & co's";
          credit.author = "<img src=x onerror=alert(1)> O'Brien";
          credit.url = 'javascript:alert(1)';
          credit.licence = {
            name: "<i>Licence</i> d'auteur",
            url: 'http://example.com/<b>licence</b>',
          };

          const odd = new LibraryWindow({}, { search: '', map3d: true });

          await settle();

          const item = odd
            .element()
            .querySelector('[data-set="realistic-by"] details.credits li');

          expect(
            'a credit’s words are said as they are, not as markup, and one not at an https: address is named, not linked',
            [
              Array.from(item?.querySelectorAll('*') ?? [], ({ tagName }) =>
                tagName.toLowerCase()
              ),
              item?.textContent,
            ],
            [
              ['span', 'span'],
              "<b>Work</b> & co's by <img src=x onerror=alert(1)> O'Brien · <i>Licence</i> d'auteur",
            ]
          );
          odd.close();
        } finally {
          Object.assign(credit, { work, author, url, licence });
        }
      }
      with3D.close();
      without.close();
      trying.close();
    }
    expect(
      "a licence that isn't at an https: address is named, not linked",
      [
        entryOf(library, 'test-bells').entry.querySelector('.source a'),
        entryOf(library, 'test-bells').entry.querySelector('.source')
          ?.textContent,
      ],
      [null, 'Comes with civ.one · License: Odd licence']
    );
    expect(
      "nothing imported: each set says so, and each can be imported, none waiting on Civ1's",
      ['civ1', 'civ2', 'civ1-adlib'].map((id) => {
        const { status, button, disabled } = entryOf(library, id);

        return [status, button, disabled];
      }),
      [
        ['Not imported', 'Import…', false],
        ['Not imported', 'Import…', false],
        ['Not imported', 'Import…', false],
      ]
    );

    library.close();

    // Each import is named for its set; each status is said as it changes.
    {
      const civ2 = entryOf(library, 'civ2').entry,
        importButton = civ2.querySelector('.actions button') as HTMLElement;

      expect(
        'each Import… is named for its set, and each status is a polite live region',
        [
          importButton.getAttribute('aria-label'),
          civ2.querySelector('.status')?.getAttribute('aria-live'),
        ],
        ['Import Civilization II', 'polite']
      );
    }

    // The map's art for each grid (#1063): each installed set has Use for its grid, the one drawn with marked.
    {
      library = await opened();

      const uses = (grid = 'square') =>
          ['civ1', 'civ1-pixelart', 'civ2'].map((id) => {
            const { entry } = entryOf(library, id),
              use = entry.querySelector(
                '.actions button[aria-label$="maps"]'
              ) as HTMLButtonElement | null,
              inUse = entry.querySelector('.in-use') as HTMLElement | null;

            return use === null
              ? null
              : [
                  use.textContent,
                  use.getAttribute('aria-label'),
                  use.getAttribute('aria-disabled'),
                  inUse === null || inUse.hidden ? null : inUse.textContent,
                  mapTileset(grid).id === id,
                ];
          }),
        pixelArtUse = entryOf(library, 'civ1-pixelart').entry.querySelector(
          '.actions button'
        ) as HTMLButtonElement;

      expect(
        "each installed map set has Use for its grid, named for it, Civilization's marked in use until another is chosen, and none for Civ2's, not installed",
        [uses(), entryOf(library, 'civ1-pixelart').status],
        [
          [
            [
              'Use for square maps',
              'Use Civilization for square maps',
              'true',
              'In use for square maps',
              true,
            ],
            [
              'Use for square maps',
              'Use Pixel art for square maps',
              'false',
              null,
              false,
            ],
            null,
          ],
          'Ready',
        ]
      );

      // Its sheet fetched first, as a game on the grid draws with it at once (#1118): here, at once.
      const { loadHostedPack } = assetStore;

      assetStore.loadHostedPack = async (): Promise<void> => {};

      pixelArtUse.click();
      await settle();

      expect(
        "Use keeps the set as the grid's art, draws its maps with it, and marks it in use",
        [
          gameOptions.get(mapTilesetOption('square'), ''),
          uses().map((use) => use?.slice(2)),
        ],
        [
          'civ1-pixelart',
          [
            ['false', null, false],
            ['true', 'In use for square maps', true],
            undefined,
          ],
        ]
      );
      expect(
        // linkedom keeps no focus: the button kept, and not disabled, is what keeps it in a browser.
        'and the button used stays, out of use but not disabled, so the focus stays on it',
        [
          entryOf(library, 'civ1-pixelart').entry.querySelector(
            '.actions button'
          ) === pixelArtUse,
          pixelArtUse.disabled,
        ],
        [true, false]
      );

      pixelArtUse.click();
      await settle();

      expect(
        'Use on the set in use does nothing',
        gameOptions.get(mapTilesetOption('square'), ''),
        'civ1-pixelart'
      );

      chooseMapTileset('square', '');
      library.close();

      // During a game (#1118): nothing is imported, as an import goes back to the menu, which says why; and a set whose
      //  sheet can't be fetched isn't chosen, as the map would be drawn with sprites that aren't there, and says so.
      {
        const inGame = new LibraryWindow({}, { inGame: true });

        await settle();

        const note = inGame
          .element()
          .querySelector('.imports-in-game') as HTMLElement;

        assetStore.loadHostedPack = async (): Promise<void> => {
          throw new Error('offline');
        };

        (
          entryOf(inGame, 'civ1-pixelart').entry.querySelector(
            '.actions button'
          ) as HTMLButtonElement
        ).click();
        await settle();

        expect(
          'in a game the imports are out of use, saying why, and art whose sheet fails to load is left unchosen',
          [
            entryOf(inGame, 'civ1').disabled,
            note.hidden,
            note.textContent,
            gameOptions.get(mapTilesetOption('square'), ''),
            entryOf(inGame, 'civ1-pixelart').status,
          ],
          [
            true,
            false,
            'Art and sound are imported from Options on the main menu, as importing goes back to it, which would end this game.',
            '',
            'Couldn’t be loaded',
          ]
        );

        inGame.close();

        const before = new LibraryWindow();

        await settle();

        expect(
          'before a game the note is hidden',
          (before.element().querySelector('.imports-in-game') as HTMLElement)
            .hidden,
          true
        );

        before.close();

        // Only the latest Use for a grid is chosen (#1144): an earlier one whose sheet arrives later is left out.
        const pixelUse = (window: LibraryWindow): HTMLButtonElement =>
            entryOf(window, 'civ1-pixelart').entry.querySelector(
              '.actions button'
            ) as HTMLButtonElement,
          first = new LibraryWindow({}, { inGame: true }),
          second = new LibraryWindow({}, { inGame: true });
        let release: () => void = () => {},
          calls = 0;

        await settle();

        assetStore.loadHostedPack = (): Promise<void> =>
          calls++ === 0
            ? new Promise<void>((resolve) => {
                release = resolve;
              })
            : Promise.resolve();

        pixelUse(first).click();
        pixelUse(second).click();
        await settle();

        const afterLater = gameOptions.get(mapTilesetOption('square'), '');

        // Chosen back since, as the player might: the earlier Use mustn't undo it once its sheet arrives.
        chooseMapTileset('square', '');
        release();
        await settle();

        expect(
          'a Use whose sheet arrives after a later Use for the grid is left unchosen',
          [afterLater, gameOptions.get(mapTilesetOption('square'), '')],
          ['civ1-pixelart', '']
        );

        first.close();
        second.close();

        // In a game whose rule set names its art for the grid, the others' Use is out of use, saying why (#1144).
        setRuleSetTileset('civ1');

        const ruled = new LibraryWindow({}, { inGame: true }),
          unruled = new LibraryWindow();

        await settle();

        expect(
          "in a game whose rules name the grid's art, other art's Use is out of use, saying why; not outside a game",
          [
            pixelUse(ruled).getAttribute('aria-disabled'),
            pixelUse(ruled).title,
            pixelUse(unruled).getAttribute('aria-disabled'),
          ],
          [
            'true',
            'This game’s rules draw square maps with Civilization, so other art for them can be chosen only outside this game.',
            'false',
          ]
        );

        ruled.close();
        unruled.close();

        // The game's on another grid (#1266): the square maps' art is the player's to choose, for the next game.
        setMapGrid('staggered-iso');
        chooseMapTileset('square', '');

        const elsewhere = new LibraryWindow({}, { inGame: true });

        await settle();

        const offered = pixelUse(elsewhere).getAttribute('aria-disabled');

        pixelUse(elsewhere).click();
        await settle();

        expect(
          "in a game on another grid, the square maps' other art can be chosen, and is then marked as the one in use",
          [
            offered,
            gameOptions.get(mapTilesetOption('square'), ''),
            pixelUse(elsewhere).getAttribute('aria-disabled'),
            pixelUse(elsewhere).title.includes('This game’s rules'),
          ],
          ['false', 'civ1-pixelart', 'true', false]
        );

        elsewhere.close();
        chooseMapTileset('square', '');
        setMapGrid();
        setRuleSetTileset(null);
      }

      assetStore.loadHostedPack = loadHostedPack;
      // The failed fetch above is forgotten, as a later one that loads it would.
      await ensureTilesetLoaded(
        bundledTilesets().find(({ id }) => id === 'civ1-pixelart')!,
        {
          loadHostedPack: async (): Promise<void> => {},
        } as unknown as typeof assetStore
      );

      // The pixel art's sheet that couldn't be loaded: it says so, and can't be chosen.
      installTilesets({ 'civ1-pixelart': { complete: false, metadata: null } });
      library = await opened();

      expect(
        "a set that ships with civ.one whose sheet couldn't be loaded says so, with no Use",
        [
          entryOf(library, 'civ1-pixelart').status,
          entryOf(library, 'civ1-pixelart').button,
        ],
        ['Couldn’t be loaded', null]
      );

      library.close();
      installTilesets({});

      // Installed as it's declared, its sheet fetched only once a game draws from it: Ready until a fetch fails, as a
      //  game on its grid starts, and then said so, still to choose, as the next start tries again.
      const pixelArt = bundledTilesets().find(
          ({ id }) => id === 'civ1-pixelart'
        )!,
        sheet = (fails: boolean) =>
          ({
            loadHostedPack: async (): Promise<void> => {
              if (fails) {
                throw new Error('offline');
              }
            },
          } as unknown as typeof assetStore),
        pixelArtEntry = async (): Promise<(string | null)[]> => {
          library = await opened();

          const entry = entryOf(library, 'civ1-pixelart'),
            shown = [entry.status, entry.button];

          library.close();

          return shown;
        };

      const notFetched = await pixelArtEntry();

      await ensureTilesetLoaded(pixelArt, sheet(true)).catch(() => {});

      const failed = await pixelArtEntry();

      await ensureTilesetLoaded(pixelArt, sheet(false));

      expect(
        "a set that ships is ready before its sheet is fetched, couldn't be loaded once a fetch fails, and ready again once one loads",
        [notFetched, failed, await pixelArtEntry()],
        [
          ['Ready', 'Use for square maps'],
          ['Couldn’t be loaded', 'Use for square maps'],
          ['Ready', 'Use for square maps'],
        ]
      );
    }

    library.close();

    // Civ1's partly imported: the library names the file holding what's missing, and its window takes that file alone.
    holds({ civ1: 'partial' });
    library = await opened();

    expect(
      "Civ1's partly imported: it needs the file holding what's missing",
      [entryOf(library, 'civ1').status, entryOf(library, 'civ1').button],
      ['Needs SP257.PIC · Optional: SP299.PIC', 'Import…']
    );

    {
      const window = civ1Window(),
        written: string[] = [],
        { setAll } = store;

      store.setAll = async (assets: { name: string }[]): Promise<void> => {
        written.push(...assets.map(({ name }) => name));
      };

      await upload(window, [sheet('TER257.PIC')]);

      const refused = progress(window).textContent,
        { hasAllAssets } = store;
      let reloads = 0;

      // #1106: and once it's written, every sprite is in, so it's finished as a first import is.
      store.hasAllAssets = async (): Promise<boolean> =>
        written.includes('./assets/units/warrior.png');
      (globalThis as any).location = { reload: () => reloads++ };

      await upload(window, [sheet('sp257.pic')]);
      store.setAll = setAll;
      store.hasAllAssets = hasAllAssets;
      delete (globalThis as any).location;
      window.close();

      expect(
        'and its window asks for that file, goes ahead with it alone, even named in lower case, and is done',
        [
          refused,
          written.includes('./assets/units/warrior.png'),
          written.some((name) => name.startsWith('./assets/terrain/')),
          progress(window).textContent,
          reloads,
        ],
        [
          'Please provide all files to generate assets: SP257.PIC.',
          true,
          false,
          'Done! Please reload the page to utilize the fresh assets.',
          1,
        ]
      );
    }

    library.close();

    holds({ civ1: 'required', civ2: 'some' });
    library = await opened();

    expect(
      "Civ1's sprites in, without SP299.PIC, and some of Civ2's: Civ1's is ready, Civ2's needs the sheets still to import, and each can be imported, the music on its own",
      ['civ1', 'civ2', 'civ1-adlib'].map((id) => {
        const { status, button, disabled } = entryOf(library, id);

        return [status, button, disabled];
      }),
      [
        ['Ready · Optional: SP299.PIC', 'Import again', false],
        [
          'Needs TERRAIN2.GIF and UNITS.GIF · Optional: ICONS.GIF and PEOPLE.GIF',
          'Import…',
          false,
        ],
        ['Not imported', 'Import…', false],
      ]
    );

    // Import… opens the set's own import, and the library says again what each set is once it's closed.
    (
      entryOf(library, 'civ1-adlib').entry.querySelector(
        '.actions button'
      ) as HTMLButtonElement
    ).click();

    const importing = Array.from(
      document.querySelectorAll('dialog.import-set')
    ).pop() as HTMLElement;

    expect(
      "Import… opens the set's own import window, with its instructions alone",
      [
        importing?.querySelector('h3')?.textContent,
        importing?.querySelector('.import-assets p')?.textContent,
      ],
      [
        'Import Civilization’s music (AdLib)',
        'Upload ASOUND.CVL from the original Civilization files for the music (it will be stored locally).',
      ]
    );

    holds({ civ1: 'all', civ2: 'all', sound: true });
    (importing.querySelector('button.close') as HTMLButtonElement).click();
    await settle();

    expect(
      'once it is closed, the library says again what each set is: everything in, everything ready',
      ['civ1', 'civ2', 'civ1-adlib'].map((id) => {
        const { status, button, disabled } = entryOf(library, id);

        return [status, button, disabled];
      }),
      [
        ['Ready', 'Import again', false],
        ['Ready', 'Import again', false],
        ['Ready', 'Import again', false],
      ]
    );

    library.close();

    // #1106: Civ2's sprites all in, but no record of their anchors and flags' colours to draw them by, or one that
    //  can't be read: not ready, as the map couldn't be drawn from it.
    {
      const statuses: unknown[] = [];

      for (const readMetadata of [
        async () => null,
        async () => {
          throw new Error('The record could not be read.');
        },
      ]) {
        holds({ civ1: 'all', civ2: 'all' });
        store.readMetadata = readMetadata;

        const withoutRecord = await opened(),
          { status, button } = entryOf(withoutRecord, 'civ2');

        statuses.push([status, button]);
        withoutRecord.close();
      }

      // The record read as the rest of the suite has it.
      holds({});

      expect(
        "Civ2's sprites all in without a record of their anchors and colours, or with one that can't be read: not ready",
        statuses,
        [
          ['Needs UNITS.GIF and CITIES.GIF', 'Import…'],
          ['Needs UNITS.GIF and CITIES.GIF', 'Import…'],
        ]
      );
    }

    // Over Options, which is modal before a game, the library is modal, and so is the import it opens.
    {
      const modal = new LibraryWindow({ modal: true });

      await settle();

      (
        entryOf(modal, 'civ2').entry.querySelector(
          '.actions button'
        ) as HTMLButtonElement
      ).click();

      const civ2Import = Array.from(
        document.querySelectorAll('dialog.import-set')
      ).pop() as HTMLElement;

      expect(
        'a modal library opens a modal import, for its set',
        [
          modal.element().classList.contains('modal'),
          civ2Import.classList.contains('modal'),
          civ2Import.querySelector('h3')?.textContent,
        ],
        [true, true, 'Import Civilization II']
      );

      civ2Import.remove();
      modal.close();
    }

    // One import at a time (#1050): a second click on a set's Import, a double-click's say, opens no second window, and
    //  once it is closed the next click opens one again.
    {
      const once = new LibraryWindow();

      await settle();

      const importButton = entryOf(once, 'civ2').entry.querySelector(
          '.actions button'
        ) as HTMLButtonElement,
        imports = () => document.querySelectorAll('dialog.import-set').length,
        before = imports();

      importButton.click();
      importButton.click();

      const twice = imports() - before;

      (
        Array.from(document.querySelectorAll('dialog.import-set'))
          .pop()!
          .querySelector('button.close') as HTMLButtonElement
      ).click();

      const closed = imports() - before;

      importButton.click();

      const again = imports() - before;

      expect(
        'a second click on Import opens no second window, and once it is closed a click opens one again (#1050)',
        [twice, closed, again],
        [1, 0, 1]
      );

      (
        Array.from(document.querySelectorAll('dialog.import-set'))
          .pop()!
          .querySelector('button.close') as HTMLButtonElement
      ).click();
      once.close();
    }

    holds({ civ1: 'all', canStore: false });
    library = await opened();

    const blocked = library
      .element()
      .querySelector('.storage-blocked') as HTMLElement;

    expect(
      "storage blocked (#850): the library says so first, as an alert, and no set's import can be opened",
      [
        blocked.hidden,
        blocked.getAttribute('role'),
        blocked.textContent?.startsWith(
          'Your browser is blocking this site from storing data'
        ),
        library.element().querySelector('.library')?.firstElementChild ===
          blocked,
        ['civ1', 'civ2', 'civ1-adlib'].map(
          (id) => entryOf(library, id).disabled
        ),
      ],
      [false, 'alert', true, true, [true, true, true]]
    );

    library.close();

    // The themes (#735): each by name, the one in use marked, and Use for the others, as Options' Theme sets it.
    {
      const before = currentUiTheme(),
        replaced: string[] = [];

      // The visit's address, whose `?theme=` choosing one takes off (#735).
      (globalThis as any).location = { href: 'https://civ.one/?theme=x' };
      (globalThis as any).history = {
        state: null,
        replaceState: (_state: unknown, _title: string, url: URL) =>
          replaced.push(String(url)),
      };

      library = await opened();

      const themes = () =>
        Array.from(
          library.element().querySelectorAll('[data-theme]'),
          (element) => {
            const entry = element as HTMLElement;

            const status = entry.querySelector('.status') as HTMLElement;

            return [
              entry.dataset.theme,
              status.hidden ? null : status.textContent,
              entry
                .querySelector('.actions button')
                ?.getAttribute('aria-disabled') === 'true',
            ];
          }
        );

      expect(
        'the themes, the one in use marked and its Use out of use',
        themes(),
        uiThemes().map(({ id }) => [
          id,
          id === before ? 'In use' : null,
          id === before,
        ])
      );

      // Whose interface art each theme draws with now (#1063).
      const artLines = (): (string | null | undefined)[] =>
        Array.from(
          library.element().querySelectorAll('[data-theme] .art'),
          (element) => element.textContent
        );

      expect(
        "each theme says whose art it draws with: Civilization's, imported",
        artLines(),
        uiThemes().map(() => 'Uses Civilization’s art')
      );

      library.close();
      installTilesets({ civ1: { complete: false, metadata: null } });
      library = await opened();

      expect(
        "or civ.one's pixel art, without Civilization's",
        artLines(),
        uiThemes().map(() => 'Uses civ.one’s pixel art')
      );
      expect(
        'or the hexagonal pixel art, with no square art, as it has the same interface art and hex is offered (#1122)',
        [
          (installTilesets({
            civ1: { complete: false, metadata: null },
            'civ1-pixelart': { complete: false, metadata: null },
          }),
          themeArtLine(before)),
        ],
        ['Uses Pixel art (hexagonal)']
      );
      expect(
        'or none, with no art at all',
        [
          (installTilesets({
            civ1: { complete: false, metadata: null },
            'civ1-pixelart': { complete: false, metadata: null },
            'hex-pixelart': { complete: false, metadata: null },
            'iso-pixelart': { complete: false, metadata: null },
          }),
          themeArtLine(before)),
        ],
        ['Has no art to draw with: civ.one’s own couldn’t be loaded']
      );

      library.close();
      installTilesets({});
      library = await opened();

      const other = uiThemes().find(({ id }) => id !== before)!.id,
        use = library
          .element()
          .querySelector(
            `[data-theme="${other}"] .actions button`
          ) as HTMLButtonElement;

      expect(
        'each Use is named for its theme, for assistive technology',
        use.getAttribute('aria-label'),
        `Use ${
          library.element().querySelector(`[data-theme="${other}"] .name`)
            ?.textContent
        }`
      );

      use.click();

      expect(
        'Use applies the theme at once, and marks it in use',
        [
          currentUiTheme(),
          themes().find(([id]) => id === other)?.[1],
          themes().find(([id]) => id === before)?.[1],
        ],
        [other, 'In use', null]
      );
      expect(
        // #1106: kept as the option the next page starts with, as Options keeps it.
        'and keeps it as the uiTheme option, for the next page load',
        gameOptions.get('uiTheme'),
        other
      );
      expect(
        // linkedom keeps no focus: the button kept, and not disabled, is what keeps it in a browser.
        'and the button used stays, out of use but not disabled, so the focus stays on it',
        [
          library
            .element()
            .querySelector(`[data-theme="${other}"] .actions button`) === use,
          use.disabled,
          use.getAttribute('aria-disabled'),
        ],
        [true, false, 'true']
      );

      use.click();

      expect(
        'Use on the theme in use does nothing',
        [currentUiTheme(), replaced.length],
        [other, 1]
      );
      expect(
        "and takes the visit's ?theme= off the address, as Options does",
        replaced,
        ['https://civ.one/']
      );

      applyUiTheme(before);
      library.close();
      delete (globalThis as any).location;
      delete (globalThis as any).history;
    }

    storeWorks();
    store.importedCount = importedCount;
    assetStore.usable = usable;
  }

  console.error = consoleError;
  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL import-assets-window: ${
        failures.length
      } of ${checks} checks\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS import-assets-window: ${checks} checks\n`);
};

run().catch((error) => {
  process.stderr.write(
    `FAIL import-assets-window: ${
      error instanceof Error ? error.stack : error
    }\n`
  );
  process.exit(1);
});
