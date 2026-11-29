// A battle's square lit with motion reduced (`battleLights.ts`, docs/3d-renderer.md §8.2): coming up, staying a little
//  and going, once; lit again by another battle while it's lit: held on as long after it as its own light would be, or,
//  going, coming up again smoothly from as bright as it is, so a series of battles doesn't dim it away, never more than
//  once each rise and hold; gone, to be lit afresh. And its band's colours, in two tones, as solid as its light.

import {
  BATTLE_LIGHT,
  BattleLight,
  battleLight,
  darkness,
  lightAt,
  litAgain,
  litColours,
} from '@civ-clone/ui-map-3d/battleLights';
import { HIGHLIGHT } from '@civ-clone/ui-map-3d/highlight';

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

const { rise, hold, fall, peak } = BATTLE_LIGHT,
  round = (value: number | null) =>
    value === null ? null : Math.round(value * 1e6) / 1e6,
  // How long `ms` is, sampled every 10 ms.
  sampledFor = (ms: number) => Math.ceil(ms / 10) * 10;

// Lit at 1000: dark at its start, half way up half way through its rise, at its brightest from the end of its rise
//  to the end of its hold, half way down half way through its fall, and gone at its end.
{
  const light = battleLight(1000);

  expect(
    'lit once: up over its rise, held, down over its fall, then gone',
    [
      1000,
      1000 + rise / 2,
      1000 + rise,
      1000 + rise + hold - 1,
      1000 + rise + hold + fall / 2,
      1000 + rise + hold + fall - 1e-6,
      1000 + rise + hold + fall,
    ].map((now) => round(lightAt(light, now))),
    [0, peak / 2, peak, peak, peak / 2, 0, null]
  );
}

// How bright a light is every 10 ms from 1000 till it's gone, lit again at each of `again`, in turn: how long it's lit,
//  each time it came up again once it had started going, the most it changed from one sample to the next, and how dim
//  it was at its dimmest from its first time at its brightest till the last battle.
const sampled = (again: number[]) => {
  let light: BattleLight = battleLight(1000),
    falling = false,
    last = 0,
    peaked: number | null = null;
  const strengths: number[] = [],
    roseAgain: number[] = [];

  for (let now = 1000; now < 9000; now += 10) {
    again
      .filter((at) => at > now - 10 && at <= now)
      .forEach((at) => (light = litAgain(light, at) ?? battleLight(at)));

    const strength = lightAt(light, now);

    if (strength === null) {
      break;
    }

    if (strength < last) {
      falling = true;
    } else if (falling && strength > last) {
      roseAgain.push(now);
      falling = false;
    }

    if (strength === peak) {
      peaked ??= now;
    }

    last = strength;
    strengths.push(strength);
  }

  const lastAgain = Math.max(0, ...again),
    between = strengths.filter(
      (_, index) =>
        peaked !== null &&
        1000 + index * 10 >= peaked &&
        1000 + index * 10 <= lastAgain
    );

  return {
    length: strengths.length * 10,
    roseAgain,
    steepest: Math.max(
      ...strengths
        .slice(1)
        .map((now, index) => Math.abs(now - strengths[index]!))
    ),
    dimmest: between.length === 0 ? null : Math.min(...between),
  };
};

