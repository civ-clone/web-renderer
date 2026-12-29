// Where the cities' banners hang on the screen (docs/3d-renderer.md §7.5): each below its city's square as the camera
//  sees it, as the 2D map hangs one below its city's square, with the square's middle across, at every copy of the
//  world the stage draws markers at, short of where the haze hides the land, and faded as the haze thickens. The
//  lowest on the screen comes last, to be drawn over the rest, as the 2D map draws a lower row's banners over a higher
//  row's. A city the land hides from the camera, behind a hill or a mountain, has its banner faded, but still shown.

import { Orbit, ScenePoint, eye, sightFor, toScreen } from './camera/orbit';
import { copiesNear, markerSight } from './stage';

/** A city whose banner is drawn: its square's middle, and its outline's corners, on the land as it's drawn. */
export type BannerSite = {
  key: string;
  centre: ScenePoint;
  outline: ScenePoint[];
};

/**
 * Where a banner hangs, in the screen's px from its top left: under its square's middle, from its outline's bottom;
 *  and how clear of the haze it is, from 1 short of it to 0 where it hides the land, as three.js thickens it.
 */
export type BannerPlace = {
  key: string;
  x: number;
  y: number;
  clear: number;
  // How far the land hides its city from the camera, from 0 in plain sight to 1 behind it (`hiddenBy`).
  hidden: number;
};

/** The land, for what it hides: its height as it's drawn, how high it stands at most, and how far apart its points are. */
export type BannerGround = {
  at(u: number, v: number): number;
  tallest: number;
  step: number;
  // How far the land hid each city at each copy, by its key and the copy, kept while neither the camera nor the land
  //  moves, so a frame drawn with nothing changed reads none of it again.
  kept?: Map<string, number>;
};

/**
 * What the camera looks at, of a city, to see if the land hides it: a point this high over its square's middle, about
 *  its houses' roofs, so the slope it stands on doesn't hide it from itself.
 */
export const BANNER_SIGHT_UP = 0.08;

/** How far from its square's middle the land can first hide a city, in world units: its own houses stand nearer. */
export const BANNER_SIGHT_FROM = 0.25;

/**
 * How deep under the land the line from the camera to a city runs, in world units, for its banner to be faded all it
 *  is: it fades in as the camera moves, smoothly from none where the line grazes the land.
 */
export const BANNER_HIDDEN_DEPTH = 0.05;

/** How much of a banner's shown while the land hides its city all it can (`hidden` 1). */
export const BANNER_HIDDEN_SHOWS = 0.35;

/**
 * How far the land hides the point `to` from `from`, from 0 to 1: how deep under the land the line between them runs
 *  at its deepest, from `BANNER_SIGHT_FROM` along it towards `from`, eased over `BANNER_HIDDEN_DEPTH`. Looked along
 *  only as far as the line's under the land's tallest, as it rises to the camera, so, as the camera looks down, only a
 *  square or two: all the way, where it falls to a camera lower than the city.
 */
export const hiddenBy = (
  from: ScenePoint,
  to: ScenePoint,
  { at, tallest, step }: BannerGround
): number => {
  const du = from[0] - to[0],
    dv = from[2] - to[2],
    across = Math.hypot(du, dv);

  if (across <= BANNER_SIGHT_FROM) {
    return 0;
  }

  // How much the line rises for each unit it goes across.
  const rise = (from[1] - to[1]) / across;
  let deepest = 0;

  for (let along = BANNER_SIGHT_FROM; along < across; along += step) {
    const up = to[1] + rise * along;

    // Over the land's tallest: no further, as the line rises towards the camera; looked on past, where it falls to a
    //  camera lower than the city, as nearer the camera the land may still stand over it.
    if (up > tallest) {
      if (rise >= 0) {
        break;
      }

      continue;
    }

    deepest = Math.max(
      deepest,
      at(to[0] + (du * along) / across, to[2] + (dv * along) / across) - up
    );
  }

  const deep = Math.min(1, deepest / BANNER_HIDDEN_DEPTH);

  return deep * deep * (3 - 2 * deep);
};

