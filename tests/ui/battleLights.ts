// A battle's square lit with motion reduced (`battleLights.ts`, docs/3d-renderer.md §8.2): coming up, staying a little
//  and going, once; lit again by another battle while it's lit, staying longer, from as bright as it is then, so it
//  never comes up again once it's going; gone, lit afresh.

import {
  BATTLE_LIGHT,
  BattleLight,
  battleLight,
  lightAt,
  litAgain,
} from '@civ-clone/ui-map-3d/battleLights';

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

// How bright a light is every 10 ms from 1000 till it's gone, lit again at each of `again`, in turn; and whether it
//  ever came up again once it had started going.
const sampled = (again: number[]) => {
  let light: BattleLight = battleLight(1000),
    falling = false,
    roseAgain = false,
    last = 0;
  const strengths: number[] = [];

  for (let now = 1000; now < 5000; now += 10) {
    again
      .filter((at) => at > now - 10 && at <= now)
      .forEach((at) => (light = litAgain(light, at)));

    const strength = lightAt(light, now);

    if (strength === null) {
      break;
    }

    if (strength < last) {
      falling = true;
    } else if (falling && strength > last) {
      roseAgain = true;
    }

    last = strength;
    strengths.push(strength);
  }

  return { length: strengths.length * 10, roseAgain };
};

// Lit again as it comes up, at its brightest, and as it goes: each keeps it lit longer, by as long as it holds from
//  then, but never comes up again once it's going; lit again once it's gone, it's lit afresh.
{
  const once = sampled([]),
    rising = sampled([1000 + rise / 2]),
    held = sampled([1000 + rise + hold / 2]),
    going = sampled([1000 + rise + hold + fall / 2]),
    // Lit again as it's held, and then twice more just as it would start going, each at the end of its hold.
    twice = litAgain(battleLight(1000), 1300),
    thriceAt = [1300, twice.until, litAgain(twice, twice.until).until],
    thrice = sampled(thriceAt),
    goingLight = litAgain(battleLight(1000), 1000 + rise + hold + fall / 2),
    gone = litAgain(battleLight(1000), 1000 + rise + hold + fall + 10);

  expect(
    'lit again: as it comes up, as before; held or going, held from then as bright as it is, then going; never up again once going; gone, lit afresh',
    [
      once.length,
      rising.length,
      held.length,
      going.length,
      [once, rising, held, going, thrice].map(({ roseAgain }) => roseAgain),
      // Held from the last, at its brightest to the end of its hold, then going.
      thrice.length,
      round(
        lightAt(
          thriceAt.reduce(litAgain, battleLight(1000)),
          thriceAt[2]! + hold - 1
        )
      ),
      round(lightAt(goingLight, 1000 + rise + hold + fall / 2 + hold - 1)),
      gone,
    ],
    [
      sampledFor(rise + hold + fall),
      sampledFor(rise + hold + fall),
      sampledFor(rise + hold / 2 + hold + fall),
      sampledFor(rise + hold + fall / 2 + hold + fall),
      [false, false, false, false, false],
      sampledFor(thriceAt[2]! - 1000 + hold + fall),
      peak,
      peak / 2,
      battleLight(1000 + rise + hold + fall + 10),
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