// Lit again as it comes up, at its brightest, and as it goes: each keeps it at its brightest as long after it as a
//  light of its own would be; going, it comes up again; and a series, as a player attacking a stack a unit at a time,
//  a key each, never dims away.
{
  const once = sampled([]),
    rising = sampled([1000 + rise / 2]),
    held = sampled([1000 + rise + hold / 2]),
    going = sampled([1000 + rise + hold + fall / 2]),
    // Battles 0.7 s apart, as the fourth review of #1456 found dimmed it away by the third or fourth.
    series = sampled([1700, 2400, 3100, 3800, 4500]),
    // Battles as quick as a key each, half a second apart: held steady throughout, never coming up again.
    quick = sampled([1500, 2000, 2500, 3000]),
    goingAt = 1000 + rise + hold + fall / 2,
    goingLight = litAgain(battleLight(1000), goingAt)!;

  expect(
    'lit again: coming up or held, held on as long after it as its own light would be; going, up again from as bright as it is; a series never dims away, coming up again no more than once each rise and hold, without a jump; half a second apart, steady',
    [
      once.length,
      rising.length,
      held.length,
      going.length,
      [once, rising, held, quick].map(({ roseAgain }) => roseAgain.length),
      going.roseAgain.length,
      series.roseAgain.length,
      series.roseAgain
        .slice(1)
        .every((at, index) => at - series.roseAgain[index]! >= rise + hold),
      // Never dimmer, from its first time at its brightest to the last battle, than it is a third of the way through
      //  its fall, which it's no further into when each battle comes; nor jumping, faster than its rise from dark.
      series.dimmest !== null && series.dimmest > 0.7 * peak,
      [once, going, series, quick].every(
        ({ steepest }) => steepest <= (peak * 1.5 * 10) / rise + 1e-9
      ),
      series.length,
      quick.length,
      // Lit again going: from as bright as it was, at once, up to its brightest over its rise, held, then going.
      [
        round(lightAt(goingLight, goingAt)),
        round(lightAt(goingLight, goingAt + rise)),
        round(lightAt(goingLight, goingAt + rise + hold - 1)),
        round(lightAt(goingLight, goingAt + rise + hold + fall / 2)),
      ],
      // Gone: to be lit afresh.
      litAgain(battleLight(1000), 1000 + rise + hold + fall + 10),
    ],
    [
      sampledFor(rise + hold + fall),
      sampledFor(rise / 2 + rise + hold + fall),
      sampledFor(rise + hold / 2 + rise + hold + fall),
      sampledFor(rise + hold + fall / 2 + rise + hold + fall),
      [0, 0, 0, 0],
      1,
      5,
      true,
      true,
      true,
      sampledFor(4500 - 1000 + rise + hold + fall),
      sampledFor(3000 - 1000 + rise + hold + fall),
      [peak / 2, peak, peak, peak / 2],
      null,
    ]
  );
}

// Its band's colours, in two tones: light within, from a third of its width in, dark at the outline, and smoothly
//  between; each as solid as the band there times how bright it's lit; written into the band's own where it's lit
//  already.
{
  const { edge } = HIGHLIGHT,
    near = (value: number) => Math.round(value * 1e4) / 1e4,
    // How bright the band is a third of its width in (`highlightOf`).
    ring = edge * (1 - (1 / 9) * (3 - 2 / 3)),
    brightness = new Float32Array([0, ring, (ring + edge) / 2, edge]),
    tones = [
      [0.1, 0, 0],
      [1, 0.5, 0.25],
    ] as const,
    made = litColours(brightness, tones, peak),
    into = new Float32Array(16).fill(9),
    written = litColours(brightness, tones, 0.5, into);

  expect(
    'its band’s colours: light within, dark at the outline, smoothly between, as solid as the band there times how bright it’s lit; into its own where given',
    [
      [...made].map(near),
      written === into,
      [...into].filter((_, at) => at % 4 === 3).map(near),
      [0, ring, edge, edge * 1.2].map((each) => near(darkness(each))),
    ],
    [
      [
        1,
        0.5,
        0.25,
        0,
        1,
        0.5,
        0.25,
        near(ring * peak),
        0.55,
        0.25,
        0.125,
        near(((ring + edge) / 2) * peak),
        0.1,
        0,
        0,
        near(edge * peak),
      ],
      true,
      [0, ring * 0.5, (ring + edge) / 4, edge * 0.5].map(near),
      [0, 0, 1, 1],
    ]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL battle-lights: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS battle-lights (${checks} checks)\n`);