/** How much of a banner's drawn: as clear of the haze as it is, faded further as the land hides its city. */
export const bannerShows = ({ clear, hidden }: BannerPlace): number =>
  clear * (1 - hidden * (1 - BANNER_HIDDEN_SHOWS));

export type BannerView = {
  orbit: Orbit;
  // How high the camera looks, over its focus.
  look: number;
  // The screen's size, in px.
  width: number;
  height: number;
  // How far along the world repeats, across and down: `null` where it doesn't.
  period: { u: number | null; v: number | null };
  // How far past the screen's edges a banner's place can be and still reach on to it.
  reach: number;
  // The land, for what it hides: none, and no banner's faded for it.
  ground?: BannerGround;
};

/** Where each of `sites`' banners hangs, at each copy of the world it's seen at, the lowest on the screen last. */
export const bannerPlaces = (
  sites: BannerSite[],
  { orbit, look, width, height, period, reach, ground }: BannerView
): BannerPlace[] => {
  // How far the land hides the city at `key` at the copy (`du`, `dv`): looked at on the world's first copy, where the
  //  land's read, from the camera moved as far the other way.
  const hiddenAt = (
      key: string,
      du: number,
      dv: number,
      centre: ScenePoint,
      ground: BannerGround
    ): number => {
      const kept = `${key} ${du} ${dv}`,
        known = ground.kept?.get(kept);

      if (known !== undefined) {
        return known;
      }

      const hidden = hiddenBy(
        [from[0] - du, from[1], from[2] - dv],
        [centre[0], centre[1] + BANNER_SIGHT_UP, centre[2]],
        ground
      );

      ground.kept?.set(kept, hidden);

      return hidden;
    },
    aspect = width / height,
    from = eye(orbit, look),
    // The way the camera looks, a unit long: the haze thickens with how far along it a point is, not how far off.
    forward = [
      (orbit.focus[0] - from[0]) / orbit.distance,
      (look - from[1]) / orbit.distance,
      (orbit.focus[1] - from[2]) / orbit.distance,
    ],
    // Where the haze begins, and past where it hides the land, and the city with it.
    { near, far } = sightFor(orbit.distance, period),
    copies = copiesNear(orbit.focus, markerSight(orbit, period), period),
    onScreen = ([x, y]: [number, number]): [number, number] => [
      ((x + 1) / 2) * width,
      ((1 - y) / 2) * height,
    ],
    places: BannerPlace[] = [];

  sites.forEach(({ key, centre, outline }) =>
    copies.forEach(([du, dv]) => {
      const moved = ([u, up, v]: ScenePoint): ScenePoint => [
          u + du,
          up,
          v + dv,
        ],
        at = moved(centre);

      const depth =
        (at[0] - from[0]) * forward[0]! +
        (at[1] - from[1]) * forward[1]! +
        (at[2] - from[2]) * forward[2]!;

      if (depth > far) {
        return;
      }

      const middle = toScreen(orbit, look, at, aspect);

      // Behind the camera.
      if (middle === null) {
        return;
      }

      const [x] = onScreen(middle);

      if (x < -reach || x > width + reach) {
        return;
      }

      const corners = outline.map((corner) =>
        toScreen(orbit, look, moved(corner), aspect)
      );

      // In part behind the camera.
      if (corners.some((corner) => corner === null)) {
        return;
      }

      const y = Math.max(
        ...corners.map((corner) => onScreen(corner as [number, number])[1])
      );

      if (y < -reach || y > height) {
        return;
      }

      // As three.js's linear fog: smoothly from none at `near` to all at `far`.
      const through = Math.min(1, Math.max(0, (depth - near) / (far - near)));

      places.push({
        key,
        x,
        y,
        clear: 1 - through * through * (3 - 2 * through),
        hidden:
          ground === undefined ? 0 : hiddenAt(key, du, dv, centre, ground),
      });
    })
  );

  return places.sort((a, b) => a.y - b.y);
};
