import {
  Corners,
  composeCorners,
} from '@civ-clone/civ3-asset-extractor/cornerTerrain';
import {
  ExtractData,
  Sprite,
  extractSprites,
} from '@civ-clone/civ3-asset-extractor/extractSprites';
import {
  FilesWanted,
  ImportOptions,
  PackImport,
  PackImportResult,
  PackImportStatus,
  pathOf,
  explainedError,
} from '@civ-clone/ui-assets/lib/packImports';
import {
  Kept,
  NUMBER_OF_DIRECTIONS,
  facing,
  keptAs,
  unitKeptAs,
} from './names';
import {
  UnitAnimation,
  extractAnimation,
  readUnitAnimations,
} from '@civ-clone/civ3-asset-extractor/units';
import { interfaceKeptAs, interfaceSheets, shade } from './interfaceSheets';
import { Asset, assetStore } from '@civ-clone/ui-assets/AssetStore';
import { PackMetadata, metadataKey } from '@civ-clone/ui-assets/lib/packs';
import PcxImage from '@civ-clone/civ3-asset-extractor/PcxImage';
import { bundledTilesets } from '@civ-clone/ui-assets/lib/tilesets';
import civ3 from '../civ3.json';
import extractDataJson from '@civ-clone/civ3-asset-extractor/extract-data.json';
import { findFiles } from '@civ-clone/civ3-asset-extractor/findFiles';
import { packFor } from '@civ-clone/ui-assets/lib/installPacks';
import { readPlayerPalette } from '@civ-clone/civ3-asset-extractor/playerColours';
import { spriteKey } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import spritePng from '@civ-clone/ui-assets/lib/spritePng';
import { t } from 'i18next';

// Importing Civilization III's art (#2548) from the folder the player has it installed in: its sheets and its units'
//  animations are read from there, cut up, and kept under the names the map asks for (`names.ts`). A unit is kept as one
//  picture, facing one way.

const extractor = extractDataJson as unknown as ExtractData,
  extractData: ExtractData = {
    files: { ...extractor.files, ...interfaceSheets },
  },
  storage = { storage: civ3.storage },
  COMPOSED = 'terrain/corners/composed/',
  // How many pictures the browser encodes at once.
  AT_ONCE = 256,
  // Every picture the map asks for: nothing else is kept.
  wantedNames = new Set<string>([
    ...civ3.assets.required,
    ...civ3.assets.optional,
  ]);

/** The sheets the ground is drawn from, without which there is no map to draw. */
const groundSheets = Object.keys(extractData.files).filter(
  (file) => extractData.files[file]!.optional !== true
);

/** `sprite` put where `kept` says on a canvas of the size it says, under its name. Anything past the edge is cut off. */
export const placed = (
  { width, height, data }: Omit<Sprite, 'name'>,
  { name, width: across = width, height: down = height, x = 0, y = 0 }: Kept
): Sprite => {
  if (across === width && down === height && x === 0 && y === 0) {
    return { name, width, height, data };
  }

  const canvas = new Uint8ClampedArray(across * down * 4),
    from = Math.max(0, -x),
    to = Math.min(width, across - x);

  if (to > from) {
    for (let row = Math.max(0, -y); row < Math.min(height, down - y); row++) {
      canvas.set(
        data.subarray((row * width + from) * 4, (row * width + to) * 4),
        ((row + y) * across + from + x) * 4
      );
    }
  }

  return { name, width: across, height: down, data: canvas };
};

/** Which of the 64 player's colours are the same whoever the player is: every other one, from the 18th. */
const isFixed = (entry: number): boolean => entry >= 17 && entry % 2 === 1;

/**
 * Gives `data`, a unit's picture, the colours of `palette`, any player's, where they're the same for all of them. The
 *  extractor marks all 64 as the player's, and the map colours only the rest.
 */
export const withFixedColours = (
  data: Uint8ClampedArray,
  palette: number[][]
): void => {
  for (let at = 0; at < data.length; at += 4) {
    const blue = data[at + 2]!;

    if (
      data[at] === 255 &&
      data[at + 1] === 0 &&
      data[at + 3] === 255 &&
      blue % 4 === 0 &&
      isFixed(blue / 4)
    ) {
      data.set(palette[blue / 4]!, at);
    }
  }
};

/** One way a unit faces, cut from its animation: its only one, for one that has no more. */
export const oneWay = ({
  sprite: { name, data },
  frame: { width, height },
  frames,
}: UnitAnimation): Sprite => {
  const rows = data.length / 4 / (width * frames * height),
    row = rows === NUMBER_OF_DIRECTIONS ? facing : 0,
    picture = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    const from = (row * height + y) * width * frames * 4;

    picture.set(data.subarray(from, from + width * 4), y * width * 4);
  }

  return { name, width, height, data: picture };
};

