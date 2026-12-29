import {
  Coordinate,
  Tile,
  Unit,
  World as WorldData,
} from '@civ-clone/ui-protocol/types';
import type { MapEvent } from '@civ-clone/ui-protocol/mapEvents';
import { CityOpener } from '@civ-clone/ui-client/lib/cityOpeners';
import { off, on } from '@dom111/element';
import ActiveUnit, {
  RingColours,
} from '@civ-clone/ui-map/components/Map/ActiveUnit';
import TileQueue from '@civ-clone/ui-map/lib/TileQueue';
import Borders from '@civ-clone/ui-map/components/Map/Borders';
import Cities from '@civ-clone/ui-map/components/Map/Cities';
import cityLabels, {
  CityLabels,
} from '@civ-clone/ui-map/components/Map/cityLabels';
import Fog from '@civ-clone/ui-map/components/Map/Fog';
import GamePortal from './GamePortal';
import IntervalHandler from '@civ-clone/ui-client/lib/IntervalHandler';
import Landscape from '@civ-clone/ui-map/components/Map/Landscape';
import MapRenderer from '@civ-clone/ui-map/MapRenderer';
import MoveAttempt, { DrawnAttempt } from '@civ-clone/ui-map/lib/MoveAttempt';
import prefersReducedMotion from '@civ-clone/ui-map/lib/reducedMotion';
import {
  MapLayerPlace,
  withPluginLayers,
} from '@civ-clone/ui-map/lib/mapLayers';
import { Map as MapLayer } from '@civ-clone/ui-map/components/Map';
import Transport from '@civ-clone/ui-client/Transport';
import TileMarks from '@civ-clone/ui-map/components/Map/TileMarks';
import { onTileIconsChanged } from '@civ-clone/ui-client/lib/tileIcons';
import {
  landmarkNamesShown,
  onLandmarkNamesChanged,
} from '@civ-clone/ui-client/lib/landmarkNames';
import LandmarkNames from '@civ-clone/ui-map/components/Map/LandmarkNames';
import { onLandmarksChanged } from '@civ-clone/ui-client/lib/landmarks';
import { tileMarksFor } from '@civ-clone/ui-client/lib/tileMarks';
import UnitMarker from '@civ-clone/ui-map/components/Map/UnitMarker';
import {
  UnitMarkerMode,
  unitMarkerMode,
} from '@civ-clone/ui-map/lib/unitMarkerMode';
import Units from '@civ-clone/ui-map/components/Map/Units';
import World from '@civ-clone/ui-client/lib/World';
import Yields from '@civ-clone/ui-map/components/Map/Yields';
import {
  defaultZoom,
  mapTileset,
  nativeTileSize,
  setMapGrid,
  zoomFor,
  zoomOption,
} from '@civ-clone/ui-assets/lib/tilesets';
import { GridMinimap, overviewFor } from '@civ-clone/ui-map/lib/overviewFor';

// The 2D map (`MapRenderer`, docs/3d-renderer.md §2.1): the world the layers look tiles up in, the portal and its
//  layers, the minimap, the active unit's blink, and the tiles waiting to be redrawn. The layers are its own: the game
//  asks for what it wants done to the map, and this does it to them.
//
// Reaches beyond its own canvases in one place: the `window` `resize` handler, and an observer of the map's parent
//  (`#map`), size the map's canvas to that parent, as the game sizes it once at the start. The observer is for the
//  parent changing size on its own: the top bar above it is filled in after the game sizes the canvas, and grows or
//  shrinks as its contents wrap (#697). Without it the canvas is drawn taller than its box, squashed to fit, and a
//  click lands on the wrong tile.
//
// The `resize` handler, the portal's `focus-changed` and `activate-unit` and the blink tick are live from the
//  constructor on. If `GameSession#start` throws after building this, before it has made the active unit's controller,
//  they stay live against a game that never started, reading a controller that was never set: the game is dead either
//  way, and nothing disposes them.

