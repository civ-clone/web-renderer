// A ruin's glow on the 3D map's stage (#1513, #1575): a chunk whose only moving thing is the glow round a goody hut
//  keeps frames going while the glow's in sight, by the glow's own bounds, as with no wind, where the plants' and the
//  land's aren't looked at.
import './lib/dom';
import { fakeWebGL } from './lib/fakeWebGL';
import overlayFor from '@civ-clone/ui-map-3d/overlay/overlayFor';
import overlayMesh, {
  OverlayPlace,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import { createStage } from '@civ-clone/ui-map-3d/stage';
import { Orbit } from '@civ-clone/ui-map-3d/camera/orbit';
import { Tile } from '@civ-clone/ui-protocol/types';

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

const canvas = document.createElement('canvas');

Object.assign(canvas, {
  getContext: () => fakeWebGL(),
  addEventListener: () => {},
  removeEventListener: () => {},
  width: 640,
  height: 480,
});

// A square at (17, 3), of a world 80 across and 50 down, on flat land.
const place: OverlayPlace = {
  centre: [17.5, 3.5],
  toward: ([dx, dy]) => [17.5 + dx, 3.5 + dy],
  radius: 0.5,
  inner: 0.5,
  heightAt: () => 0.1,
  seed: 17 * 7919 + 3,
  latitude: 0.5,
  outline: [
    [17, 3],
    [18, 3],
    [18, 4],
    [17, 4],
  ],
  owns: (u, v) => Math.floor(u) === 17 && Math.floor(v) === 3,
  around: [],
  period: { u: 80, v: null },
};

const hut = overlayFor(
    {
      improvements: [],
      terrain: { _: 'Desert', features: [] },
      goodyHut: { _: 'GoodyHut' },
    } as unknown as Tile,
    []
  )!,
  mesh = overlayMesh(16, 0, [{ overlay: hut, place }]);

expect(
  'a hut on bare desert has a glow, and nothing that sways or rises',
  [
    mesh.glow.positions.length > 0,
    mesh.sway.every((value) => value === 0),
    mesh.fire.positions.length,
    mesh.smoke.positions.length,
  ],
  [true, true, 0, 0]
);

const stage = createStage(canvas, {
    period: { u: 80, v: 50 },
    ground: {
      columns: 80,
      rows: 50,
      spacingU: 1,
      spacingV: 1,
      wrapsV: false,
    },
  }),
  lookingAt = (u: number, v: number): boolean => {
    const orbit: Orbit = {
      focus: [u, v],
      yaw: 0,
      pitch: Math.PI / 3,
      distance: 8,
    };

    stage.view(orbit, 0);
    stage.render();

    return stage.plantsInSight!();
  };

stage.resize(640, 480, 1);
stage.setOverlay(1, 0, mesh);

expect(
  'a chunk with only a hut keeps frames going while it’s in sight, and not once it’s out of it',
  [lookingAt(17.5, 3.5), lookingAt(57.5, 30.5)],
  [true, false]
);

// No wind, as at Low: only the glow's own bounds are looked at.
stage.quality!({ shadowMap: 0, plants: 0.25, wind: false });

expect(
  'so it does with no wind, by the glow’s own bounds',
  [lookingAt(17.5, 3.5), lookingAt(57.5, 30.5)],
  [true, false]
);

if (failures.length > 0) {
  process.stderr.write(
    `FAIL stageGlow: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS stageGlow (${checks} checks)\n`);
