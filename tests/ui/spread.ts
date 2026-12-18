// The beasts and fish of a special each standing apart round its square (`spreadBeasts`, `spreadPlan`): each square
//  grouped its own way, so wide stretches of them don't look alike; every fish of a shoal laid in open sea; none ever
//  over the land of a coast, all of its room and its drift in the water (#1935); a herd's beasts on the land, apart;
//  and the same square laid the same each time.

import overlayFor from '@civ-clone/ui-map-3d/overlay/overlayFor';
import {
  OverlayPlace,
  PLANT_NUMBERS,
  SPREAD_GROUPS,
  SpecialModels,
  layOverlay,
  soup,
  spreadPlan,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import Land from '@civ-clone/ui-map-3d/Land';
import { SWIM } from '@civ-clone/ui-map-3d/swimming';
import World from '@civ-clone/ui-map/components/World';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import { specialTable } from '@civ-clone/ui-models-builtin/specials';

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

const tuna: SpecialModels = { ids: ['tuna'], across: 0.12, along: 0.5 },
  bison: SpecialModels = {
    ids: ['bison-a', 'bison-b'],
    across: 0.52,
    along: 1.3,
  },
  fishCount = specialTable.Fish!.count,
  herdCount = specialTable.Buffalo!.count;

(['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) => {
    const N = 12,
      world = new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width: N,
        height: N,
        topologyId,
        tiles: Array.from({ length: N * N }, (_, index) => ({
          x: index % N,
          y: Math.floor(index / N),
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
      way = topologyId,
      // Each copy laid on the square at (`x`, `y`), where the land's `heightAt`, by where it is.
      layAt = (
        x: number,
        y: number,
        terrain: string,
        feature: string,
        models: SpecialModels,
        heightAt: (u: number, v: number) => number
      ): [number, number, number][] => {
        const into = soup(),
          place: OverlayPlace = {
            centre: layout.centre(x, y),
            toward: ([dx, dy]) => layout.centre(x + dx, y + dy),
            radius: 0.5,
            inner: 0.35,
            heightAt,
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
            specialModel: () => models,
          };

        layOverlay(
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
          place,
          into
        );

        return [...into.plants.values()].flatMap((numbers) =>
          Array.from(
            { length: numbers.length / PLANT_NUMBERS },
            (_, n): [number, number, number] => [
              numbers[n * PLANT_NUMBERS]!,
              numbers[n * PLANT_NUMBERS + 2]!,
              numbers[n * PLANT_NUMBERS + 3]!,
            ]
          )
        );
      },
      squares: [number, number][] = [];

    for (let y = 2; y < 8; y++) {
      for (let x = 2; x < 8; x++) {
        squares.push([x, y]);
      }
    }

    // Open sea: every fish laid, each square's grouped its own way. Even round, as they were, each is a fifth of the
    //  way round from the next; grouped, most squares have two a good deal nearer than that.
    const shoals = squares.map(([x, y]) => {
        const [cu, cv] = layout.centre(x, y);

        return layAt(x, y, 'Ocean', 'Fish', tuna, () => -0.2).map(([u, v]) =>
          Math.atan2(v - cv, u - cu)
        );
      }),
      grouped = shoals.filter((angles) => {
        const sorted = [...angles].sort((a, b) => a - b),
          gaps = sorted.map(
            (angle, k) =>
              (k === sorted.length - 1
                ? sorted[0]! + Math.PI * 2
                : sorted[k + 1]!) - angle
          );

        return Math.min(...gaps) < ((Math.PI * 2) / fishCount) * 0.6;
      }).length;

    expect(
      `${way}: in open sea, every fish of every shoal laid; most squares' grouped, not evenly round`,
      [
        shoals.every((angles) => angles.length === fishCount),
        grouped > squares.length / 2,
      ],
      [true, true]
    );

    // A coast through each square, its land past a line some way off its middle, each square's its own way: no fish
    //  with any of its length or its drift over the land.
    //  And a little sea, a round pool of it 0.3 off the middle, with room for only some of the shoal: those laid, none
    //  over the land round it.
    const overLand: string[] = [],
      crowded: number[] = [],
      coasted: number[] = [];

    [0.18, -1].forEach((past) =>
      squares.forEach(([x, y]) => {
        const [cu, cv] = layout.centre(x, y),
          towards = (((x * 7 + y * 3) % 8) / 8) * Math.PI * 2,
          heightAt = (u: number, v: number) =>
            (
              past < 0
                ? Math.hypot(
                    u - cu - Math.cos(towards) * 0.3,
                    v - cv - Math.sin(towards) * 0.3
                  ) > 0.1
                : (u - cu) * Math.cos(towards) + (v - cv) * Math.sin(towards) >
                  past
            )
              ? 0.05
              : -0.2,
          laid = layAt(x, y, 'Ocean', 'Fish', tuna, heightAt);

        if (past < 0) {
          crowded.push(laid.length);
        } else {
          coasted.push(laid.length);
        }

        laid.forEach(([u, v, scale]) => {
          // Half its length as it's drawn, and as far as it drifts.
          const reach = tuna.along * scale + SWIM.drift,
            dry = Array.from({ length: 24 }, (_, k) => (k / 24) * Math.PI * 2)
              .map((angle) => [
                u + Math.cos(angle) * reach,
                v + Math.sin(angle) * reach,
              ])
              .concat([[u, v]])
              .some(([pu, pv]) => heightAt(pu!, pv!) >= 0);

          if (dry) {
            overLand.push(`${x},${y}: a fish at ${u},${v}`);
          }
        });
      })
    );

    expect(
      `${way}: no fish laid over the land of a coast, each coast with some; in a little sea, some of a shoal laid but not all`,
      [
        overLand,
        coasted.every((count) => count > 0),
        crowded.some((count) => count > 0 && count < fishCount),
      ],
      [[], true, true]
    );

    // A herd on the plains: each of its beasts apart, the same square laid the same each time.
    const herds = squares.map(([x, y]) =>
        layAt(x, y, 'Plains', 'Buffalo', bison, () => 0)
      ),
      [x0, y0] = squares[7]!;

    expect(
      `${way}: every herd's beasts laid, each a good way from the rest; a square laid again just as it was`,
      [
        herds.every(
          (beasts) =>
            beasts.length === herdCount &&
            beasts.every(([u, v], k) =>
              beasts
                .slice(k + 1)
                .every(([ou, ov]) => Math.hypot(u - ou, v - ov) >= 0.15)
            )
        ),
        JSON.stringify(layAt(x0, y0, 'Plains', 'Buffalo', bison, () => 0)) ===
          JSON.stringify(herds[7]),
      ],
      [true, true]
    );
  }
);

// The plan itself: as many ways as asked, in as few groups as one and as many as three, never more than there are.
{
  const counts = new Set<number>();

  for (let seed = 1; seed < 400; seed += 7) {
    const plan = spreadPlan(seed * 2654435761, 0, 5),
      // Its groups: ways round within a group's spread of the next.
      sorted = plan.map(([angle]) => angle).sort((a, b) => a - b);

    counts.add(
      sorted.filter(
        (angle, k) =>
          k === 0 || angle - sorted[k - 1]! > SPREAD_GROUPS.across * 1.6
      ).length
    );
  }

  expect(
    'squares are grouped differently, in from one to three groups',
    [
      spreadPlan(5, 0, 5).length,
      spreadPlan(5, 0, 1).length,
      counts.size > 2 && Math.max(...counts) <= SPREAD_GROUPS.groups[1],
      spreadPlan(5, 0, 3, 1).every(([, out]) => out <= 1) &&
        spreadPlan(5, 0, 5).every(
          ([, out]) =>
            out >= SPREAD_GROUPS.out[0] * (1 - SPREAD_GROUPS.scatter) - 1e-9 &&
            out <= SPREAD_GROUPS.out[1] * (1 + SPREAD_GROUPS.scatter) + 1e-9
        ),
    ],
    [5, 1, true, true]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL spread: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS spread (${checks} checks)\n`);
