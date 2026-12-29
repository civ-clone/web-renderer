import {
  LabelBox,
  LANDMARK_AREA_SIZES,
  LANDMARK_COURSE_SIZES,
  LANDMARK_EDGE,
  PlacedName,
  isCourseKind,
  isWaterKind,
  nearTo,
  tileSpanOf,
  landmarkColours,
  landmarkFont,
  lettersOf,
  nameLetters,
  nameAlong,
  unwrapTiles,
} from '@civ-clone/ui-client/lib/landmarkLabels';
import { Rect, rectsIntersect, repeatOffsets } from '../../lib/viewport';
import { Map } from '../Map';
import { Tile } from '@civ-clone/ui-protocol/types';
import { shownLandmarks } from '@civ-clone/ui-client/lib/landmarks';

// A landmark's name written along it on the map (#2124), as a map's are: a river's along its course, a plain's or a
//  mountain range's spread across it. Over the land and what marks it, and under the units, the cities and their
//  names, which are what the player acts on. Only ever along the tiles the player has seen of it, which is all the
//  page is sent, so a name grows as its landmark is explored, and isn't written at all until what is seen can hold
//  it.
//
// A game whose map has no landmarks, or whose player has their names hidden, gains nothing from it: the layer is
//  then not shown, so it is neither drawn on, moved as the map scrolls, nor put on the screen with the others.
//
// Unlike the map's other layers this one draws nothing tile by tile: a name lies across many tiles. Each name is laid
//  out once, in the world's own pixels, when the landmarks, the zoom, the art or the cities change, and from then on
//  drawing is only putting those letters on the canvas wherever the window on the world has them.

/** A name as this layer holds it: laid out in world pixels, and in which hand it is written. */
type WrittenName = { placed: PlacedName; water: boolean };

// The letters a name's size is measured from, in px: widths scale with the size.
// How large letters are measured at, for their widths at any size.
const MEASURED_AT = 100,
  // How tall a name's letters are, as a part of the sizes the shared layout offers (`LANDMARK_AREA_SIZES`,
  //  `LANDMARK_COURSE_SIZES`, each a part of a tile): small beside a tile, as an atlas's are.
  SIZE = 0.62,
  // How far a name is spread along its landmark at the most, as so many times its letters' own widths: the gaps
  //  between small letters opened wide, so the name still reaches along what it names.
  SPREAD = 4,
  // Letters smaller than this, in px, can't be read: the name waits for a closer zoom.
  SMALLEST = 9,
  // How far from the middle of a tile seen of its landmark a letter may be, in tiles: on the tile, or just off its
  //  corner.
  ON_TILE = 0.75;

export class LandmarkNames extends Map {
  // What the names were last laid out for: the landmarks as they were, the size of a tile, and where the cities are.
  #laidOutFor: string | null = null;
  #names: WrittenName[] = [];
  // Each landmark's name as it was last laid out, by its id, or nothing written where the tiles seen couldn't hold
  //  it, with what it was laid out for; and what all of them were laid out for (`#layOut`).
  #laid = new globalThis.Map<
    string,
    { laidFor: string; written: WrittenName | null }
  >();
  #frame = '';
  // Where the cities are, as `x,y`, which a name keeps clear of: read from the whole world the first time they are
  //  wanted, and from then on from the tiles the map is told have changed, as the borders' owners are. And which
  //  way round they are counted, which goes up as one comes or goes.
  #cities: Set<string> | null = null;
  #citiesChanged = 0;
  // Whose landmarks were last laid out.
  #whose = '';
  // Whether the player wants the names shown (Options, or `n`).
  #wanted = true;

  constructor(...args: ConstructorParameters<typeof Map>) {
    super(...args);

    // Until there is a name to write: shown with the first.
    this.setVisible(false);
  }

  /** The names as they are laid out now, in world pixels: for a test, and for nothing else. */
  names(): PlacedName[] {
    this.#layOut();

    return this.#names.map(({ placed }) => placed);
  }

  /** Whether the player wants the names shown: hidden, nothing is laid out or drawn until they are wanted again. */
  setWanted(wanted: boolean): void {
    if (wanted === this.#wanted) {
      return;
    }

    this.#wanted = wanted;
    this.refresh();
  }

  /** The landmarks have changed: laid out again, and drawn. */
  refresh(): void {
    this.#laidOutFor = null;

    this.render();
  }