export type MapView2DDeps = {
  // The portal's `activate-unit`: a unit picked on the map, or a notice's, with an order to give it.
  activateUnit: (unit: Unit, order?: string) => void;
  // Read on every minimap update, so always the unit active now.
  activeUnit: () => Unit | null;
  // How a city opens from the map (`cityOpeners` in `ui-client`): the player's, or a watcher's.
  cityOpener: CityOpener;
  // What floats over the map (the sidebar's sections, #697): the active unit is kept out from under them.
  coveredBy?: HTMLElement[];
  mapPortal: HTMLCanvasElement;
  minimapCanvas: HTMLCanvasElement;
  options: { get(key: string, defaultValue?: any): any };
  // Whose map it is, or how to ask, where a watcher's change of view may make it another's (#1239).
  playerId: string | (() => string);
  transport: Transport;
  world: WorldData;
};

// The ring's colours as the theme gives them (`--ui-unit-ring`, `--ui-unit-ring-halo`), for the ring drawn on the map
//  (#97): white over a dark halo where the page can't say.
export const ringColours = (): RingColours => {
  const style =
      typeof getComputedStyle === 'function'
        ? getComputedStyle(document.documentElement)
        : null,
    property = (name: string, fallback: string): string =>
      style?.getPropertyValue(name).trim() || fallback;

  return {
    colour: property('--ui-unit-ring', '#fff'),
    halo: property('--ui-unit-ring-halo', 'rgba(0, 0, 0, 0.5)'),
  };
};

export class MapView2D implements MapRenderer {
  readonly activeUnitLayer: ActiveUnit;
  readonly citiesLayer: Cities;
  readonly cityNamesLayer: MapLayer;
  // The grid's own (#867): the tileset's grid registered them with its projection.
  readonly minimap: GridMinimap;
  readonly overviewLayer: MapLayer;
  readonly portal: GamePortal;
  readonly unitsLayer: Units;
  readonly world: World;
  readonly yieldsLayer: Yields;

  // What names the cities, and what it asks of the map (#861).
  #cityLabels: CityLabels;
  #coveredBy: HTMLElement[];
  #intervalHandler: IntervalHandler;
  #mapPortal: HTMLCanvasElement;
  // The ring round the active unit, and how the unit is marked now: read again each blink, so a choice in Options or
  //  the theme changing takes at the next (#753).
  #marker: UnitMarker;
  #markerMode: () => UnitMarkerMode;
  #mode: UnitMarkerMode;
  // Where the minimap's marker was last drawn for the ring: the unit's square, not the ring's place on screen.
  #minimapMarked: string | null = null;
  // Where on the world the map's window was when the minimap last drew its box: a drag within one tile moves the window
  //  but changes no focus, so the render after it redraws the minimap.
  #minimapViewport: string | null = null;
  // How many renders there have been, and which one last redrew the minimap itself, so a caller that renders and then
  //  redraws the minimap doesn't draw it twice.
  #renders = 0;
  #minimapRedrawnAt = -1;
  #activeUnit: () => Unit | null;
  // A unit trying a step the rules may refuse (#968), and the frame that draws it next.
  #attempt: MoveAttempt | null = null;
  #attemptFrame: number | null = null;
  #measureHandler = (): void => this.measureCovered();
  #resizeHandler = (): void => this.#resize();
  #scrollers: HTMLElement[] = [];
  #resizeObserver: ResizeObserver | null = null;
  // The theme, light or dark, or the fonts loaded, changing: the city banners draw with the theme's tokens (#747).
  #themeObserver: MutationObserver | null = null;
  #schemeQuery: MediaQueryList | null = null;
  #fonts: FontFaceSet | null = null;
  #restyleHandler = (): void => this.#restyle();
  // Whether `t` shows the units, cities and city names, which the yields can hide the city names apart from.
  #unitsShown = true;
  // The set the map is drawn with, and whether its cities are drawn under its units, as the layers were stacked for it:
  //  the art can change during a game (#1118).
  #tilesetId: string;
  #citiesUnderUnits: boolean;
  #options: MapView2DDeps['options'];
  #stopTileIcons: () => void;
  #stopLandmarks: (() => void)[];