/** The flag a city flies: `#ff0000` for its player's colour and `#ffff00` for their other one, on a pole. */
export const flag: Sprite = ((): Sprite => {
  const colours: { [mark: string]: number[] } = {
      K: [32, 24, 16],
      R: [255, 0, 0],
      Y: [255, 255, 0],
    },
    rows = [
      'KKKKKKKKKKKKKK',
      'KRRRRRRRRRRRRK',
      'KRRRRRRRRRRRRK',
      'KRRRRRRRRRRRRK',
      'KYYYYYYYYYYYYK',
      'KYYYYYYYYYYYYK',
      'KRRRRRRRRRRRRK',
      'KRRRRRRRRRRRRK',
      'KRRRRRRRRRRRRK',
      'KKKKKKKKKKKKKK',
      ...Array.from({ length: 12 }, () => 'KK............'),
    ],
    data = new Uint8ClampedArray(rows[0]!.length * rows.length * 4);

  rows.forEach((row, y) =>
    [...row].forEach((mark, x) => {
      const colour = colours[mark];

      if (colour !== undefined) {
        data.set([...colour, 255], (y * row.length + x) * 4);
      }
    })
  );

  return {
    name: 'city/flag',
    width: rows[0]!.length,
    height: rows.length,
    data,
  };
})();

/** Where a city's flag goes on its picture: its pole's foot on the highest thing in the middle of it. */
export const flagAnchor = ({
  width,
  height,
  data,
}: Sprite): { x: number; y: number } => {
  const x = Math.floor((width - flag.width) / 2);

  let top = 0;

  while (top < height && data[(top * width + x) * 4 + 3] === 0) {
    top++;
  }

  return {
    x,
    // A little into it, so that it stands on it, and never past the top.
    y: Math.max(0, Math.min(top + 3, height) - flag.height),
  };
};

/**
 * What the map is told of the pictures beside them: where the flag goes on each city there is a new picture of, and the
 *  flag's own two colours. A picture that is kept keeps its flag's place.
 */
