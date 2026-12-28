import {
  LabelBox,
  PlacedName,
  isCourseKind,
  isWaterKind,
  nameLetters,
  placeName,
  spineOf,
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
// Unlike the map's other layers this one draws nothing tile by tile: a name lies across many tiles. Each name is laid
//  out once, in the world's own pixels, when the landmarks, the zoom, the art or the cities change, and from then on
//  drawing is only putting those letters on the canvas wherever the window on the world has them.

/** A name as this layer holds it: laid out in world pixels, and in which hand it is written. */
type WrittenName = { placed: PlacedName; water: boolean };

// The letters a name's size is measured from, in px: widths scale with the size.
const MEASURED_AT = 100,
  // How tall a name's letters may be, as parts of a tile: an area's as large as fits, a course's never large.
  AREA_SIZES = [0.95, 0.8, 0.66, 0.54, 0.44],
  COURSE_SIZES = [0.6, 0.5, 0.42],
  // How tall a name's letters are, as a part of those sizes: small beside a tile, as an atlas's are.
  SIZE = 0.62,
  // How far a name is spread along its landmark at the most, as so many times its letters' own widths: the gaps
  //  between small letters opened wide, so the name still reaches along what it names.
  SPREAD = 4,
  // Letters smaller than this, in px, can't be read: the name waits for a closer zoom.
  SMALLEST = 9;

/** The font a name is written in: a map's serif, a water's name in italics. */
export const landmarkFont = (size: number, water: boolean): string =>
  `${water ? 'italic ' : ''}600 ${size}px Georgia, 'Times New Roman', serif`;

/** The colours a name is written in: pale over a dark edge, so it reads on any land, a water's name a paler blue. */
export const landmarkColours = (
  water: boolean
): { fill: string; edge: string } => ({
  fill: water ? 'rgba(214, 236, 255, 0.92)' : 'rgba(255, 250, 235, 0.92)',
  edge: water ? 'rgba(8, 32, 64, 0.7)' : 'rgba(24, 16, 8, 0.7)',
});

export class LandmarkNames extends Map {
  // What the names were last laid out for: the landmarks as they were, the size of a tile, and where the cities are.
  #laidOutFor: string | null = null;
  #names: WrittenName[] = [];
  // Where the cities were when the names were laid out, as `x,y`: a name keeps clear of a city's.
  #cities = new Set<string>();

  /** The names as they are laid out now, in world pixels: for a test, and for nothing else. */
  names(): PlacedName[] {
    this.#layOut();

    return this.#names.map(({ placed }) => placed);
  }

  /** The landmarks have changed: laid out again, and drawn. */
  refresh(): void {
    this.#laidOutFor = null;

    this.render();
  }

  override render(): void {
    this.clear();
    this.#layOut();
    this.#draw(null);
  }

  // A tile changing changes no name, unless a city has come or gone on it, which the names keep clear of.
  override update(tilesToUpdate: Tile[]): void {
    if (
      shownLandmarks() !== null &&
      tilesToUpdate.some(
        ({ x, y }) =>
          Boolean(this.world().get(x, y).city) !== this.#cities.has(`${x},${y}`)
      )
    ) {
      this.refresh();
    }
  }

  override renderTile(): void {}

  protected override renderRegion(rect: Rect): void {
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
      world = this.world(),
      cities =
        model === null || model.size === 0
          ? []
          : world.tiles().filter((tile) => Boolean(tile.city)),
      key =
        model === null
          ? ''
          : JSON.stringify([
              model.version,
              footprint,
              world.topologyId(),
              cities.map(({ x, y }) => `${x},${y}`),
            ]);

    if (key === this.#laidOutFor) {
      return;
    }

    this.#laidOutFor = key;
    this.#names = [];
    this.#cities = new Set(cities.map(({ x, y }) => `${x},${y}`));

    if (model === null || model.size === 0) {
      return;
    }

    const step = projection.tileStep(),
      period = projection.wrapPeriod(),
      // Two tiles are beside each other within this: a tile and a half of the longer step, which takes in a
      //  square's corner neighbours and leaves out the tile after next.
      reach = Math.max(step.x, step.y) * 1.5,
      unit = Math.min(footprint.width, footprint.height),
      sizesOf = (parts: number[]): number[] =>
        parts
          .map((part) => part * SIZE * unit)
          .filter((size) => size >= SMALLEST),
      wraps = {
        width: world.width(),
        height: world.height(),
        wrapsX: period.x !== null,
        wrapsY: period.y !== null,
      },
      middleOf = ({ x, y }: { x: number; y: number }) => {
        const [px, py] = projection.tileToPixel(x, y);

        return { x: px + footprint.width / 2, y: py + footprint.height / 2 };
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

    model.all().forEach(({ kind, name, tiles }) => {
      const water = isWaterKind(kind),
        course = isCourseKind(kind),
        letters = nameLetters(name);

      if (letters.length === 0 || tiles.length === 0) {
        return;
      }

      const spine = spineOf(unwrapTiles(tiles, wraps).map(middleOf), {
          reach,
          course,
        }),
        placed = placeName({
          spine,
          letters,
          widths: this.#widths(letters, water),
          sizes: sizesOf(course ? COURSE_SIZES : AREA_SIZES),
          spread: SPREAD,
          avoid,
          // An area's name may go a row above or below its middle to keep clear of a city's.
          ...(course ? {} : { aside: footprint.height * 1.25 }),
        });

      if (placed !== null) {
        this.#names.push({ placed, water });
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
          context.lineWidth = Math.max(2, size / 5);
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
