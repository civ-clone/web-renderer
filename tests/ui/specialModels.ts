// Specials drawn by sets of models (docs/3d-renderer.md §5.2, §10): `names.special` read and checked; the sets that
//  ship name only specials the built-in set knows, by the same names; the earliest set that draws a special draws it
//  everywhere, and a feature on a terrain of its own only where no earlier set draws the feature; a special laid with
//  its models where the built-in set's beasts stand, none of the built-in set's laid with them; and the land laid as a
//  fresh map lays it once the models arrive, with the towns shown or hidden.

import { readFileSync } from 'fs';
import {
  ModelManifest,
  drawnFirst,
  readModelManifest,
  specialModelsOf,
  specialsOf,
} from '@civ-clone/ui-map-3d/models/modelSet';
import overlayFor from '@civ-clone/ui-map-3d/overlay/overlayFor';
import {
  OverlayPlace,
  PLANT_NUMBERS,
  SPECIAL_MODEL_COUNT,
  SWIMMER_NUMBERS,
  swimmerFrom,
  SPECIAL_MODEL_TALL,
  SpecialModels,
  layOverlay,
  meshOf,
  soup,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import { plantMatrices } from '@civ-clone/ui-map-3d/overlay/thinning';
import { beastsLaid } from '@civ-clone/ui-map-3d/idling';
import { beastReach } from '@civ-clone/ui-map-3d/overlay/beasts';
import Land from '@civ-clone/ui-map-3d/Land';
import { SWIM, leapLaid, swimPose } from '@civ-clone/ui-map-3d/swimming';
import type { Swimmer } from '@civ-clone/ui-map-3d/swimming';
import topologyFor from '@civ-clone/ui-client/lib/topologyFor';
import groundLayoutFor from '@civ-clone/ui-map-3d/layouts';
import createRelief from '@civ-clone/ui-map-3d/terrain/relief';
import { Stage } from '@civ-clone/ui-map-3d/stage';
import World from '@civ-clone/ui-client/lib/World';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import { specialTable } from '@civ-clone/ui-models-builtin/specials';
import { Color, SphereGeometry } from 'three';

const failures: string[] = [];
let checks = 0;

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

// A manifest drawing a unit type and the specials `special` names.
const manifestOf = (special: unknown): unknown => ({
  schema: 1,
  kind: 'models',
  id: 'test',
  name: 'Test',
  licence: { name: 'CC0', url: 'https://example.com' },
  credits: [
    {
      work: 'A work',
      author: 'Someone',
      url: 'https://example.com',
      licence: { name: 'CC0', url: 'https://example.com' },
    },
  ],
  scale: 0.1,
  models: {
    a: { file: 'a.glb' },
    b: { file: 'b.glb' },
    c: { file: 'c.glb' },
  },
  names: { unit: { Warrior: 'a' }, special },
});

// `names.special` as it's read.
{
  const read = (special: unknown) => {
    const manifest = readModelManifest(manifestOf(special));

    return typeof manifest === 'string' ? manifest : 'ok';
  };

  expect(
    'a feature, a feature on a terrain of its own, a herd’s models in turn: read',
    [
      read({ Horse: ['b', 'c'], 'Tundra:Game': 'b', Fish: 'c' }),
      read(undefined),
    ],
    ['ok', 'ok']
  );
  expect(
    'a river, a name not letters, a model the set hasn’t, a herd of none, not a list: refused',
    [
      read({ River: 'b' }),
      read({ 'Grassland:River': 'b' }),
      read({ 'Horse!': 'b' }),
      read({ Horse: 'z' }),
      read({ Horse: ['b', 'z'] }),
      read({ Horse: [] }),
      read(['b']),
    ].map((said) => said !== 'ok'),
    Array(7).fill(true)
  );
  expect(
    'a model drawing both a plant and a special: refused',
    typeof readModelManifest({
      ...(manifestOf({ Horse: ['b', 'c'] }) as object),
      names: {
        unit: { Warrior: 'a' },
        plant: { conifer: 'c' },
        special: { Horse: ['b', 'c'] },
      },
    }) === 'string',
    true
  );

  const manifest = readModelManifest(
    manifestOf({ Horse: ['b', 'c', 'b'], Fish: 'c' })
  ) as ModelManifest;

  expect(
    'the specials each model draws, and a special’s models in turn',
    [
      [...specialsOf(manifest)],
      specialModelsOf(manifest, 'Horse'),
      specialModelsOf(manifest, 'Whales'),
      specialModelsOf(manifest, 'constructor'),
    ],
    [
      [
        ['b', ['Horse']],
        ['c', ['Horse', 'Fish']],
      ],
      ['b', 'c', 'b'],
      [],
      [],
    ]
  );
}

// The sets that ship: read whole, each special one the built-in set knows by the same name, the earliest set's drawn.
{
  const shipped = (name: string): ModelManifest =>
      readModelManifest(
        JSON.parse(
          readFileSync(
            require.resolve(`@civ-clone/${name}/manifest.json`, {
              paths: [process.cwd()],
            }),
            'utf8'
          )
        )
      ) as ModelManifest,
    cc0 = shipped('models-realistic-cc0'),
    by = shipped('models-realistic-by'),
    names = (manifest: ModelManifest) =>
      Object.keys(manifest.names.special ?? {});

  expect(
    'the sets that ship read whole, each naming specials',
    [typeof cc0, typeof by, names(cc0).length > 0, names(by).length > 0],
    ['object', 'object', true, true]
  );
  expect(
    'each special they draw one the built-in set knows, by the same name',
    [...names(cc0), ...names(by)].filter(
      (special) =>
        !Object.prototype.hasOwnProperty.call(specialTable, special) &&
        !Object.prototype.hasOwnProperty.call(
          specialTable,
          special.split(':').at(-1)!
        )
    ),
    []
  );

  // As the map gathers them, the realistic sets in the order they ship (cc0, then by), and the other way round.
  const gathered = (sets: ModelManifest[]) => {
    const drawn = new Map<string, { rank: number; set: string }>();

    sets.forEach((manifest, rank) =>
      names(manifest).forEach((special) => {
        if ((drawn.get(special)?.rank ?? Infinity) > rank) {
          drawn.set(special, { rank, set: manifest.id });
        }
      })
    );

    return Object.fromEntries(
      drawnFirst(drawn)
        .sort()
        .map((special) => [special, drawn.get(special)!.set])
    );
  };

  expect(
    'cc0 first: caribou on the tundra, by’s elk elsewhere',
    [gathered([cc0, by])['Tundra:Game'], gathered([cc0, by]).Game],
    [cc0.id, by.id]
  );
  expect(
    'by first: by’s elk everywhere, the tundra too',
    [gathered([by, cc0])['Tundra:Game'], gathered([by, cc0]).Game],
    [undefined, by.id]
  );
}

// Laid on a square, on every grid: a herd's beasts, each the next model, as many as the built-in set's, on the square,
//  each no bigger than the built-in set's beast at its biggest, none of the built-in set's laid; a whale at the water's
//  surface; without models, the built-in set's.
{
  const faults: string[] = [],
    // Whether the thin beast was as long as the cap, on each grid: where there's room, it is.
    capped: boolean[] = [],
    near = (colour: readonly number[], css: string) => {
      const { r, g, b } = new Color(css);

      return [r, g, b].every((part, n) => Math.abs(colour[n]! - part) < 1e-4);
    };

  (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
    (topologyId) => {
      const world = new World({
          _: 'World',
          __: ['World', 'DataObject'],
          id: 'world',
          width: 12,
          height: 12,
          topologyId,
          tiles: Array.from({ length: 144 }, (_, index) => ({
            x: index % 12,
            y: Math.floor(index / 12),
            terrain: { _: 'Plains', __: ['Plains'], features: [] },
            improvements: [],
            units: [],
            city: null,
            goodyHut: null,
            isWater: false,
          })) as never,
        }),
        { layout } = new Land(world),
        topology = world.topology(),
        [x, y] = [5, 5],
        placeOf = (
          specialModel: OverlayPlace['specialModel'],
          height: number
        ): OverlayPlace => ({
          centre: layout.centre(x, y),
          toward: ([dx, dy]) => layout.centre(x + dx, y + dy),
          radius: 0.5,
          inner: 0.35,
          heightAt: () => height,
          seed: Math.imul(x, 73856093) ^ Math.imul(y, 19349663),
          latitude: 0.5,
          outline: layout.outline(x, y),
          owns: (u, v) => {
            const [tx, ty] = layout.tileAt(u, v);

            return tx === x && ty === y;
          },
          around: topology
            .directions()
            .map((direction) => topology.offset(direction, x, y)),
          period: layout.period(),
          ...(specialModel === undefined ? {} : { specialModel }),
        }),
        bison: SpecialModels = {
          ids: ['bison-a', 'bison-b'],
          across: 0.52,
          along: 1.3,
        },
        whale: SpecialModels = { ids: ['whale'], across: 5.4, along: 12.5 },
        lay = (
          terrain: string,
          feature: string,
          models: SpecialModels | null,
          height: number,
          tweak: Partial<OverlayPlace> = {}
        ) => {
          const into = soup();

          return {
            ...into,
            taken: layOverlay(
              overlayFor(
                {
                  terrain: {
                    _: terrain,
                    __: [terrain],
                    features: [{ _: feature }],
                  },
                  improvements: [],
                  goodyHut: null,
                  isWater: terrain === 'Ocean',
                } as never,
                []
              )!,
              {
                ...placeOf(models === null ? undefined : () => models, height),
                ...tweak,
              },
              into
            ).taken,
            plants: into.plants,
            swimmers: into.swimmers,
            colours: into.colours,
            positions: into.positions,
          };
        },
        way = topologyId;

      // A herd of bison, on the plains.
      {
        const laid = lay('Plains', 'Buffalo', bison, 0),
          copies = [...laid.plants].flatMap(([id, numbers]) =>
            Array.from({ length: numbers.length / PLANT_NUMBERS }, (_, n) => ({
              id,
              u: numbers[n * PLANT_NUMBERS]!,
              v: numbers[n * PLANT_NUMBERS + 2]!,
              scale: numbers[n * PLANT_NUMBERS + 3]!,
              facing: numbers[n * PLANT_NUMBERS + 4]!,
            }))
          ),
          cap = (beastReach('ox').along * 1.1) / bison.along,
          builtIn = Array.from({ length: laid.colours.length / 3 }, (_, n) =>
            laid.colours.slice(n * 3, n * 3 + 3)
          ).some((colour) => near(colour, specialTable.Buffalo!.colour));

        if (
          copies.length !== specialTable.Buffalo!.count ||
          (copies.map(({ id }) => id).join() !== 'bison-a,bison-a,bison-b' &&
            copies.map(({ id }) => id).join() !== 'bison-a,bison-b,bison-a')
        ) {
          faults.push(`${way}: the herd ${JSON.stringify(copies)}`);
        }

        copies.forEach(({ u, v, scale }) => {
          const [tx, ty] = layout.tileAt(u, v);

          if (tx !== x || ty !== y || scale > cap + 1e-9 || !(scale > 0)) {
            faults.push(`${way}: a bison at ${u},${v} scaled ${scale}`);
          }
        });

        if (builtIn) {
          faults.push(`${way}: the built-in set's oxen laid too`);
        }

        // Apart round the square (`spreadBeasts`), not shoulder to shoulder: each a good way from the rest, and turned
        //  its own way.
        copies.forEach((a, k) =>
          copies.slice(k + 1).forEach((b) => {
            if (Math.hypot(a.u - b.u, a.v - b.v) < 0.15) {
              faults.push(`${way}: two bison side by side at ${a.u},${a.v}`);
            }

            if (Math.abs(a.facing - b.facing) < 1e-3) {
              faults.push(`${way}: two bison facing as one`);
            }
          })
        );
      }

      // Apart, each no bigger than it'd be in its herd, side by side, in the most room a special takes (0.2), each as
      //  far ahead as one may be.
      {
        const { across, along } = bison,
          biggest =
            0.2 / (Math.hypot(across * 2.3 + across, along * 1.15) * 1.08),
          scales = [
            ...lay('Plains', 'Buffalo', bison, 0).plants.values(),
          ].flatMap((numbers) =>
            Array.from(
              { length: numbers.length / PLANT_NUMBERS },
              (_, n) => numbers[n * PLANT_NUMBERS + 3]!
            )
          );

        if (
          scales.length !== 3 ||
          scales.some((scale) => scale > biggest + 1e-9)
        ) {
          faults.push(`${way}: bison apart scaled ${scales}, over ${biggest}`);
        }
      }

      // On a square too small for them apart, the herd's laid together, side by side, in one room, as before; on a
      //  strip of land with room for only one apart, likewise, the rooms the others took given back; on a shore with
      //  room, each apart on the land, none in the sea.
      {
        const [cu] = layout.centre(x, y),
          copiesOf = (laid: ReturnType<typeof lay>) =>
            [...laid.plants.values()].flatMap((numbers) =>
              Array.from({ length: numbers.length / PLANT_NUMBERS }, (_, n) => [
                numbers[n * PLANT_NUMBERS]!,
                numbers[n * PLANT_NUMBERS + 2]!,
              ])
            ),
          small = lay('Plains', 'Buffalo', bison, 0, {
            radius: 0.13,
            inner: 0.09,
          }),
          together = copiesOf(small),
          span = Math.max(
            ...together.flatMap(([u, v]) =>
              together.map(([ou, ov]) => Math.hypot(u! - ou!, v! - ov!))
            )
          ),
          // What's taken bigger than a bush.
          rooms = (laid: ReturnType<typeof lay>) =>
            laid.taken.filter(([, , room]) => room > 0.05).length,
          strip = lay('Plains', 'Buffalo', bison, 0, {
            heightAt: (u) => (u < cu - 0.3 ? 0 : -1),
          }),
          ashore = copiesOf(
            lay('Plains', 'Buffalo', bison, 0, {
              heightAt: (u) => (u < cu + 0.15 ? 0 : -1),
            })
          );

        if (together.length !== 3 || span > 0.15 || rooms(small) !== 1) {
          faults.push(
            `${way}: on a small square ${
              together.length
            } bison ${span} apart, ${rooms(small)} taken`
          );
        }

        if (rooms(strip) !== 1) {
          faults.push(
            `${way}: on a strip of land, ${rooms(strip)} rooms taken`
          );
        }

        if (ashore.length !== 3 || ashore.some(([u]) => u! >= cu + 0.15)) {
          faults.push(`${way}: bison on a shore at ${ashore}`);
        }
      }

      // A beast thin as a rake: as long as the built-in set's at its biggest, not as big as its room, which its length
      //  alone would let it fill. An elephant, alone in its room.
      {
        const tiny: SpecialModels = {
            ids: ['tiny'],
            across: 1e-6,
            along: 0.001,
          },
          at = lay('Grassland', 'Ivory', tiny, 0).plants.get('tiny') ?? [],
          cap = (beastReach('elephant').along * 1.1) / tiny.along;

        if (at.length === 0 || at[3]! > cap + 1e-6) {
          faults.push(`${way}: a thin beast scaled ${at[3]}, over ${cap}`);
        }

        capped.push(at.length > 0 && Math.abs(at[3]! - cap) < 1e-6);
      }

      // A set's fish, at sea: splashes under those that leap, on the sea's surface (#1510), as the built-in set's have.
      {
        const fish: SpecialModels = { ids: ['fish'], across: 0.3, along: 1 },
          laid = lay('Ocean', 'Fish', fish, -0.2),
          splashes: number[] = [];

        for (let at = 1; at < laid.positions.length; at += 3) {
          const y = laid.positions[at]!;

          if (y > 0 && y < 0.004) {
            splashes.push(y);
          }
        }

        if (
          (laid.plants.get('fish') ?? []).length === 0 ||
          splashes.length === 0
        ) {
          faults.push(`${way}: fish with no splashes about them`);
        }
      }

      // Ice, afloat on the deepest sea, where nothing that stands on its floor would be seen.
      if (lay('Ocean', 'SeaIce', null, -0.2).positions.length === 0) {
        faults.push(`${way}: no ice on the deep sea`);
      }

      // A whale, at sea, at the water's surface; and without models, the built-in set's whale.
      {
        const laid = lay('Ocean', 'Whales', whale, -0.2),
          at = laid.plants.get('whale') ?? [],
          none = lay('Ocean', 'Whales', null, -0.2);

        if (at.length !== PLANT_NUMBERS || at[1] !== 0) {
          faults.push(`${way}: the whale ${JSON.stringify([...at])}`);
        }

        if (none.plants.size !== 0 || none.positions.length === 0) {
          faults.push(`${way}: no built-in whale without models`);
        }

        // As long as the built-in set's whale, its back and flukes, and not much shorter on a square of its own.
        const long = 2 * whale.along * at[3]!;

        if (!(long <= 0.13 + 0.0175 + 0.12 + 1e-9 && long > 0.2)) {
          faults.push(`${way}: the whale ${long} long`);
        }
      }

      // A whale whose place is on the land, as an Ocean tile's may be by a shore: none laid there (#1935).
      {
        const ashore = lay('Ocean', 'Whales', whale, 0.1).plants.get('whale');

        if (ashore !== undefined) {
          faults.push(`${way}: a whale on the land ${ashore}`);
        }
      }

      // A whale far wider than it's long: never reaching past the most room a special takes (0.2), as its length alone
      //  would let it.
      {
        const wide: SpecialModels = { ids: ['wide'], across: 40, along: 12.5 },
          at = lay('Ocean', 'Whales', wide, -0.2).plants.get('wide') ?? [],
          reach = Math.hypot(wide.across, wide.along) * (at[3] ?? Infinity);

        if (!(reach <= 0.2 + 1e-9)) {
          faults.push(`${way}: a wide whale reaching ${reach}`);
        }
      }

      // A set's log pile for a grassland's shield, two of them, not the built-in set's six logs; an oasis's palms, three,
      //  round the pool the map lays, as the built-in set's; a tall palm no taller than `SPECIAL_MODEL_TALL` of the
      //  length it's laid (0.15 of a crop's at most); and a set's model with no height known, as before.
      {
        const copiesOf = (
            laid: { plants: Map<string, number[]> },
            id: string
          ) => (laid.plants.get(id) ?? []).length / PLANT_NUMBERS,
          logs: SpecialModels = {
            ids: ['logs'],
            across: 0.3,
            along: 0.5,
            tall: 0.4,
          },
          palm: SpecialModels = {
            ids: ['palm'],
            across: 0.2,
            along: 0.2,
            tall: 3,
          },
          shield = lay('Grassland', 'Shield', logs, 0),
          oasis = lay('Desert', 'Oasis', palm, 0),
          pool = new Color(specialTable.Oasis!.detail!),
          pooled = Array.from(
            { length: oasis.colours.length / 3 },
            (_, n) => n
          ).some(
            (n) =>
              Math.abs(oasis.colours[n * 3]! - pool.r) < 1e-4 &&
              Math.abs(oasis.colours[n * 3 + 1]! - pool.g) < 1e-4 &&
              Math.abs(oasis.colours[n * 3 + 2]! - pool.b) < 1e-4
          ),
          palmScale = (oasis.plants.get('palm') ?? [])[3] ?? Infinity,
          untold = lay(
            'Desert',
            'Oasis',
            { ids: ['palm'], across: 0.2, along: 0.2 },
            0
          ),
          untoldScale = (untold.plants.get('palm') ?? [])[3] ?? 0;

        if (copiesOf(shield, 'logs') !== SPECIAL_MODEL_COUNT.logs) {
          faults.push(`${way}: ${copiesOf(shield, 'logs')} log piles`);
        }

        if (copiesOf(oasis, 'palm') !== specialTable.Oasis!.count || !pooled) {
          faults.push(
            `${way}: ${copiesOf(oasis, 'palm')} palms, pool ${pooled}`
          );
        }

        if (!(palmScale * 3 <= 0.15 * SPECIAL_MODEL_TALL + 1e-9)) {
          faults.push(`${way}: a palm ${palmScale * 3} tall`);
        }

        // With no height known, as long as its piece: its height uncapped by it, so bigger than the tall palm's.
        if (!(untoldScale > palmScale)) {
          faults.push(
            `${way}: a palm of no known height scaled ${untoldScale}`
          );
        }
      }

      // The built-in set's peat: its stacks' turves its own colour and a drier, lighter one by turns.
      {
        const peat = lay('Swamp', 'Peat', null, 0),
          coloured = (css: string) => {
            const { r, g, b } = new Color(css);

            return Array.from(
              { length: peat.colours.length / 3 },
              (_, n) => n
            ).some(
              (n) =>
                Math.abs(peat.colours[n * 3]! - r) < 1e-4 &&
                Math.abs(peat.colours[n * 3 + 1]! - g) < 1e-4 &&
                Math.abs(peat.colours[n * 3 + 2]! - b) < 1e-4
            );
          };

        if (!coloured(specialTable.Peat!.colour) || !coloured('#6b5034')) {
          faults.push(`${way}: peat not in turves dark and light`);
        }
      }

      // A shoal of tuna, at the surface, as many as the built-in set's, each as long as its fish and swimming round,
      //  each apart in a room only as big as its own length, two of the five leaping; the built-in set's apart too, two
      //  of the five leaping.
      {
        const tuna: SpecialModels = { ids: ['tuna'], across: 0.12, along: 0.5 },
          shoal = lay('Ocean', 'Fish', tuna, -0.2),
          at = shoal.plants.get('tuna') ?? [],
          builtIn = lay('Ocean', 'Fish', null, -0.2).positions,
          highest = Math.max(
            ...Array.from(
              { length: builtIn.length / 3 },
              (_, n) => builtIn[n * 3 + 1]!
            )
          );

        if (
          shoal.taken.length !== specialTable.Fish!.count ||
          shoal.taken.some(([, , room]) => room > 0.0325 + 1e-9)
        ) {
          faults.push(`${way}: tuna rooms ${shoal.taken.map(([, , r]) => r)}`);
        }

        if (!(highest > 0.03)) {
          faults.push(`${way}: no built-in fish leaping (${highest})`);
        }

        const copies = Array.from(
          { length: at.length / PLANT_NUMBERS },
          (_, n) => at.slice(n * PLANT_NUMBERS, (n + 1) * PLANT_NUMBERS)
        );

        if (copies.length !== specialTable.Fish!.count) {
          faults.push(`${way}: ${copies.length} tuna`);
        }

        // Two of the five leaping, as the built-in set's: clear of the water, their fronts raised, as a leap has them
        //  when they swim (`leapLaid`); the rest at the surface, level.
        const leaping = copies.filter((copy) => copy[6] !== 0);

        if (
          leaping.length !== 2 ||
          leaping.some(
            (copy) =>
              Math.abs(copy[6]! - leapLaid().raised) > 1e-6 ||
              Math.abs(copy[1]! - leapLaid().above) > 1e-6
          )
        ) {
          faults.push(
            `${way}: tuna leaping ${leaping.map(
              (copy) => `${copy[1]}, ${copy[6]}`
            )}`
          );
        }

        copies.forEach((copy, k) => {
          const long = 2 * tuna.along * copy[3]!;

          if (
            (copy[6] === 0 && copy[1] !== 0) ||
            !(long <= 0.065 + 1e-9 && long > 0.04)
          ) {
            faults.push(`${way}: a tuna ${long} long at ${copy[1]}`);
          }

          // Each swimming apart from the rest round the square (`spreadBeasts`).
          copies.slice(k + 1).forEach((other) => {
            if (Math.hypot(copy[0]! - other[0]!, copy[2]! - other[2]!) < 0.1) {
              faults.push(`${way}: two tuna together at ${copy[0]},${copy[2]}`);
            }
          });
        });

        // Each swims near the camera (`swimming.ts`), laid where its tuna is, facing its way, at the surface: round a
        //  loop of its own through there, along the way it faces, as wide as one of `SWIM.loops`, clear of the other
        //  tuna's rooms, or, with room for none, where it is; its splash's points, where it leaps, its white splash's,
        //  and none where it doesn't. Most have room for a loop in open sea.
        const swimmers = shoal.swimmers.get('tuna') ?? [],
          swimming = Array.from(
            { length: swimmers.length / SWIMMER_NUMBERS },
            (_, n) =>
              swimmers.slice(n * SWIMMER_NUMBERS, (n + 1) * SWIMMER_NUMBERS)
          );

        if (
          swimming.length !== copies.length ||
          swimming.filter(([u, , v, , cu, cv]) => u !== cu || v !== cv).length <
            3
        ) {
          faults.push(`${way}: ${swimming.length} tuna swim`);
        }

        swimming.forEach(
          ([u, y, v, facing, cu, cv, leaping, first, points]) => {
            const copy = copies.find(
                (copy) =>
                  Math.abs(copy[0]! - u!) < 1e-9 &&
                  Math.abs(copy[2]! - v!) < 1e-9
              ),
              radius = Math.hypot(u! - cu!, v! - cv!),
              tangent =
                ((u! - cu!) * Math.sin(facing!) +
                  (v! - cv!) * Math.cos(facing!)) /
                Math.max(radius, 1e-9),
              white = Array.from(
                { length: points! },
                (_, n) => first! + n
              ).every((point) =>
                [0, 1, 2].every(
                  (at) => (shoal.colours[point * 3 + at] ?? 0) > 0.8
                )
              ),
              // A fish apart's splash is one, under it, with no drops: all its points, a sphere's, and none else.
              whole = (() => {
                const range = Array.from({ length: points! }, (_, n) => [
                    shoal.positions[(first! + n) * 3]!,
                    shoal.positions[(first! + n) * 3 + 2]!,
                  ]),
                  us = range.map(([pu]) => pu!),
                  vs = range.map(([, pv]) => pv!);

                return (
                  points === new SphereGeometry(0.5, 8, 6).index!.count &&
                  Math.abs((Math.max(...us) + Math.min(...us)) / 2 - u!) <
                    1e-6 &&
                  Math.abs((Math.max(...vs) + Math.min(...vs)) / 2 - v!) < 1e-6
                );
              })(),
              clear = shoal.taken.every(
                ([tu, tv, room]) =>
                  Math.hypot(tu - u!, tv - v!) < 1e-6 ||
                  Math.hypot(tu - cu!, tv - cv!) >=
                    radius + 0.0325 + room - 1e-6
              );

            if (
              copy === undefined ||
              Math.abs(copy[4]! - facing!) > 1e-9 ||
              Math.abs(copy[1]! - y! - (leaping ? leapLaid().above : 0)) >
                1e-9 ||
              // Round a loop it's laid on, along it, or, with room for none, where it is.
              (radius > 1e-9 &&
                (!SWIM.loops.some((loop) => Math.abs(loop - radius) < 1e-9) ||
                  Math.abs(tangent) > 1e-9)) ||
              (leaping === 1) !== (copy[6] !== 0) ||
              (leaping === 1 ? !whole || !white : points !== 0) ||
              !clear
            ) {
              faults.push(
                `${way}: a tuna swimming at ${u},${v} round ${cu},${cv} (${radius}, ${tangent}), ${leaping} ${points} ${white} ${clear}`
              );
            }
          }
        );

        // A shoal's fish leap as often as one another (its number, the same for each), each its own while (its own).
        if (
          swimming.some(
            ([, , , , , , , , , , shoalOf]) => shoalOf !== swimming[0]![10]
          ) ||
          new Set(swimming.map(([, , , , , , , , , seed]) => seed)).size !==
            swimming.length
        ) {
          faults.push(
            `${way}: tuna shoal and seeds ${swimming.map((each) =>
              each.slice(9)
            )}`
          );
        }

        // Through a chunk's overlay (`meshOf`), relative to its corner as their plants are: each where the stage finds
        //  its plant's beast (`beastsLaid`), round its centre where it was laid.
        {
          const corner: [number, number] = [16, 2],
            mesh = meshOf(...corner, shoal),
            relative = mesh.swimmers['tuna'] ?? new Float32Array(),
            beasts = beastsLaid(
              'tuna',
              plantMatrices(mesh.plants['tuna']!, PLANT_NUMBERS, 1),
              corner
            ),
            found = Array.from(
              { length: relative.length / SWIMMER_NUMBERS },
              (_, n) => {
                const at = (k: number) => relative[n * SWIMMER_NUMBERS + k]!,
                  laid = swimming[n]!;

                return (
                  beasts.has(
                    `tuna ${(corner[0] + at(0)).toFixed(3)},${(
                      corner[1] + at(2)
                    ).toFixed(3)}`
                  ) &&
                  Math.abs(corner[0] + at(4) - laid[4]!) < 1e-5 &&
                  Math.abs(corner[1] + at(5) - laid[5]!) < 1e-5
                );
              }
            );

          if (found.length !== swimming.length || !found.every(Boolean)) {
            faults.push(`${way}: tuna through the chunk's overlay ${found}`);
          }
        }
      }

      // Tuna by a shore, the land along one side of their square at sea, near or far: each at sea, and all of the loop
      //  it swims round at sea, so none swims over the land (#1935).
      {
        const tuna: SpecialModels = { ids: ['tuna'], across: 0.12, along: 0.5 },
          [cu, cv] = layout.centre(x, y);

        // In a bay, land on three sides of it, open to the west.
        [0.3, 0.4].forEach((coast) => {
          const heightAt = (u: number, v: number): number =>
              u - cu > coast || Math.abs(v - cv) > coast ? 0.2 : -0.6,
            laid =
              lay('Ocean', 'Fish', tuna, -0.6, { heightAt }).swimmers.get(
                'tuna'
              ) ?? [],
            fish = Array.from(
              { length: laid.length / SWIMMER_NUMBERS },
              (_, n) =>
                laid.slice(n * SWIMMER_NUMBERS, (n + 1) * SWIMMER_NUMBERS)
            ),
            ashore = fish.filter(([u, , v, , mu, mv]) => {
              const out =
                Math.hypot(u! - mu!, v! - mv!) +
                0.0325 +
                (Math.hypot(u! - mu!, v! - mv!) < 1e-9 ? SWIM.drift : 0);

              return (
                heightAt(u!, v!) >= 0 ||
                Array.from(
                  { length: 24 },
                  (_, k) => (k / 24) * Math.PI * 2
                ).some(
                  (angle) =>
                    heightAt(
                      mu! + Math.cos(angle) * out,
                      mv! + Math.sin(angle) * out
                    ) >= 0
                )
              );
            });

          if (fish.length === 0 || ashore.length > 0) {
            faults.push(
              `${way}: tuna in a bay ${coast} across: ${fish.length} laid, ${
                ashore.length
              } swimming ashore ${JSON.stringify(
                ashore.map((f) =>
                  [f[0]! - cu, f[2]! - cv, f[4]! - cu, f[5]! - cv].map(
                    (n) => +n.toFixed(3)
                  )
                )
              )}`
            );
          }
        });

        [0.05, 0.12, 0.2, 0.3].forEach((coast) =>
          (
            [
              [1, 0],
              [0, 1],
              [-1, 0],
              [0.7, -0.7],
            ] as const
          ).forEach(([du, dv]) => {
            const heightAt = (u: number, v: number): number =>
                (u - cu) * du + (v - cv) * dv > coast ? 0.2 : -0.6,
              laid =
                lay('Ocean', 'Fish', tuna, -0.6, { heightAt }).swimmers.get(
                  'tuna'
                ) ?? [],
              fish = Array.from(
                { length: laid.length / SWIMMER_NUMBERS },
                (_, n) =>
                  laid.slice(n * SWIMMER_NUMBERS, (n + 1) * SWIMMER_NUMBERS)
              ),
              ashore = fish.filter(([u, , v, , mu, mv]) => {
                // Its fish's half length, and how far one with no loop drifts where it is.
                const out =
                  Math.hypot(u! - mu!, v! - mv!) +
                  0.0325 +
                  (Math.hypot(u! - mu!, v! - mv!) < 1e-9 ? SWIM.drift : 0);

                return (
                  heightAt(u!, v!) >= 0 ||
                  Array.from(
                    { length: 24 },
                    (_, k) => (k / 24) * Math.PI * 2
                  ).some(
                    (angle) =>
                      heightAt(
                        mu! + Math.cos(angle) * out,
                        mv! + Math.sin(angle) * out
                      ) >= 0
                  )
                );
              });

            if (fish.length === 0 || ashore.length > 0) {
              faults.push(
                `${way}: tuna by a shore ${coast} away towards ${du},${dv}: ${
                  fish.length
                } laid, ${ashore.length} swimming ashore ${JSON.stringify(
                  ashore.map((f) =>
                    [f[0]! - cu, f[2]! - cv, f[4]! - cu, f[5]! - cv].map(
                      (n) => +n.toFixed(3)
                    )
                  )
                )}`
              );
            }
          })
        );
      }

      // A strait too narrow for all of its fish apart: as many as fit, never fewer than one where any does, each with
      //  its own loop or none (never round a middle another swims round too), and all of each loop at sea (#1935).
      {
        const tuna: SpecialModels = { ids: ['tuna'], across: 0.12, along: 0.5 },
          [cu, cv] = layout.centre(x, y),
          counts: number[] = [],
          // How tall a tuna's drawn in open sea, at its own size: one in less room is drawn smaller (`specialModels`).
          full = lay('Ocean', 'Fish', tuna, -0.6).plants.get('tuna')![3]!;

        [0.06, 0.08, 0.09, 0.1, 0.12, 0.16, 0.24, 0.4].forEach((wide) =>
          (
            [
              [1, 0],
              [0, 1],
              [0.7, -0.7],
            ] as const
          ).forEach(([du, dv]) => {
            const heightAt = (u: number, v: number): number =>
                Math.abs((u - cu) * du + (v - cv) * dv) > wide / 2 ? 0.2 : -0.6,
              into = lay('Ocean', 'Fish', tuna, -0.6, { heightAt }),
              laid = into.swimmers.get('tuna') ?? [],
              plants = into.plants.get('tuna') ?? [],
              // Each one's half length, as it's drawn.
              halfOf = (u: number, v: number): number => {
                for (let n = 0; n < plants.length; n += PLANT_NUMBERS) {
                  if (Math.hypot(plants[n]! - u, plants[n + 2]! - v) < 1e-6) {
                    return (0.0325 * plants[n + 3]!) / full;
                  }
                }

                return 0.0325;
              },
              fish = Array.from(
                { length: laid.length / SWIMMER_NUMBERS },
                (_, n) => swimmerFrom(laid, n, [0, 0]).swimmer
              ),
              shared = fish.filter(
                ({ home, centre }, n) =>
                  Math.hypot(home[0] - centre[0], home[2] - centre[1]) > 1e-9 &&
                  fish.some(
                    (other, m) =>
                      m !== n &&
                      Math.hypot(
                        other.centre[0] - centre[0],
                        other.centre[1] - centre[1]
                      ) < 1e-9
                  )
              ),
              ashore = fish.filter(({ home, centre }) => {
                const out =
                  Math.hypot(home[0] - centre[0], home[2] - centre[1]) +
                  halfOf(home[0], home[2]) +
                  (Math.hypot(home[0] - centre[0], home[2] - centre[1]) < 1e-9
                    ? SWIM.drift
                    : 0);

                return (
                  heightAt(home[0], home[2]) >= 0 ||
                  Array.from(
                    { length: 24 },
                    (_, k) => (k / 24) * Math.PI * 2
                  ).some(
                    (angle) =>
                      heightAt(
                        centre[0] + Math.cos(angle) * out,
                        centre[1] + Math.sin(angle) * out
                      ) >= 0
                  )
                );
              });

            counts.push(fish.length);

            if (shared.length > 0 || ashore.length > 0) {
              faults.push(
                `${way}: tuna in a strait ${wide} wide towards ${du},${dv}: ${
                  fish.length
                } laid, ${shared.length} sharing a middle, ${
                  ashore.length
                } swimming ashore ${JSON.stringify(
                  ashore.map(({ home, centre }) =>
                    [
                      home[0] - cu,
                      home[2] - cv,
                      centre[0] - cu,
                      centre[1] - cv,
                    ].map((n) => +n.toFixed(4))
                  )
                )}`
              );
            }
          })
        );

        // Some strait narrow enough for fewer than all of them, and wide enough for one, as the shoal's laid apart.
        if (
          !counts.some(
            (count) => count > 0 && count < specialTable.Fish!.count
          ) ||
          counts[counts.length - 1] !== specialTable.Fish!.count
        ) {
          faults.push(`${way}: tuna in straits laid ${counts.join(', ')}`);
        }
      }

      // An Ocean square that's all land, as none is: no fish laid over it (#1935).
      {
        const tuna: SpecialModels = { ids: ['tuna'], across: 0.12, along: 0.5 },
          laid = lay('Ocean', 'Fish', tuna, 0.1).swimmers.get('tuna') ?? [];

        if (laid.length > 0) {
          faults.push(
            `${way}: ${laid.length / SWIMMER_NUMBERS} tuna laid over the land`
          );
        }
      }
    }
  );

  expect(
    'on every grid, a herd’s beasts as many as the built-in set’s, each the next model, on the square, no bigger than the built-in beast, apart round the square, each turned its own way, no bigger than in its herd, together where there’s no room apart (the rooms they took given back), on the land on a shore, none of the built-in set’s with them; a whale and tuna at the surface, as long as the built-in set’s, tuna by a shore all swimming at sea, the tuna apart, each in a room its own length, two leaping, as the built-in set’s; a set’s log piles two, an oasis’s palms as many as the built-in set’s, round the map’s pool, none taller than 1.5 of its length; the built-in set’s without models, its peat in turves dark and light',
    faults.slice(0, 6),
    []
  );
  expect(
    'a thin beast as long as the cap, where there’s room',
    capped.some(Boolean),
    true
  );
}

// The land laid as a fresh map lays it once the sets' specials arrive, with the towns shown and hidden; a chunk of sea
//  with only a whale on it laid.
{
  const size = 34,
    recording = () => {
      const overlays = new Map<string, string>();

      return {
        overlays,
        stage: {
          setChunk: () => undefined,
          setOverlay: (
            i: number,
            j: number,
            mesh: {
              positions: Float32Array;
              plants: { [id: string]: Float32Array };
            } | null
          ) =>
            overlays.set(
              `${i},${j}`,
              mesh === null
                ? 'null'
                : JSON.stringify([
                    Array.from(mesh.positions),
                    Object.entries(mesh.plants).map(([id, at]) => [
                      id,
                      Array.from(at),
                    ]),
                  ])
            ),
        } as unknown as Stage,
      };
    },
    specials = new Map<string, SpecialModels>([
      ['Buffalo', { ids: ['bison'], across: 0.52, along: 1.3 }],
      ['Whales', { ids: ['whale'], across: 5.4, along: 12.5 }],
      ['Game', { ids: ['elk'], across: 0.4, along: 1.2 }],
      ['Tundra:Game', { ids: ['caribou'], across: 0.4, along: 1.1 }],
    ]),
    faults: string[] = [];

  (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
    (topologyId) => {
      const tiles = Array.from({ length: size * size }, (_, index) => {
          const x = index % size,
            y = Math.floor(index / size),
            water = y >= 20,
            // Game in the forest and on the tundra, south of the plains.
            terrain = water
              ? 'Ocean'
              : y >= 16
              ? 'Tundra'
              : y >= 12
              ? 'Forest'
              : 'Plains',
            feature =
              (x * 7 + y * 3) % 11 === 0
                ? water
                  ? 'Whales'
                  : y >= 12
                  ? 'Game'
                  : 'Buffalo'
                : null;

          return {
            x,
            y,
            terrain: {
              _: terrain,
              __: [terrain],
              features: feature === null ? [] : [{ _: feature }],
            },
            improvements: [],
            units: [],
            city:
              x === 5 && y === 5
                ? { id: 'City-1', name: 'Town', growth: { size: 8 } }
                : null,
            goodyHut: null,
            isWater: water,
          };
        }),
        world = new World({
          _: 'World',
          __: ['World', 'DataObject'],
          id: 'world',
          width: size,
          height: size,
          topologyId,
          tiles: tiles as never,
        }),
        played = new Land(world),
        { overlays, stage } = recording();

      played.queueAll(0, 0);
      played.build(stage, null);
      played.growWith(new Map(), 0, 0, new Map(), specials);
      played.build(stage, null);

      const fresh = new Land(world),
        { overlays: freshOverlays, stage: freshStage } = recording();

      fresh.growWith(new Map(), 0, 0, new Map(), specials);
      fresh.queueAll(0, 0);
      fresh.build(freshStage, null);

      [...freshOverlays]
        .filter(([key, laid]) => laid !== overlays.get(key))
        .forEach(([key]) => faults.push(`${topologyId}: chunk ${key}`));

      played.showTowns(false, 0, 0);
      played.build(stage, null);
      fresh.showTowns(false, 0, 0);
      fresh.build(freshStage, null);
      [...freshOverlays]
        .filter(([key, laid]) => laid !== overlays.get(key))
        .forEach(([key]) =>
          faults.push(`${topologyId}: chunk ${key}, towns hidden`)
        );

      // Each drawn: the tundra's own caribou there, and elk in the forest.
      ['whale', 'bison', 'elk', 'caribou'].forEach((id) => {
        if (![...overlays.values()].some((laid) => laid.includes(`"${id}"`))) {
          faults.push(`${topologyId}: no ${id} laid`);
        }
      });
    }
  );

  expect(
    'on every grid, the land laid as a fresh map lays it once the specials’ models arrive, the towns shown and hidden, whales laid at sea, caribou on the tundra and elk in the forest',
    faults.slice(0, 6),
    []
  );
}

// Fish off a real coast (#1935): the land laid as a map's relief lays it, its sea floor rising to the shore across an
//  Ocean square beside the land, its coast winding round bays and points, on a square grid and a hex one. A Fish special by the land
//  lays all of its fish, and none of them, all of its body, ever swims over the land.
{
  const faults: string[] = [];

  (['square', 'hex-odd-r'] as const).forEach((topologyId) => {
    const width = 24,
      height = 20,
      topology = topologyFor({ width, height, topologyId } as never),
      layout = groundLayoutFor({
        width,
        height,
        topologyId,
        wrapsY: topology.wrapsY(),
      } as never),
      // A share, 0 to 1, for a square, the same each time; and land in blobs where a square and its neighbours' are
      //  high, so the coast winds, with bays and points.
      shareAt = (x: number, y: number): number => {
        let hash = Math.imul(
          (((x + width) % width) * 31 + ((y + height) % height) * 977 + 1000) ^
            0x9e3779b1,
          0x85ebca6b
        );

        hash ^= hash >>> 13;
        hash = Math.imul(hash, 0xc2b2ae35);
        hash ^= hash >>> 16;

        return (hash >>> 0) / 4294967296;
      },
      isLand = (x: number, y: number): boolean => {
        let total = 0;

        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            total += shareAt(x + dx, y + dy);
          }
        }

        return total / 9 > 0.52;
      },
      relief = createRelief({
        layout,
        source: {
          width,
          height,
          wrapsY: topology.wrapsY(),
          terrainAt: (x: number, y: number) =>
            isLand(x, y) ? 'Grassland' : 'Ocean',
          waterAt: (x: number, y: number) => !isLand(x, y),
          neighbours: (x: number, y: number) =>
            topology
              .directions()
              .map((way) => topology.neighbour(x, y, way))
              .filter((square: unknown) => square !== null),
        } as never,
      });

    // Every square at sea beside the land, but at the grid's top and bottom.
    Array.from({ length: (height - 4) * width }, (_, at): [number, number] => [
      at % width,
      2 + Math.floor(at / width),
    ])
      .filter(
        ([x, y]) =>
          !isLand(x, y) &&
          topology.directions().some((way) => {
            const beside = topology.neighbour(x, y, way) as
              | [number, number]
              | null;

            return beside !== null && isLand(...beside);
          })
      )
      .forEach(([x, y]) => {
        const into = soup(),
          place = {
            centre: layout.centre(x!, y!),
            toward: ([dx, dy]: [number, number]) =>
              layout.centre(x! + dx, y! + dy),
            radius: 0.5,
            inner: 0.35,
            heightAt: (u: number, v: number) => relief.height(u, v),
            seed: Math.imul(x!, 73856093) ^ Math.imul(y!, 19349663),
            latitude: 0.5,
            outline: layout.outline(x!, y!),
            owns: (u: number, v: number) =>
              layout.tileAt(u, v).join() === [x, y].join(),
            around: topology
              .directions()
              .map((way) => topology.offset(way, x!, y!)),
            period: layout.period(),
            specialModel: () => ({ ids: ['tuna'], across: 0.12, along: 0.5 }),
          };

        layOverlay(
          overlayFor(
            {
              terrain: { _: 'Ocean', __: ['Ocean'], features: [{ _: 'Fish' }] },
              improvements: [],
              goodyHut: null,
              isWater: true,
            } as never,
            []
          )!,
          place as never,
          into
        );

        const laid = into.swimmers.get('tuna') ?? [],
          count = laid.length / SWIMMER_NUMBERS;
        let highest = -Infinity,
          intoFloor = -Infinity;

        for (let n = 0; n < count; n++) {
          const { swimmer } = swimmerFrom(laid, n, [0, 0]);

          for (let seconds = 0; seconds < 60; seconds += 0.1) {
            const {
              at: [u, y, v],
              facing,
              raised,
            } = swimPose(swimmer, seconds);

            // All of it over the sea floor as it dips and leaps, never in it: its belly, and its nose and its tail
            //  as it's tipped, round its middle.
            [-1, 0, 1].forEach((end) => {
              const along = Math.cos(raised) * 0.0325 * end;

              intoFloor = Math.max(
                intoFloor,
                relief.height(
                  u + Math.sin(facing) * along,
                  v + Math.cos(facing) * along
                ) -
                  (y + Math.sin(raised) * 0.0325 * end)
              );
            });

            // Its nose, its middle and its tail.
            [-1, 0, 1].forEach((end) => {
              highest = Math.max(
                highest,
                relief.height(
                  u + Math.sin(facing) * 0.0325 * end,
                  v + Math.cos(facing) * 0.0325 * end
                )
              );
            });
          }
        }

        if (
          count !== specialTable.Fish!.count ||
          highest >= 0 ||
          intoFloor > -0.003
        ) {
          faults.push(
            `${topologyId} ${x},${y}: ${count} tuna, the highest ground under one ${highest.toFixed(
              4
            )}, dipping ${intoFloor.toFixed(4)} from the floor`
          );
        }
      });
  });

  expect(
    'fish off a real, winding coast, on a square grid and a hex one: every fish laid, none ever swimming over the land, and none dipping into the sea floor',
    faults,
    []
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL specialModels: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS specialModels (${checks} checks)\n`);