  #tileQueue = new TileQueue();

  constructor({
    activateUnit,
    activeUnit,
    cityOpener,
    coveredBy = [],
    mapPortal,
    minimapCanvas,
    options,
    playerId,
    transport,
    world: worldData,
  }: MapView2DDeps) {
    this.#cityLabels = cityLabels.current();
    this.#options = options;
    this.#coveredBy = coveredBy;
    this.#mapPortal = mapPortal;
    this.#marker = new UnitMarker(mapPortal);
    this.#activeUnit = activeUnit;
    this.#markerMode = () => unitMarkerMode(options.get('unitMarker', 'theme'));
    this.#mode = this.#markerMode();

    const world = new World(worldData),
      intervalHandler = new IntervalHandler(),
      // The pack for the world's grid (#97), which the windows' units are drawn with too.
      tileset = mapTileset(world.topologyId()),
      overview = overviewFor(tileset),
      portal = new GamePortal(
        world,
        transport,
        mapPortal,
        {
          cityOpener,
          lockVerticalEdges: options.get('lockVerticalEdges', false),
          playerId,
          // The set's own zoom (#1063): Civ1's 3× is past Civ2's largest.
          scale: tileset.defaultScale,
          zoom: zoomFor(
            tileset,
            options.get(zoomOption(tileset), defaultZoom(tileset))
          ),
          tileSize: nativeTileSize(tileset),
        },
        // With a game's plugins' layers, each above the layer it names (#166).
        ...withPluginLayers([
          ['landscape', Landscape],
          // Never composited onto the map; it rides in the layer list so
          // `portal.build()` feeds it tile updates like any other layer.
          [null, overview.layer],
          ['fog', Fog],
          // Where one player's land meets another's (#1975): drawn only in a game whose cities claim land.
          [null, Borders],
          ['yields', Yields],
          // What a game's plugins mark the tiles with (`tileMarks`): under the units and cities.
          [null, TileMarks],
          // The landmarks' names (#2124), in a game whose map has any: written over the land and what marks it,
          //  and under the units, the cities and their names.
          [null, LandmarkNames],
          // A pack whose cities are taller than their tile (Civ2's 64 × 48, #97) has its units drawn over them, so a
          //  unit in a city stands in front of it, as in Civ2; Civ1's box cities are drawn over their units.
          ...((tileset.cities.mode === 'styles'
            ? [
                ['cities', Cities],
                ['units', Units],
              ]
            : [
                ['units', Units],
                ['cities', Cities],
              ]) as [MapLayerPlace, typeof MapLayer][]),
          // The banners, which the classic theme draws as these labels, or the classic labels (#747).
          ['cityNames', this.#cityLabels.layer],
          ['activeUnit', ActiveUnit],
        ])
      ),
      overviewMap = portal.getLayer(overview.layer)!,
      activeUnitsMap = portal.getLayer(ActiveUnit) as ActiveUnit;

    setMapGrid(world.topologyId());

    this.#tilesetId = tileset.id;
    this.#citiesUnderUnits = tileset.cities.mode === 'styles';
    this.world = world;
    this.#intervalHandler = intervalHandler;
    // Every mark's badge, or only those of the marks drawn no other way, as `v` or Options changes it.
    this.#stopTileIcons = onTileIconsChanged((): void => {
      portal
        .getLayer(TileMarks)!
        .update(world.tiles().filter((tile) => tileMarksFor(tile).length > 0));
      portal.render();
    });
    // The landmarks' names: written again as one is found or more of one is seen, and shown or hidden as `n` or
    //  Options says. The layer shows itself only while there is a name to write and they're wanted, so a game with
    //  no landmarks has no more put on its screen than it had.
    const landmarkNames = portal.getLayer(LandmarkNames)!;