export const metadataOf = (
  existing: PackMetadata | null,
  sprites: Sprite[]
): PackMetadata => ({
  anchors: {
    ...(existing?.anchors ?? {}),
    ...Object.fromEntries(
      sprites
        .filter(({ name }) => /^city\/.+\//.test(name))
        .map((sprite) => [sprite.name, { flag: flagAnchor(sprite) }])
    ),
  },
  colours: {
    flag: [{ primary: [255, 0, 0], secondary: [255, 255, 0] }],
  },
});

/** Every picture the map draws, cut from `files`, a copy of the game's folder. */
export const cutAll = async (
  files: File[],
  { progress, wanted }: Pick<ImportOptions, 'progress' | 'wanted'>
): Promise<Sprite[]> => {
  const byPath = new Map(files.map((file) => [pathOf(file), file])),
    found = findFiles([...byPath.keys()], extractData),
    missing = found.missing.filter((file) => groundSheets.includes(file));

  if (missing.length > 0) {
    throw explainedError(plainText('TilesetCiv3.missing', { files: missing }));
  }

  const sprites = new Map<string, Sprite>(),
    corners = new Map<string, Sprite>(),
    keep = (sprite: Omit<Sprite, 'name'>, kept: Kept): void => {
      if (wantedNames.has(kept.name)) {
        sprites.set(kept.name, placed(sprite, kept));
      }
    },
    read = async (path: string): Promise<Uint8Array> => {
      progress(
        plainText('TilesetCiv3.reading', { file: path.split('/').pop() })
      );

      return new Uint8Array(await byPath.get(path)!.arrayBuffer());
    },
    // One damaged file among hundreds costs its own pictures, not the rest.
    attempt = async (path: string, cut: () => Promise<void>): Promise<void> => {
      try {
        await cut();
      } catch (error) {
        console.warn(`Skipping ${path}`, error);
      }
    };

  for (const [file, path] of Object.entries(found.sheets)) {
    if (!wanted()) {
      return [];
    }

    const cut = async (): Promise<void> =>
      extractSprites(await read(path), extractData.files[file]!).forEach(
        (sprite) => {
          if (sprite.name.startsWith('terrain/corners/')) {
            corners.set(sprite.name, sprite);
          }

          (interfaceKeptAs(sprite) ?? keptAs(sprite)).forEach((kept) =>
            keep(sprite.name.startsWith('fog/') ? shade(sprite) : sprite, kept)
          );
        }
      );

    if (!groundSheets.includes(file)) {
      await attempt(path, cut);

      continue;
    }

    try {
      await cut();
    } catch (cause) {
      throw explainedError(
        plainText('TilesetCiv3.unreadable', { file: path }),
        cause
      );
    }
  }

  // The ways grounds meet that the game's own maps never have, but ours do.
  [...wantedNames]
    .filter((name) => name.startsWith(COMPOSED))
    .forEach((name) =>
      keep(
        composeCorners(
          name.slice(COMPOSED.length).split('-') as Corners,
          (corner) => corners.get(corner)!
        ),
        { name }
      )
    );

  let palette: number[][] | null = null;

  for (const path of found.palettes) {
    if (path !== undefined && palette === null) {
      await attempt(path, async () => {
        palette = readPlayerPalette(PcxImage.fromBytes(await read(path)));
      });
    }
  }

  for (const [unit, ini] of Object.entries(found.units)) {
    const name = unit.replace(/ /g, '-');

    if (!wanted()) {
      return [];
    }

    if (!wantedNames.has(`units/${name}`)) {
      continue;
    }

    await attempt(ini, async () => {
      const text = new TextDecoder('latin1').decode(await read(ini)),
        file = readUnitAnimations(text).default,
        path = file === undefined ? undefined : found.animation(unit, file);

      if (path === undefined) {
        throw new Error('It has no picture standing still.');
      }

      const animation = extractAnimation(await read(path), name, {
          still: true,
        }),
        picture = oneWay(animation);

      if (palette !== null) {
        withFixedColours(picture.data, palette);
      }

      keep(picture, unitKeptAs(name, animation.frame, animation.offset));
    });
  }

  keep(flag, { name: flag.name });

  return [...sprites.values()];
};

const pack = () => packFor(bundledTilesets().find(({ id }) => id === civ3.id)!),
  storedMetadata = (): Promise<PackMetadata | null> =>
    assetStore.readMetadata(pack()).catch(() => null),
  ready = async (): Promise<boolean> => {
    try {
      return (
        (await assetStore.hasAllAssets(pack())) &&
        (await storedMetadata()) !== null
      );
    } catch {
      return false;
    }
  };

export const civ3Import: PackImport = {
  id: civ3.id,
  name: civ3.name,
  game: (): string => t('TilesetCiv3.game'),
  folder: true,
  requiredFiles: groundSheets.map((file) => file.split('/').pop()!),
  optionalFiles: [],
  accepts: ({ name }) => /\.(pcx|flc|ini)$/i.test(name),
  ignores: () => true,
  instructions: (): string => t('TilesetCiv3.import'),
  import: async (
    files: File[],
    { existingKeys, replaceExisting, progress, wanted }: ImportOptions
  ): Promise<PackImportResult> => {
    const existing = new Set(replaceExisting ? [] : existingKeys),
      sprites = await cutAll(files, { progress, wanted }),
      fresh = sprites.filter(
        ({ name }) => !existing.has(spriteKey(storage, name))
      ),
      stored = await storedMetadata(),
      assets: Asset[] = [];

    for (let at = 0; at < fresh.length && wanted(); at += AT_ONCE) {
      progress(
        plainText('TilesetCiv3.drawing', { done: at, total: fresh.length })
      );

      assets.push(
        ...(await Promise.all(
          fresh.slice(at, at + AT_ONCE).map(
            async (sprite): Promise<Asset> => ({
              name: spriteKey(storage, sprite.name),
              blob: await spritePng(sprite),
            })
          )
        ))
      );
    }

    return {
      assets: [
        ...assets,
        {
          name: metadataKey(storage),
          blob: new Blob(
            [
              JSON.stringify(
                metadataOf(stored, stored === null ? sprites : fresh)
              ),
            ],
            { type: 'application/json' }
          ),
        },
      ],
    };
  },
  ready,
  // How many pictures it goes without, as the map falls back for them: those only the expansions have, where the player
  //  has the first game alone, and a damaged or missing file's own.
  status: async (): Promise<PackImportStatus> => {
    const stored = await assetStore.importedCount(pack()).catch(() => 0),
      missing = stored === 0 ? 0 : wantedNames.size - stored;

    return {
      lines:
        missing === 0 ? [] : [t('TilesetCiv3.skipped', { count: missing })],
      // The map can be drawn without those: the art goes into use, and Options goes on saying so.
      incomplete:
        missing > 0 &&
        !(await assetStore.hasAllAssets(pack()).catch(() => false)),
    };
  },
  // It is all in one folder, so all of it is wanted again where some is missing.
  filesWanted: async (): Promise<FilesWanted | null> => {
    try {
      return (await assetStore.importedCount(pack())) === 0
        ? null
        : {
            required: (await ready()) ? [] : civ3Import.requiredFiles,
            optional: [],
          };
    } catch {
      return null;
    }
  },
};

export default civ3Import;