  // Shown only while there is a name to write and the player wants them: otherwise it is no part of the map.
  #shows(): boolean {
    return this.#wanted && (shownLandmarks()?.size ?? 0) > 0;
  }

  override render(): void {
    if (!this.#shows()) {
      this.setVisible(false);

      return;
    }

    this.setVisible(true);
    this.clear();
    this.#layOut();
    this.#draw(null);
  }

  // A tile changing changes no name, unless a city has come or gone on it, which the names keep clear of.
  override update(tilesToUpdate: Tile[]): void {
    const cities = this.#cities;

    if (cities === null) {
      return;
    }

    let changed = false;

    tilesToUpdate.forEach(({ x, y }) => {
      const key = `${x},${y}`,
        has = Boolean(this.world().get(x, y).city);

      if (has !== cities.has(key)) {
        changed = true;

        if (has) {
          cities.add(key);
        } else {
          cities.delete(key);
        }
      }
    });

    if (changed) {
      this.#citiesChanged++;

      if (this.isVisible()) {
        this.refresh();
      }
    }
  }

  override renderTile(): void {}

  // With nothing drawn, there's nothing to move.
  protected override scrollTo(originX: number, originY: number): void {
    if (!this.isVisible()) {
      this.setOrigin(originX, originY);

      return;
    }

    super.scrollTo(originX, originY);
  }

  protected override renderRegion(rect: Rect): void {
    if (!this.isVisible()) {
      return;
    }

    const context = this.context();

    context.save();
    context.beginPath();
    context.rect(rect.x, rect.y, rect.width, rect.height);
    context.clip();

    try {
      context.clearRect(rect.x, rect.y, rect.width, rect.height);
      this.markDirty(rect.x, rect.y, rect.width, rect.height);
      this.#draw(rect);
    } finally {
      context.restore();
    }
  }

  // Where the cities are: read from the whole world once, then kept as the map says tiles have changed (`update`).
  #cityKeys(): Set<string> {
    this.#cities ??= new Set(
      this.world()
        .tiles()
        .filter((tile) => Boolean(tile.city))
        .map(({ x, y }) => `${x},${y}`)
    );

    return this.#cities;
  }

  // How wide each of `letters` is, for letters one px tall, in the hand they'll be written in.
  #widths(letters: string[], water: boolean): number[] {
    const context = this.context();

    context.font = landmarkFont(MEASURED_AT, water);

    return letters.map((letter) => {
      const width = context.measureText(letter)?.width;

      // A canvas that can't measure (a test's) takes every letter for the same width.
      return (Number.isFinite(width) ? width : MEASURED_AT * 0.7) / MEASURED_AT;
    });
  }

  #layOut(): void {
    const model = shownLandmarks(),
      projection = this.projection(),
      footprint = projection.footprint(),
      world = this.world();

    if (model === null || model.size === 0 || !this.#wanted) {
      this.#laidOutFor = null;
      this.#names = [];
      this.#laid.clear();

      return;
    }

    // Another player's: the cities are those they know of.
    if (model.whose !== this.#whose) {
      this.#whose = model.whose;
      this.#cities = null;
    }

    const cityKeys = this.#cityKeys(),
      // What every name was laid out for: whose landmarks they are, the size of a tile, the grid, and where the
      //  cities are. While that is as it was, only a landmark of which other tiles are seen, or whose name has
      //  changed, is laid out again.
      frame = JSON.stringify([
        model.whose,
        footprint,
        world.topologyId(),
        this.#citiesChanged,
        // Which way it goes round, which locking the map's top and bottom changes.
        projection.wrapPeriod(),
      ]),
      key = `${model.version}|${frame}`;

    if (key === this.#laidOutFor) {
      return;
    }

    if (frame !== this.#frame) {
      this.#frame = frame;
      this.#laid.clear();
    }

    this.#laidOutFor = key;
    this.#names = [];

    const cities = [...cityKeys].map((place) => {
      const [x, y] = place.split(',').map(Number) as [number, number];

      return { x, y };
    });

    const period = projection.wrapPeriod(),
      middleOf = ({ x, y }: { x: number; y: number }) => {
        const [px, py] = projection.tileToPixel(x, y);

        return { x: px + footprint.width / 2, y: py + footprint.height / 2 };
      },
      // A grid drawn flatter than it is (the isometric one, half as tall as it is wide) has its tiles as near each
      //  other down the screen as across it: which are beside each other is told with the screen stretched back.
      stretch = footprint.width / footprint.height,
      flat = ({ x, y }: { x: number; y: number }) => ({ x, y: y * stretch }),
      // How far apart two tiles side by side are, on this grid, so stretched; and two tiles are beside each other
      //  within half as far again, which takes in a square's corner neighbours and leaves out the tile after next,
      //  so a name is never written across a gap not seen.
      span = tileSpanOf((x, y) => flat(middleOf({ x, y }))),
      reach = span * 1.5,
      unit = Math.min(footprint.width, footprint.height),
      sizesOf = (parts: readonly number[]): number[] =>
        parts
          .map((part) => part * SIZE * unit)
          .filter((size) => size >= SMALLEST),
      wraps = {
        width: world.width(),
        height: world.height(),
        wrapsX: period.x !== null,
        wrapsY: period.y !== null,
      },
      // A city's name: about its tile, a few tiles wide, and hanging below it. Where the world goes round, a world
      //  further on too, as a landmark across the seam is laid out past the edge.
      avoid = cities.flatMap(({ x, y }): LabelBox[] => {
        const { x: centreX, y: centreY } = middleOf({ x, y }),
          box = {
            x: centreX - footprint.width * 2,
            y: centreY - footprint.height / 2,
            width: footprint.width * 4,
            height: footprint.height * 1.6,
          };

        return [0, period.x ?? 0].flatMap((across, column) =>
          [0, period.y ?? 0].flatMap((down, row) =>
            (column === 1 && period.x === null) ||
            (row === 1 && period.y === null)
              ? []
              : [{ ...box, x: box.x + across, y: box.y + down }]
          )
        );
      });

    const landmarks = model.all(),
      shown = new Set(landmarks.map(({ id }) => id));

    [...this.#laid.keys()].forEach((id) => {
      if (!shown.has(id)) {
        this.#laid.delete(id);
      }
    });

    landmarks.forEach(({ id, kind, name, tiles, seen }) => {
      const water = isWaterKind(kind),
        course = isCourseKind(kind),
        letters = nameLetters(name),
        // Its sort, its name and which of its tiles are seen.
        laidFor = `${kind}\n${name}\n${seen}`,
        had = this.#laid.get(id);

      if (had !== undefined && had.laidFor === laidFor) {
        if (had.written !== null) {
          this.#names.push(had.written);
        }

        return;
      }

      this.#laid.set(id, { laidFor, written: null });

      if (letters.length === 0 || tiles.length === 0) {
        return;
      }

      const middles = unwrapTiles(tiles, wraps).map(middleOf),
        onTile = nearTo(middles.map(flat), span * ON_TILE),
        placed = nameAlong(
          middles,
          { reach, course, stretch },
          {
            letters,
            widths: this.#widths(letters, water),
            sizes: sizesOf(
              course ? LANDMARK_COURSE_SIZES : LANDMARK_AREA_SIZES
            ),
            spread: SPREAD,
            // Clear of the cities' names, and of the other names as they are written now, where it can be.
            avoid: [
              ...avoid,
              ...[...this.#laid].flatMap(([other, { written }]) =>
                other === id || written === null
                  ? []
                  : lettersOf(written.placed)
              ),
            ],
            // An area's name may go a row above or below its middle to keep clear of them.
            ...(course ? {} : { aside: footprint.height * 1.25 }),
            // Every letter on a tile seen of it, or all but: within three quarters of a tile of one's middle.
            on: (x, y) => onTile(x, y * stretch),
          }
        );

      if (placed !== null) {
        const written = { placed, water };

        this.#laid.set(id, { laidFor, written });
        this.#names.push(written);
      }
    });
  }

  // Every name that reaches `within` (or the whole canvas), wherever the window on the world has it: once, or once
  //  for each copy of a world that goes round.
  #draw(within: Rect | null): void {
    if (this.#names.length === 0) {
      return;
    }

    const context = this.context(),
      canvas = this.canvas(),
      projection = this.projection(),
      period = projection.wrapPeriod(),
      worldSize = projection.worldSize(),
      along = (
        position: number,
        span: number | null,
        whole: number,
        extent: number,
        size: number
      ): number[] =>
        repeatOffsets(position, span ?? whole, extent, size).filter(
          (offset) => span !== null || offset === position
        );

    this.#names.forEach(({ placed, water }) => {
      const { box, letters, size } = placed,
        { fill, edge } = landmarkColours(water);

      along(
        box.x - this.originX(),
        period.x,
        worldSize.width,
        canvas.width,
        box.width
      ).forEach((left) =>
        along(
          box.y - this.originY(),
          period.y,
          worldSize.height,
          canvas.height,
          box.height
        ).forEach((top) => {
          if (
            within !== null &&
            !rectsIntersect(within, {
              x: left,
              y: top,
              width: box.width,
              height: box.height,
            })
          ) {
            return;
          }

          context.save();
          context.font = landmarkFont(size, water);
          context.textAlign = 'center';
          context.textBaseline = 'middle';
          context.lineJoin = 'round';
          context.lineWidth = Math.max(2, size * LANDMARK_EDGE);
          context.strokeStyle = edge;
          context.fillStyle = fill;

          letters.forEach(({ letter, x, y, angle }) => {
            if (letter === ' ') {
              return;
            }

            context.save();
            context.translate(left + (x - box.x), top + (y - box.y));
            context.rotate(angle);
            context.strokeText(letter, 0, 0);
            context.fillText(letter, 0, 0);
            context.restore();
          });

          context.restore();

          if (within === null) {
            this.markDirty(left, top, box.width, box.height);
          }
        })
      );
    });
  }
}

export default LandmarkNames;