    landmarkNames.setWanted(landmarkNamesShown());
    this.#stopLandmarks = [
      onLandmarksChanged((): void => {
        landmarkNames.refresh();
        portal.render();
      }),
      onLandmarkNamesChanged((): void => {
        landmarkNames.setWanted(landmarkNamesShown());
        portal.render();
      }),
    ];
    this.portal = portal;
    this.overviewLayer = overviewMap;
    this.yieldsLayer = portal.getLayer(Yields) as Yields;
    this.unitsLayer = portal.getLayer(Units) as Units;
    this.citiesLayer = portal.getLayer(Cities) as Cities;
    this.cityNamesLayer = portal.getLayer(this.#cityLabels.layer) as MapLayer;
    this.activeUnitLayer = activeUnitsMap;
    this.minimap = new overview.minimap(
      minimapCanvas,
      world,
      portal,
      overviewMap,
      // The marker shares the main map's blink phase, so the active
      // unit can be found on the minimap and clicked to centre
      // without reaching for the keyboard. With the units hidden (`t`)
      // there's no blink, and the minimap, an overview whatever the map
      // shows, marks it throughout (#804).
      () => {
        const unit = activeUnit();

        return unit && (!this.#unitsShown || activeUnitsMap.isVisible())
          ? unit.tile
          : null;
      }
    );

    this.yieldsLayer.setVisible(false);

    portal.on('focus-changed', () => this.#updateMinimap());
    portal.on('rendered', () => {
      this.#renders++;
      this.#placeMarker();
    });
    portal.on('activate-unit', (unit, order) => activateUnit(unit, order));
    // A new zoom sized the canvas again (#1063): what floats over the map covers other pixels of it.
    portal.on('resized', () => this.measureCovered());

    intervalHandler.on(() => this.#tick());

    on(window, 'resize', this.#resizeHandler);

    // Not everywhere the map is built has one (the tests' DOM doesn't).
    if (typeof ResizeObserver !== 'undefined' && mapPortal.parentElement) {
      this.#resizeObserver = new ResizeObserver(this.#resizeHandler);
      this.#resizeObserver.observe(mapPortal.parentElement);

      // A section collapsing changes what it covers.
      coveredBy.forEach((element) => this.#resizeObserver!.observe(element));
    }

    // Scrolling the sidebar moves what it covers without resizing anything.
    this.#scrollers = [
      ...new Set(
        coveredBy
          .map((element) => element.parentElement)
          .filter((parent): parent is HTMLElement => parent !== null)
      ),
    ];
    this.#scrollers.forEach((scroller) =>
      on(scroller, 'scroll', this.#measureHandler)
    );

    // The canvas is sized for the zoom (#1063): the game has sized it to its box, and between whole zooms it's bigger
    //  than that, as it's shown smaller. A resize sizes it from its box from then on.
    portal.fit(mapPortal.width, mapPortal.height);

    this.measureCovered();

    // Not everywhere the map is built has these (the tests' DOM doesn't).
    if (
      this.#cityLabels.followTheme &&
      typeof MutationObserver !== 'undefined'
    ) {
      this.#themeObserver = new MutationObserver(this.#restyleHandler);
      this.#themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme', 'data-ui-theme'],
      });

      this.#schemeQuery =
        window.matchMedia?.('(prefers-color-scheme: dark)') ?? null;
      // Older Safari's list has only `addListener`: there, the banners follow the theme only when it's chosen.
      this.#schemeQuery?.addEventListener?.('change', this.#restyleHandler);

      // A canvas doesn't wait for a web font: drawn before it loaded, the banners are drawn again once it has.
      this.#fonts = document.fonts ?? null;
      this.#fonts?.addEventListener?.('loadingdone', this.#restyleHandler);
    }
  }

  /** Centres the map on `tile` and redraws it (`c`). */
  centre(tile: Tile): void {
    this.portal.setCenter(tile.x, tile.y);

    this.portal.render();
    this.#minimapAfterRender();
  }

  /**
   * Draws the map with the art for its grid as it is now (`mapTileset`), if that has changed since it was drawn: the
   *  player chose other art during a game (#1118). Its tiles may be another size, and its zoom is its own
   *  (`zoomOption`), so the portal is sized and every layer drawn again, from the same middle. Says whether it was
   *  redrawn or unchanged; or `reload` for art whose cities and units stack the other way from the layers made,
   *  which only a new page puts right: drawn with it all the same until then, at its own size, its units and cities
   *  stacked as the old art's.
   */
  redrawArt(): 'redrawn' | 'unchanged' | 'reload' {
    const tileset = mapTileset(this.world.topologyId());

    if (tileset.id === this.#tilesetId) {
      return 'unchanged';
    }

    const stackedOtherWay =
      (tileset.cities.mode === 'styles') !== this.#citiesUnderUnits;

    this.#tilesetId = tileset.id;

    this.portal.retile(
      nativeTileSize(tileset),
      zoomFor(
        tileset,
        this.#options.get(zoomOption(tileset), defaultZoom(tileset))
      )
    );

    this.measureCovered();
    this.#placeMarker();
    this.#minimapAfterRender();

    return stackedOtherWay ? 'reload' : 'redrawn';
  }

  /** Draws every layer again with the sprites as they are now: a game's plugins' art, loaded since (#1822). */
  redrawSprites(): void {
    this.portal.retile(this.portal.nativeTileSize(), this.portal.zoom());
    this.#minimapAfterRender();
  }

  dispose(): void {
    this.#stopTileIcons();
    this.#stopLandmarks.forEach((stop) => stop());
    this.#endAttempt();
    off(window, 'resize', this.#resizeHandler);
    this.#resizeObserver?.disconnect();
    this.#themeObserver?.disconnect();
    this.#schemeQuery?.removeEventListener?.('change', this.#restyleHandler);
    this.#fonts?.removeEventListener?.('loadingdone', this.#restyleHandler);
    this.#scrollers.forEach((scroller) =>
      off(scroller, 'scroll', this.#measureHandler)
    );
    this.#intervalHandler.dispose();
    this.#marker.dispose();
    this.portal.dispose();
  }

  /** The ring, where it's drawn round the unit now (#753). */
  marker(): UnitMarker {
    return this.#marker;
  }

  // The ring placed again: where the unit it marks is another, the minimap follows, which the blink's tick would
  //  otherwise have redrawn. Panning moves the ring but not the unit, and the portal's `focus-changed` redraws the
  //  minimap for that.
  #placeMarker(): void {
    // Not while the units are hidden (`t`), the unit awaiting orders with them (#804).
    const shown =
      this.#unitsShown &&
      this.#mode !== 'blink' &&
      this.activeUnitLayer.hasActiveUnit();

    // On a grid whose tiles have a shape of their own (the isometric grid's diamonds, #97), the ring is drawn on the
    //  map under the unit, which is taller than its tile, rather than over the map, where it would cut through it.
    const underUnit = this.activeUnitLayer.outline() !== null;

    this.#marker.place(this.activeUnitLayer.squares(), shown && !underUnit);

    if (
      underUnit &&
      this.activeUnitLayer.setRing(shown ? ringColours() : null)
    ) {
      this.portal.render();
    }

    // The unit's square alone: whether it's blinked out is the tick's, which redraws the minimap for it.
    const tile = shown ? this.#activeUnit()?.tile ?? null : null,
      marked = tile === null ? null : `${tile.x},${tile.y}`;

    // The window moved without the focus changing (a drag within a tile), or the unit marked is another.
    if (
      marked !== this.#minimapMarked ||
      this.#viewport() !== this.#minimapViewport
    ) {
      this.#minimapMarked = marked;
      this.#updateMinimap();
      this.#minimapRedrawnAt = this.#renders;
    }
  }

  /** Draws the minimap again after a render, unless the render already did. */
  #minimapAfterRender(): void {
    if (this.#minimapRedrawnAt !== this.#renders) {
      this.#updateMinimap();
    }
  }

  // Where the map's window is on the world, and its size: a tile's place on the canvas is its world px less the window's.
  #viewport(): string {
    const { x, y } = this.portal.boxOf({ x: 0, y: 0 }),
      { width, height } = this.portal.canvas();

    return `${x},${y},${width},${height}`;
  }

  /** Draws the minimap again, noting where the map's window was for it. */
  #updateMinimap(): void {
    this.minimap.update();
    this.#minimapViewport = this.#viewport();
  }

  /**
   * The unit active now, or none, for the portal (whose click on its square opens its stack), the units layer (which
   *  leaves it out, drawn on the active unit's layer) and the active unit's layer, drawn on `pendingTile` while its move
   *  is answered. Nothing is drawn.
   */
  setActiveUnit(unit: Unit | null, pendingTile?: Coordinate | null): void {
    this.portal.setActiveUnit(unit);
    this.unitsLayer.setActiveUnit(unit, pendingTile);
    this.activeUnitLayer.setActiveUnit(unit, pendingTile);
  }

  /**
   * The squares a change of active unit touched drawn again on the units layer, the active unit drawn again, and both
   *  layers shown: units hidden with `t` come back with a unit to give orders to, and the blink's tick brings the
   *  cities and their names back with them (#804). The portal isn't drawn.
   */
  showActiveUnit(changed: Tile[]): void {
    this.unitsLayer.update(changed);
    this.unitsLayer.setVisible(true);
    this.activeUnitLayer.render();
    this.activeUnitLayer.setVisible(true);
  }

  attemptMove(unit: Unit, to: Coordinate): void {
    this.attemptAnswered(true);

    // The unit waits on its tile for a player who has asked for less motion (#856).
    if (prefersReducedMotion()) {
      return;
    }

    this.#attempt = new MoveAttempt(unit, to, performance.now());
    this.#drawAttempt();
    this.#redrawAttempted(this.#attempt);
  }

  attemptAnswered(made: boolean): void {
    if (this.#attempt === null) {
      return;
    }

    if (!made) {
      this.#attempt.refuse(performance.now());

      // Held there until now, with no frame on its way.
      if (this.#attemptFrame === null) {
        this.#drawAttempt();
      }

      return;
    }

    this.#endAttempt();
    this.portal.render();
  }

  // Draws the unit trying a step as far as it is now, and again each frame until it's over, but for while it's held
  //  there: the answer waits for any talks the step opens.
  #drawAttempt(): void {
    const attempt = this.#attempt,
      now = performance.now();

    this.#attemptFrame = null;

    if (attempt === null) {
      return;
    }

    if (attempt.over(now)) {
      this.#endAttempt();
    } else {
      this.#layAttempt(attempt.drawn(now));

      if (!attempt.held(now)) {
        this.#attemptFrame = requestAnimationFrame(() => this.#drawAttempt());
      }
    }

    this.portal.render();
  }

  // Lays the unit trying a step on the active unit's layer, and off it again with none.
  #layAttempt(drawn: DrawnAttempt | null): void {
    this.unitsLayer.setAttempt(drawn);
    this.activeUnitLayer.setAttempt(drawn);
    this.activeUnitLayer.render();
  }

  // The tile it's trying to leave drawn again on the units' layer, without the unit or with it.
  #redrawAttempted({ from: { x, y } }: MoveAttempt): void {
    this.unitsLayer.update([this.world.get(x, y)]);
  }

  #endAttempt(): void {
    const attempt = this.#attempt;

    if (this.#attemptFrame !== null) {
      cancelAnimationFrame(this.#attemptFrame);
      this.#attemptFrame = null;
    }

    if (attempt === null) {
      return;
    }

    this.#attempt = null;
    this.#layAttempt(null);
    this.#redrawAttempted(attempt);
  }

  /** While the other players move, the map's tooltips don't open (`GamePortal#setWaiting`). */
  setWaiting(waiting: boolean): void {
    this.portal.setWaiting(waiting);
  }

  pickTile(
    accept: (tile: Tile) => boolean,
    onPick: (tile: Tile) => void,
    prompt: string
  ): void {
    this.portal.pickTile(accept, onPick, prompt);
  }

  picking(): boolean {
    return this.portal.picking();
  }

  endPicking(): void {
    this.portal.endPicking();
  }

  /** The 2D map always looks north. */
  faceNorth(): void {}

  /** The 2D map draws no grid lines. */
  toggleGrid(): void {}

  /** The 2D map doesn't turn: the keys that move a unit are its own. */
  heading(): null {
    return null;
  }

  /** The 2D map doesn't turn. */
  turnBy(steps: number): void {
    void steps;
  }

  zoomBy(steps: number): void {
    this.portal.zoomBy(steps);
  }

  /**
   * The stress runner's view modes (`?debug=1`): the yields, and the units, cities and city names, each flipped on its
   *  own. Not `toggleYields` and `toggleUnits`: these leave what `t` shows alone, and draw the minimap however it was.
   */
  debugViewModes(): (() => void)[] {
    return [
      () => {
        this.yieldsLayer.setVisible(!this.yieldsLayer.isVisible());
        this.portal.render();
        this.minimap.update();
      },
      () => {
        this.unitsLayer.setVisible(!this.unitsLayer.isVisible());
        this.citiesLayer.setVisible(!this.citiesLayer.isVisible());
        this.cityNamesLayer.setVisible(!this.cityNamesLayer.isVisible());
        this.portal.render();
        this.minimap.update();
      },
    ];
  }

  /**
   * A move or a battle the player sees, as it happens, before the tile patches that show where things are after it
   *  (`mapEvent`, docs/3d-renderer.md §8). This map draws units where those patches put them, so it has nothing to do
   *  here: a map that shows moves and battles happening takes them here.
   */
  mapEvent(event: MapEvent): void {
    void event;
  }

  /** Builds the tiles released so far, then composites the map and updates the minimap. */
  flush(): void {
    // ensure UI looks responsive
    this.portal.build(this.takeTiles());
    this.portal.render();

    this.#minimapAfterRender();
  }

  /** A tile a patch has changed: drawn once `releaseTiles` says the world has it. */
  queueTile(tile: Tile): void {
    this.#tileQueue.queue(tile);
  }

  /** The world has been refreshed, so the queued tiles can be drawn. */
  releaseTiles(): void {
    this.#tileQueue.release();
  }

  /** The tiles released and not yet built, taken: whoever takes them builds them. */
  takeTiles(): Tile[] {
    return this.#tileQueue.take();
  }

  /** How many released tiles wait to be built. */
  tilesPending(): number {
    return this.#tileQueue.pending();
  }

  /** Shows or hides the units, cities and city names (`t`). */
  toggleUnits(): void {
    this.#showUnits(!this.#unitsShown);
  }

  // The units, cities and city names, and the unit awaiting orders and its ring with them, so the square under it can
  //  be seen (#804). Shown again, the unit blinks or is ringed as before.
  #showUnits(shown: boolean): void {
    this.#unitsShown = shown;

    this.unitsLayer.setVisible(shown);
    this.citiesLayer.setVisible(shown);
    this.activeUnitLayer.setVisible(shown);
    this.#showCityNames();
    this.#placeMarker();

    this.portal.render();
    // Its marker steady while they're hidden, and blinking again once they're not: in the blink, nothing else would
    //  redraw it.
    this.#minimapAfterRender();
  }

  /** Shows or hides the yields (`y`). */
  toggleYields(): void {
    this.yieldsLayer.setVisible(!this.yieldsLayer.isVisible());
    this.#showCityNames();

    this.portal.render();
  }

  // The city names are shown with the units, and the new interface's banners (#747) give way to the yields too, as
  //  they're wide enough to cover a row of them; with the yields gone, they're back only if the units are.
  #showCityNames(): void {
    this.cityNamesLayer.setVisible(
      this.#unitsShown &&
        !(this.#cityLabels.giveWayToYields && this.yieldsLayer.isVisible())
    );
  }

  /**
   * Where the floating parts of the interface sit on the canvas, in its px, for the portal to keep the active unit out
   *  from under. None, in a layout that puts them beside the map rather than over it. Each is cut to its container's
   *  box, as the sidebar scrolls what doesn't fit. Called again whenever they may have changed: a resize, the sidebar
   *  scrolling, and the unit's section being filled in or hidden, before its unit is checked (#697).
   */
  measureCovered(): void {
    const mapPortal = this.#mapPortal,
      canvas = mapPortal.getBoundingClientRect(),
      scaleX = canvas.width > 0 ? mapPortal.width / canvas.width : 1,
      scaleY = canvas.height > 0 ? mapPortal.height / canvas.height : 1;

    this.portal.setCovered(
      this.#coveredBy
        .map((element) => {
          const box = element.getBoundingClientRect(),
            container = element.parentElement?.getBoundingClientRect() ?? box;

          return {
            left: Math.max(box.left, container.left, canvas.left),
            top: Math.max(box.top, container.top, canvas.top),
            right: Math.min(box.right, container.right, canvas.right),
            bottom: Math.min(box.bottom, container.bottom, canvas.bottom),
          };
        })
        .filter(({ left, top, right, bottom }) => right > left && bottom > top)
        .map(({ left, top, right, bottom }) => ({
          x: (left - canvas.left) * scaleX,
          y: (top - canvas.top) * scaleY,
          width: (right - left) * scaleX,
          height: (bottom - top) * scaleY,
        }))
    );
  }

  #resize(): void {
    const mapPortal = this.#mapPortal,
      width = (mapPortal.parentElement as HTMLElement).offsetWidth,
      height = (mapPortal.parentElement as HTMLElement).offsetHeight;

    // Assigning the canvas's size clears it even when the value has not changed, and the portal composites what
    //  changed rather than everything, so a resize that resizes nothing would wipe the map and put nothing back: the
    //  portal sizes it only when it would change, for the zoom (#1063).
    if (!this.portal.fit(width, height)) {
      // A section collapsing changes what is covered, but not the map.
      this.measureCovered();

      return;
    }

    this.measureCovered();

    // The layers are the size of the portal, so resizing them is
    // part of rendering now.
    this.portal.render();
    this.#minimapAfterRender();
  }

  // The banners read the theme's tokens again, and are drawn with them and the fonts loaded now.
  #restyle(): void {
    if (!this.#cityLabels.followTheme) {
      return;
    }

    this.cityNamesLayer.render();
    this.portal.render();
  }

  #tick(): void {
    const activeUnitsMap = this.activeUnitLayer;

    // Hidden with `t`, and brought back since by the unit awaiting orders changing or moving, which shows the units
    //  (`ActiveUnitController#render`): the cities, their names and the ring come back with them.
    if (!this.#unitsShown && this.unitsLayer.isVisible()) {
      this.#showUnits(true);
    }

    // With no active unit the layer draws nothing, so toggling it is
    // invisible and there is no reason to composite every layer for
    // it. `ActiveUnitController#render` sets the layer visible again
    // whenever a unit becomes active, so leaving the flag alone here
    // is safe.
    const mode = this.#markerMode(),
      changed = mode !== this.#mode,
      hasActiveUnit = activeUnitsMap.hasActiveUnit() && this.#unitsShown,
      // A ring alone marks the unit: it's drawn throughout, and only the ring moves (#753).
      blinking =
        hasActiveUnit && (mode !== 'ring' || !activeUnitsMap.isVisible());

    this.#mode = mode;

    // Nor blinked out while a unit tries a step, which that layer draws (#968).
    if (blinking) {
      activeUnitsMap.setVisible(
        mode === 'ring' || this.#attempt !== null || !activeUnitsMap.isVisible()
      );
    }

    // Chosen now: the ring comes or goes without waiting for the map to move.
    if (changed) {
      this.#placeMarker();
    }

    const hasTilesToRender = this.#tileQueue.pending() > 0;

    if (hasTilesToRender) {
      this.portal.build(this.takeTiles());
    }

    if (blinking || hasTilesToRender) {
      this.portal.render();
      this.#minimapAfterRender();
    }
  }
}

export default MapView2D;
