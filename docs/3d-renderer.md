# A 3D map (WebGL): specification

Agreed 2026-11-18: each decision in §1 says what was decided. The plan of work is
[3d-renderer-plan.md](3d-renderer-plan.md).

This is a second way to draw the map: a lit, rotatable 3D world in WebGL. It sits beside the 2D map, which stays as
it is. It draws the same game from the same data. The windows, the sidebar, the city screen and the minimap stay
HTML and 2D.

Each claim about the code is marked:

- **[verified]:** checked against `origin/main` at ca27c7bc on 2026-11-18, and again at 9fe998bb (after #1170) for
  §2.1 and D9.
- **[recall]:** from memory, not yet checked. Anything about a third-party library or art licence is [recall] until the
  plan's survey slice checks it.

---

## 1. Decisions

Each decision gives the options, a recommendation, and what was decided. The rest of this document and the plan follow
what was decided.

### D1. Which library

- **(a) three.js** (MIT, 0.187.0 on npm today [verified]). It has a WebGL2 renderer, instanced meshes, a glTF loader,
  skeletal animation (`AnimationMixer`), shadow maps, physically based materials and a post-processing stack [recall].
  It is the most widely used of the three options, so most examples and tools target it.
- **(b) Babylon.js** (Apache-2.0, 9.37.1 [verified]). It does the same as three.js and more out of the box, such as an
  inspector and a physics plugin. It is heavier, and more of an engine than a library.
- **(c) Raw WebGL2.** Nothing to depend on, but months of work before the first lit, animated model.

**Recommendation: (a).** Its scope fits what this needs: a scene graph and materials, with the game's own logic
around them. The renderer's own code stays testable without a GPU (§12), because three.js's maths and geometry run in
Node.

**Decided (2026-11-18): (a) three.js, on its impact.**

- **The question:** either library would do; the deciding factor is whichever has the lower impact, and Babylon's
  bundle size matters only if most of it would go unused.
- **The measurement** [verified, 2026-11-18]: the same minimal scene, bundled by the project's esbuild and minified.
  It has PBR materials, cascaded shadows, a custom terrain shader with a texture array, instancing, glTF with KTX2
  and skeletal animation, picking, and post-processing with ambient occlusion.
- **Results:**
  - three.js 0.187.0: 759 KB, 199 KB gzipped.
  - Babylon.js 9.37.1: 4.18 MB, 969 KB gzipped.
- **Where Babylon's size goes:** its WebGPU shaders, its glTF loader and FlowGraph, which deep imports don't shed.
- **For scale:** today's whole `frontend.js` is 1.0 MB minified, 296 KB gzipped [verified, 2026-11-18].

### D2. What "realistic" means

Realistic here means **lit like the real world**, not photographs. The aim is a modern strategy game's map, as in
Civ5 or Civ6, with the land and the water carrying most of the effect:

- **Light:** physically based materials, a sun with soft shadows, sky light and tone mapping.
- **Relief:** mountains, hills and valleys, with an exaggerated vertical scale so they read from above.
- **Depth:** woods, jungle and swamp built from many instanced plants. They are 3D cover, not textures.
- **Water:** depth tint, shorelines, waves and sky reflections.
- **Atmosphere:** aerial perspective and haze into the distance.

Models are life-like in proportion and material. They are scaled up against the land so that a unit reads at a
glance, as every strategy game does.

The target is 60 frames a second on a 2020 integrated GPU (for example, an M1 MacBook Air) at the Medium preset, with
an 80 × 50 Civ1 map. There is a Low preset for weaker machines (§9).

**Recommendation:** agree this definition. It decides the art budget (D3).

**Decided (2026-11-18):** realistic means **not cartoon-like**: realistic units, cities and land, natural rather
than bright and fun. So:

- the palette is natural and muted;
- materials are physically based;
- proportions are real.

Stylised low-poly packs, however well made, don't fit, and the licence survey (D3) leaves them out.

**Widened (2026-11-21):** realistic models are still preferred, but a cartoon-like set might work under a realistic
texture, as units are drawn small and low in detail. Such a set can be tried where nothing realistic covers a unit.

### D3. Where the models come from

The land, water, vegetation and buildings can be built by code, as the pixel art's sprites are. Units and Wonders are
the hard part.

- **(a) Built by code (procedural):** parametric buildings, plants, rocks, ships and vehicles, with simple rigged
  figures for people. Ships with the game, needs no downloads and has no licence questions. People and animals made by
  code look plain.
- **(b) Royalty-free model packs (CC0 or CC BY), as glTF.** Kenney and Quaternius publish CC0 packs of rigged,
  animated low-poly people, buildings and vehicles [recall]. Poly Haven and ambientCG publish CC0 textures and plants
  [recall]. Low-poly packs look stylised, not realistic, under realistic light. The licence of every file has to be
  checked, as it was for the hex art.
- **(c) Commissioned or self-made models,** for example from Blender scripts kept in a repository of their own, like
  `civ1-tileset-pixelart`. This is the most realistic option, but also the slowest.

**Recommendation:**

- Ship (a) first, as the built-in set, so every name always has a model.
- Run a licence survey for (b) before the units slice. Any pack that passes becomes a hosted set in the library (§10).
- (c) can replace models one at a time later, because every model is looked up by name.

**Decided (2026-11-18):**

- **Made by code:** cities and their sprawl (§7), and probably the land (§4).
- **Units and Wonders:** from CC0 or CC BY models, which supporting artists favours, because code-made figures would
  look artificial.
- **Credits:** every third-party asset in use is credited where everyone can see it: on its set's library entry, and
  in an art credits list in the game naming each model, its author, its licence and a link.
- **CivFanatics:** some of its community's modellers offer models free to use. That's another place to look. Each
  model needs a licence or permission in writing that allows hosting it on civ.one. "Free for mods" isn't enough
  alone.
- **Commissioned models** remain an option for later.

**Widened (2026-11-21):** CC BY-SA sets may be used too, as hosted sets in repositories of their own under the same
licence, never folded into a CC0, CC BY or MIT set. The first is 0 A.D.'s ancient units, adapted from Wildfire Games'
art ([civ-clone/models-0ad](https://github.com/civ-clone/models-0ad)). It's credited as CC BY-SA asks, wherever it's
used: its library entry gives its licence, linked, and its credit (`licence.attribution`), which names Wildfire Games
with a link, and says what was changed.

**As built (2026-11-23):** the rest are realistic units, in two sets by their licence: those made for civ.one with Meshy
and two from Meshy's community, with an OpenGameArt molotov and a Poly Haven sabre (CC0,
[civ-clone/models-realistic-cc0](https://github.com/civ-clone/models-realistic-cc0)),
and those mostly adapted from their authors' on Sketchfab (CC BY 4.0,
[civ-clone/models-realistic-by](https://github.com/civ-clone/models-realistic-by)). Each set's library entry gives its
licence and credit, and lists every work it's made from, each linked, with its author and its licence: that list is
the art credits list. Cimpletoon's later units (CC0,
[civ-clone/models-cimpletoon](https://github.com/civ-clone/models-cimpletoon)) shipped for a day before them.

### D4. What "isometric" means in 3D

- **The grid is the topology.** A square world has a square lattice, an isometric world has a diamond lattice (the
  staggered-iso topology's), and a hexagonal world has a hex lattice.
- **The view is the camera.** Any grid can be seen from any angle.
- **The "isometric look"** is a camera preset: pitched at about 30°, and turned 45° on the square lattice so its
  squares show as diamonds.

**Recommendation:** agree. So "tile-agnostic" means one ground layout for each topology (§3), and the camera knows
nothing of grids.

**Decided (2026-11-18):** agreed. The point is that the land isn't built with hexes in mind: any topology has a
layout, and the 3D world lies seamlessly over each. That's how §3 and §4 are written: the mesh, the relief and the
surface never follow squares' edges, and only the layout knows the grid.

### D5. Stacks

Civ1 and Civ2 allow any number of units on a square.

- **(a)** Draw the top unit, the one the 2D map draws, with a count on its flag.
- **(b)** Draw every unit in the stack, spread over the square, up to a limit, then (a).

**Recommendation:** (b), with a limit of four. Units are placed from their position on the square (§6.2). (a)
remains for crowded squares, and for a Low preset.

**Decided (2026-11-18): (a).** A stack shows its defender on top: the unit with the best defence, as the 2D map
picks it [verified: `packages/map/components/Map/Units.ts`]. A flag carries the count. Spreading the stack over the
square stays possible later, because units are placed anywhere (§6.2).

### D6. A unit as one figure or a group

Civ5 draws a unit as a group of figures (a squad) and Civ1 as one figure. A unit can be one 3D object or a collection of
them.

**Recommendation:** a set chooses for each unit type: a `formation` with a count and a spacing (§6.1). The built-in
set uses three figures for foot units and one for vehicles, ships and aircraft.

**Decided (2026-11-18):** agreed.

**As built (2026-11-23):** the count is the unit type's look's (`unitTable`'s `squad`). The built-in figures use it as
it is: three for most foot units, two for riders, one for the rest. A hosted set's model is drawn as many times as that
for a foot unit, and once for anything else, riders too (`MarkerKit.modelFigures`). Paratroopers are one: a model draws
a parachutist under his canopy, and three canopies would cut through each other. The built-in figure, which has only
his pack, is one too, so a unit looks the same whichever draws it.

### D7. Rotation

- **(a)** Free rotation.
- **(b)** Snap to the grid's directions: 90° on square, 60° on hex, 45° to show diamonds.

**Recommendation:** free rotation by default, with a "snap rotation" option. A key returns the view to north-up.

**Decided (2026-11-18): free rotation,** with no snapping option. A key still returns the view to north-up.

### D8. Cities beyond the classic area

In classic Civ-style games a city fits around its own square and the squares around it and that it works. In games with
borders, as in Civ5 and Civ6, it sprawls over its own territory as it grows.

**Recommendation:** the sprawl area (§7.2) comes from a list of squares the city may build on.

- Under classic rules, that list is the city's square, its neighbours and the squares it works.
- Under rules with territory, it's the squares the city owns, which the engine will send when such rules exist.

**Decided (2026-11-18):** agreed.

### D9. Era and Wonders for every city

The renderer knows no rules: it draws what the engine sends. To pick huts, houses or towers, it needs each city's era.
To place Wonders, it needs each city's Wonders. What it gets today:

- **Your own cities** are sent in full: size, squares, worked squares and buildings [verified: `City` in
  `packages/protocol/types.d.ts`].
- **A rival's city** is sent as a stand-in: name, square, owner, founder, size, disorder and, since #1170, `walled`.
  Under Civ2's rules it also has `style`, which holds the era [verified: `packages/worker-client/UnknownObjects/City.ts`].
- **The Wonders report** names each Wonder's city by name and civilization, with no id or square
  [verified: `WondersRow` in `packages/protocol/reports.ts`]. So it can't be matched to a city on the map reliably.
- **A player's age** (`base-science-age`) is sent for your own player, and a rival's only in the Intelligence report
  when you hold an embassy with it [verified: `packages/worker-client/Client/cheats.ts` notes rivals'
  `PlayerResearch` is never sent; `intelligence.ts` sends the age].

**Recommendation:** add an `appearance` to every city the page is sent, your own and stand-ins, built in the worker by
the rules:

```ts
appearance?: {
  // Which era's buildings it's drawn with, as a string the model set maps: 'ancient' … 'modern'.
  era: string;
  // Wonders standing in the city, by type name: Civ1 and Civ2 make these public.
  wonders: string[];
  // Buildings that show on the map, by type name (City Walls, a Harbour, a Factory's chimneys…), as far as the
  //  player can know them.
  landmarks: string[];
};
```

- Under Civ2, `era` is the style's era.
- Under Civ1, `era` comes from the owner's advances, by the same tiers the ages and research-cost sets use.

This is a rules question, so it's decided in the worker and the engine, not the renderer. A rival's `landmarks` are
what the rules make public: its walls, today (#1170). More can follow with rivals' Wonders (below).

**City walls came first,** because the 2D map had the same gap: Civ1's map drew no walls at all (#688), and Civ2's
drew them only on your own cities, and not where the Great Wall acts as walls (#1069). #1170 closed it (the plan's
prerequisite P1) with a `walled` flag on every city, the first piece of `appearance`.

**Decided (2026-11-18):**

- **A player's age** is sent as AdditionalData, for rivals as well as your own player. Each rule set decides it:

  - Civ1 by its advance tiers;
  - Civ2 by the eras its city styles already use.

  Complete Civ2 support probably needs this anyway. A city's `era` is its owner's age.

  **As built (2026-11-28):** each player's age is `era` on their `Player`, one of `ancient`, `classical`, `medieval`,
  `renaissance`, `industrial` and `modern` (the protocol's `Era`). The map draws a city's buildings in it (§7.3).

  - **The rule set decides it** through the worker rules' `era` hook. Under rules without one, no player has it.
  - **Civ1:** the latest of civ1-enhanced's research tiers the player knows an advance of (`lib/latestTier`, the tiers
    its ages and research costs use), whether the ages are on or not. Its eight ages are folded into six: Electric
    with Industrial, Space with Modern. Only that function is imported, so the plain civ1 set loads none of
    civ1-enhanced's rules.
  - **Civ2:** the citizens' row (`peopleEra`), the finest of the rows its city styles use, so never classical or
    medieval.
  - **Your own player** has it as AdditionalData. **A rival** has it on its stand-in, read as the stand-in is sent, so
    the page has every rival's age, with or without an embassy. A city's owner is a ref to one or the other.
  - **When it changes:** an advance that starts a new age sends it again, in the patch with the advance. Your own
    player's `era` goes on its own, with your cities' squares, as does any player's an observer watches, and the main
    player's in the whole map's view. A rival's cities you've been sent go again with their squares. The client works
    the ages out as it starts, for the players registered and its own, so an advance in the same age sends nothing
    more. Its own player is worked out from its view, as a new game makes each client before registering its player.
    A player it didn't know then counts as changed on their first advance, as the age before it can't be worked out
    once it's known: rebels from a civil war, or in a new game a computer player seated after yours, made only once
    your client is.

- **Rivals' Wonders** are a follow-up. At first, Wonders stand beside your own cities only. Your own Wonders are
  already known to the page, through the Wonders report's `own` rows and your cities' data.

---

## 2. Where it sits

### 2.1 A second map view

Before slice 0.1, the game made one `MapView` (`packages/game/MapView.ts`), which owns a `GamePortal` and its 2D
layers [verified]. The game used a small part of it:

- **`GameSession`:**
  - `queueTile`, `releaseTiles`, `world.setTiles`, `flush`, `centre`, `redrawArt`, `dispose`, `measureCovered`;
  - `portal.setWaiting`;
  - the layers and the minimap it passes to `ActiveUnitController` and to the debug panel (`#buildDebugPanel`).
- **`InputController`:** `centre`, `toggleUnits`, `toggleYields`, and the portal's `picking`, `endPicking` and
  `zoomBy`. It passes the portal on to the reports (F1–F8).
- **`ActiveUnitController`:**
  - the portal's `setActiveUnit`, `isVisible`, `setCenter` and `render`;
  - the units and active-unit layers' `setActiveUnit`, `update`, `setVisible` and `render`.
- **The portal, passed on:** the interface's screen (`GameScreen#start` takes `portal`), with its unit panel and city list, the game menu,
  the cheats and the city openers all hold the game's portal. Between them they call `openCity` and `setCenter`
  (`showCityOnMap.ts`, `CityStatus`, `UnitCard` and the reports, for example).
- **The city screen:** it draws its own map in 2D, sized from the game portal's `zoom()` and the art for the world's grid
  (`cityMapDrawing.ts`). On the 3D map, the new interface's screen has a view of its own of the map instead (`cityView`,
  §2.2).

That use is now two interfaces, which both views implement (slice 0.1): `MapRenderer`, and `MapPortal`, which extends
`GameMap`. The first two are in `packages/map` and `GameMap` is in `client`, so the 3D view's package can implement them
without depending on the game's:

- **`MapRenderer`** (`packages/map/MapRenderer.ts`): what `GameSession`, `InputController` and `ActiveUnitController`
  use. The layers' own calls are methods on it, so the game no longer reaches into layers the 3D view doesn't have:

  - **The portal:** `portal`, the view's `MapPortal`, which the game hands on to the rest.
  - **The tiles:** `queueTile`, `releaseTiles`, `tilesPending`, `flush` and `world` (its `setTiles`).
  - **The view:** `centre`, `redrawArt`, `measureCovered`, `dispose` and `mapEvent`.
  - **What's shown:** `toggleUnits` and `toggleYields`.
  - **The active unit:** `setActiveUnit(unit, pendingTile)` tells the map which unit is active, and `showActiveUnit`
    draws it.
  - **Orders:** `pickTile`, `picking` and `endPicking` choose a square for a long-range order, and `setWaiting` says
    the game is waiting for the next turn (the 2D map's tooltips stay shut meanwhile; the game, not the map, refuses
    orders).
  - **Zoom:** `zoomBy`, for the zoom keys.
  - **Debugging:** `debugViewModes`, what the `?debug=1` stress runner flips between.

  `pickTile` and the rest of `GamePortal`'s own are here rather than on `MapPortal`. That's because the 2D portal hands
  itself, a plain `Portal`, to the city openers, which have only `GameMap`'s members.

- **`GameMap`** (`packages/client/lib/GameMap.ts`): what everything else holds the portal for, and **`MapPortal`**
  (`packages/map/MapPortal.ts`), which adds `cityView`, the one part that names an element. `Portal` implements it.
  It's the part of `IPortal` others call, plus the two events they use, and its event methods take only those two:

  - **The HUD, reports and menus:** `openCity` and `setCenter`; `center` (the cheats); `playerId` and `transport`
    (the city openers).
  - **The active unit's controller:** `isVisible`, `setCenter` and `render`.
  - **The city screen:** `zoom` to size its map, the `activate-unit` event, and
    `cityView`, which only a map that can draw a view of its own for the screen has (#2273).
  - **Options:** `zoom`, `setZoom`, `lockVerticalEdges` and `setLockVerticalEdges`.
  - **The cheats:** the `tile-clicked` event.

  The 3D view implements all of it:

  - `setCenter` and `center` move and read the camera's focus.
  - For the city screen, `zoom` answers as the 2D map art would, because the city screen
    still draws with that art.
  - `lockVerticalEdges` keeps the camera's focus off the poles.

  The rest of `IPortal` stays with `MapView2D` and its portal, and isn't part of `MapPortal`: the layers (`getLayer`,
  `getLayers`, `build`), the canvas and its geometry (`canvas`, `tileSize`, `setScale`, `scrollBy`, `setCovered`,
  `visibleBounds`, `visibleRange`) and `world`. The minimaps hold the 2D portal itself.

And:

- **`MapView2D`** (`packages/game/MapView2D.ts`) is the old class under a new name, with no change in what it does.
- **`MapView3D`** is the new view.
- **Choosing:** the game picks one when the game starts. To switch mid-game, the game is handed over to a new page
  that starts with the other view, as an art change that can't be made in place is (#1118, #1144). `redrawArt` itself
  retiles the portal in place, so there is no in-page rebuild to reuse.

### 2.2 What stays 2D

- **The city screen's map:** it builds a `Portal` of its own [verified: `packages/city/components/lib/cityMapDrawing.ts`].
- **As built, the city screen's own view of the map** (#2273; `MapPortal#cityView`, `CityView`, `Stage#drawAside`,
  `camera/frame.ts`), the new interface's screen for one of the player's own cities. Until #2273 the screen was open to
  the map behind it, and borrowed its camera (#1444), so moving the map took the city out of its screen.
  - **Two cameras, one scene:** each screen has a camera of its own, and a canvas filling its middle column. The map's
    camera is never moved for it, nor it for the map's. The scene, the renderer and all that's on the graphics card are
    the map's: a second renderer would need a copy of the world.
  - **How it's drawn:** through the screen's camera into a corner of the map's own canvas, copied at once to the
    screen's (`drawImage`, so nothing's read back from the card), and then the map's drawn over it. So the map's always
    drawn again after a view is. It's as sharp as the map, or less where its room is bigger than the map's canvas.
  - **What both cameras see is there for both** (`sightOfAll`): the copies of the world in sight of either are kept, as
    making them again at each turn from one to the other took longer than drawing the view.
  - **When it's drawn:** as soon as what it shows changes, and otherwise as often as what idles is (`IDLE_FRAME`), so
    not for every frame of the map moving. One under another is drawn at most twice a second, and only
    after a frame the map drew, as a unit may have walked there or art come. What moves
    by itself is still chosen by the map's camera (§9): with the map over land where nothing does, a city's sea is still.
  - **The camera:** the city and every square it may work fill the view, as large as they'll go (`framed`): turned as
    the map was when the screen opened, looking down at least 65°. It's there at once, for a city stepped to too, and
    fitted afresh as the view's resized. A window only moved changes nothing.
  - **The squares:** those the city works are lit in the view alone (`Stage#setAside`), each showing what it yields the
    city. A button for each square lies over it, clipped to the square's outline as the camera shows it, so a click or a
    touch on a square works it or frees it, and Tab and Enter do too (#854), the keyboard's ring drawn round the square
    itself. The arrow keys go to the nearest square that way on the screen, however the camera's turned and whatever the
    grid, a hexagonal one too. Cities' banners aren't drawn in it.
  - **The wheel** over the view brings its camera nearer or draws it back about its middle, by the map's own steps
    (`WheelTurn`), and scrolls nothing. A drag there does nothing yet (#1692).
  - **Where there's no room:** laid out narrower than 60em or shorter than 30em, the screen draws the city's own 2D map:
    both are in the page, and the stylesheet shows one. A rival's city (a Diplomat's investigation) and the classic
    interface's screen draw their own map too.
  - **Squares another city works:** each is washed in red stripes, as the 2D city map washes it red, by
    its button (`data-state="taken"`, the state its label says in words; #1692): the map itself draws nothing for it.
- **The minimap and the overview:** these draw the world, not the view. Today the overview gets its tiles by riding
  in `GamePortal`'s layer list, which `portal.build()` feeds (`MapView2D.ts`), and the square grid's minimap reads the
  portal's `rawVisibleRange()` for its box [verified: `packages/map-square/Minimap.ts`]. The 3D view keeps a 2D
  overview of its own and feeds it the same tile updates. For the box, it gives the minimap the part of the ground the
  camera sees, which is a four-sided shape that turns with the camera, not a rectangle.
- **Windows, the HUD, tooltips:** all HTML, positioned from points the view projects to the screen.

### 2.3 Data in

The 3D view reads the same things the 2D view reads:

- the client's `World` of `PlayerTile`s (`packages/client/lib/World.ts`);
- tile patches, through `queueTile` and `releaseTiles`;
- the player's id, the options and the transport.

It needs one new thing: **map events** (§8). Today a move reaches the page only as two tile patches, and a battle only
as a sound [verified: `unit:moved` in `packages/worker-client/Client/events/patchEvents.ts`; `battle` in
`packages/worker-client/Client/battleEvents.ts`]. Animating either needs to know which unit went where, and who fought
whom. The plan adds these first, as a prerequisite (P2).

### 2.4 Packages and loading

- **`packages/map-3d`:** the view, scene, camera, input, terrain, units, cities and Wonders. It depends on three.js.
- **`packages/map-3d/layouts`:** the ground layouts (§3). They are pure maths with no three.js import, so the city
  screen and tests can use them.
- **`packages/models-builtin`:** the built-in model set (D3a), made by code.

The build is one `dist/frontend.js`, loaded by a classic `<script>`, with no code splitting [verified: `esbuild.js`,
`index.html`]. Players who keep the 2D map shouldn't download three.js.

- So the 3D view is a **second entry**, `dist/map3d.js`, fetched the first time a game starts in 3D.
- It exports one factory, `createMapView3D(deps)`.
- Anything with state, such as the world, the transport, the options and the interface art, comes in through `deps`.
  Nothing with state is imported, so no registry or singleton is bundled twice.

As built in slice 0.2:

- **The factory's types** (`MapView3DDeps`, `CreateMapView3D`) are in `packages/map/MapView3DFactory.ts`. The game
  depends on them, not on `packages/map-3d`, so the main bundle has no reason to import three.js.
- **The script** is loaded by a `<script>` tag, versioned by the build as `releases.json` is. It puts its factory on
  `window.civMap3D` (`packages/game/lib/map3d.ts`).
- **When it's fetched:** a new game and a load both wait for the map's art before the worker is told to start
  (`provideStartPreparation`, `prepareSavedMapArt`). The script is fetched there too, so the game itself still starts
  all at once, on whichever map is ready.
- **The gate:** Options' Map (§14), and WebGL2. The map is 2D, and a window says why, once, if any of these happen:
  - the browser has no WebGL2;
  - the script won't load within 30 seconds;
  - three.js can't make its renderer on the map's own canvas. Then the 2D map gets a fresh canvas.
- **Tests** (`tests/ui/map3d.ts`):
  - one bundles `map3d.js` and fails if it takes in anything from the other packages but the factory's name;
  - another fails if anything outside `packages/map-3d` imports three.js or that package.
- **Since:** the minimap shows the 3D map's own overview (1.5), and a long-range order's square is picked on the 3D map
  (1.3).
- **Sizes**, minified: `map3d.js` is 556 KB (140 KB gzipped), and `frontend.js` grew by 1.7 KB (0.8 KB gzipped).

---

## 3. Grids in 3D: ground layouts

The 2D `Projection` is pixel maths for a fixed view: sprite boxes, draw order, how far a sprite reaches past its box
[verified: `packages/map/lib/projection.ts`]. Under a camera that turns and tilts, none of that holds. The 3D view has
its own seam, one layout for each topology:

```ts
interface GroundLayout {
  // The topology this lays out ('square' | 'staggered-iso' | 'hex-odd-r').
  readonly topologyId: TopologyId;
  // The middle of a square on the ground, in world units, not wrapped.
  centre(x: number, y: number): [u: number, v: number];
  // Its corners, in order, around its middle.
  outline(x: number, y: number): readonly [number, number][];
  // The square a point on the ground is in, not wrapped: the caller wraps it, as World.get does.
  tileAt(u: number, v: number): [x: number, y: number];
  // How far apart the world's copies are: across always, down only on a world that wraps over the poles.
  period(): { u: number; v: number | null };
}
```

- **Units:** world units, with one unit about a square's width:
  - **Square:** squares of side 1.
  - **Isometric:** the staggered-iso lattice laid flat, diamonds of side 1, so each square has the same area as on the
    square grid.
  - **Hexagonal (pointy-top, odd rows shifted):** hexes 1 across their flats.
- **Neighbours** come from the topology the client already builds (`topologyFor`) [verified], not from the layout.
- **Height is not part of the layout.** The terrain (§4) gives it, for any point.
- **Proof:**
  - every square's middle gives back that square;
  - its outline matches the 2D projection's outline once foreshortened;
  - neighbours share edges, as the topology says;
  - one period along, the copy of a square lands on the same point.
- **As built (slice 0.3):** `packages/map-3d/layouts`, picked by `groundLayoutFor(world)`. A world's `wrapsY` comes from
  its topology, so a layout's period down is `null` only where the topology doesn't wrap over the poles (the engine
  wraps every grid today). The isometric grid's diamonds are squares of side 1 turned through 45°, √2 apart across
  and √2/2 down; the hexes are regular, `1/√3` from middle to corner, their rows `√3/2` apart.

### 3.1 Wrapping under a turning camera

- The world repeats every `period().u` across, and every `period().v` down when it wraps over the poles.
- The terrain is built in chunks of 16 × 16 squares. Each frame, every chunk is drawn at whichever copies of it meet
  the part of the ground the camera sees. On a small world, seen at a low angle, that can be more than one copy.
- Units, cities, effects and labels are drawn at every visible copy too, so a view across the seam that shows a
  square twice shows what's on it twice. Picking (§9.2) and tooltips answer for whichever copy is under the pointer.
- **Edges:** an edge that doesn't wrap ends in deep ocean, faded into haze. The camera's focus point can't leave the
  world.
  - As built (#2483): past the poles of a world that doesn't wrap over them, or that the player stops the camera at,
    there's the cloud that covers what's never been seen (§4.5), not the sky's flat colour, and the camera stops with
    no more than a third of the screen past the pole (§9.1).
  - As built (#2451): a world with edges at its sides (#2354, `wrapsX` false), such as a scenario's map, isn't drawn
    round east to west either. Before, `packages/map-3d` never read `wrapsX`, and such a world was repeated, with its
    units, cities and names in the copies.
    - **One rule for both ways.** A layout's `period()` is nothing across (`u`) where the world doesn't go round, as
      it was already nothing down (`v`) where it doesn't wrap over the poles, and `extent()` says how far the world
      runs each way: its period, or to the far side of its last column and the bottom of its last row (half a tile
      further across than its width on the staggered and hexagonal grids, whose odd rows are set in). Everything that
      asked "does it repeat down?" asks the same across: the copies drawn (`copiesNear`), the short way for a glide, a
      walk or a shot (`between`, `Walks`), the tile under the pointer (none past a side), the tile the camera looks at
      (the first or last column's past a side), the minimap's tiles and its outline of the view (drawn once, not a
      world along), the names of landmarks, and every noise and lattice fitted to the world (`periodicNoise`,
      `latticeOf`, the stands, the waves, the wind), which just isn't fitted the way the world doesn't repeat.
    - **The land** doesn't read across the seam: the relief has no tile past a side (`ReliefSource#wrapsX`), so
      mountains in the last column don't shape the first column's land, a lake at a side isn't taken for a closed one,
      and a river, a road or a border doesn't join across (their neighbours are the topology's, which has none there).
    - **The camera** stops at a side as it does at a pole, with no more than a third of the screen past it (§9.1), and
      at a corner at both.
    - **Past a side** it's the same bank of cloud as past a pole, with the sea under its edge (§4.5), going round a
      corner where a side meets a pole; and what's laid on the land is clipped at the sides as at the poles
      (`sidesAt`), for a staggered or hex world's odd rows, whose fields reach past it.
    - A world that goes round is drawn as it was.
- **How far the camera sees:** capped by a far distance with haze, so a low view doesn't draw the whole world over and
  over.

---

## 4. Terrain

### 4.1 Relief

Height is one continuous function over the ground, `height(u, v)`. It is built from each square's terrain and then
blended across squares.

- **Each terrain has a relief profile** in the model set's terrain table:

  - a base height;
  - a roughness (how much noise rides on it);
  - a shape (`flat`, `rolling`, `ridged`, `peaked`, `knolls`, `dunes`, `pools` or `ice`).

  Typical values, in world units: ocean −0.15, rising to −0.03 at the shore; plains 0.02; hills 0.16, rolling, with
  roughness 0.03, and their knolls and ridges (below); mountains 0.75, roughness 0.15, ridged and peaked, a mountain's
  top mostly 0.75 to 0.95 high, about 0.85, up to about 1.05 in a massif. Hills and mountains were raised from 0.12 and
  0.35 by #1391, so rivers rush down them and mountains stand over the land.

- **A desert's dunes** (`dunes`, `DUNES` and `dunesOf` in `terrain/relief.ts`, #1366): long crests across the way the
  wind blows (`wind.ts`'s, so plants lean the same way), about 0.85 apart, fitted to a whole number across the world
  each way it wraps. Each rises gently on the side the wind comes from, for 0.7 of the way between troughs, and falls
  steeply on the other; a noise bends them, pushing their crests along the wind by up to 0.6 of the way between, and
  another makes them more or less, from 0.35 of their height to all of it, so a desert lies in fields of them. They
  rise from its level, up to 0.12 over its 0.025, and never dip under, so no sea shows between them. They're the noise
  the desert rides on, so they run on across its squares and fade into its neighbours as its share of each point does;
  but they're level within 0.3 of the middle of the square a point's in, whichever square's dunes they are, wholly
  dunes by 0.45, so units, cities and what's built stand level, as on hills' shelf. That's past a unit's stand by about
  a step of the land's mesh, as its triangles under the stand's rim reach that far: a unit stands at most about 0.005
  over the land at a desert's middle on all three grids, against about 0.013 over the rolling desert before, and up to
  0.023 with the dunes levelled from 0.24 by each desert square's own middle. Their steep sides, mostly up to about
  1 in 1 (at most about 1.4), are still sand, not rock: `rockness` takes less rock from half sand, none on sand alone,
  so a mountain's foot beside a desert, half sand or less, is as rocky as ever.
- **A swamp's pools** (`pools`, `POOLS` in `terrain/relief.ts`, #1366): a swamp's land, 0.005 high, dips up to 0.07
  under its level where a noise about 0.6 across (with a second, 0.24 across, roughening the shores) is over -0.08, all
  of it from 0.12, so there's open water in patches between the reeds, on a lone square of swamp as well as in a block
  of them. Fewer towards a swamp's edge: none where 0.3 or less of the land round a point is a swamp's by the blend's
  weights, all of them from 0.6. Only on a swamp's own squares, seen and not built on (`ReliefSource#builtAt`: a city,
  its fields, a fort, a mine, a goody hut), rising from none at the edge of any square beside it that isn't swamp, is
  built on or was never seen, to all of it 0.25 from it, so the land beside a swamp never dips, even a square of
  grassland closed in by swamp at its corners, and a city stands on dry land, and no pool is cut off at its tile's edge:
  by 0.1, as it was, a pool wider than that ended there in a straight side. None within 0.9 of the middle of a square of
  water, all of it from 1.15, so a swamp's coast shelves into the sea as it did, its pools inland. And none within 0.28
  of a square's middle, all of it from 0.42, so a unit's stand is on dry land, as on hills' shelf. Each limit shrinks
  the pools towards it, by raising the noise they need, rather than making them shallower, so even the smallest has a
  steep shore. A swamp tile alone mostly has no room for one; a block of them has pools across its tiles. Its water's a
  lake's (`GroundSample#lake`, wholly from 0.08 of a pool), so it's drawn in the lakes' colours, still, with their light
  foam at its shore (§4.4).
- **An ice sheet** (`ice`, `ICE` in `terrain/relief.ts`, #1366): Arctic and Glacier swell as gently as before, but
  stand raised 0.16 over the land round them as a sheet, as much as the land round a point is an ice sheet's by the
  blend's weights, from none at 0.1 to all of it, so a sheet rises over a neighbouring tundra in a slope of about 30°.
  None where the land would be at the water's level, all of it 0.005 over it, so where a sheet meets the sea or a lake
  it breaks off in a cliff of about 50° and more, of blue ice rather than rock (§4.3). The tundra beyond its
  neighbours is as it was.
- **Hills as a set of hills** (`knolls`, #1511): rather than one hill to a square, each square of Hills has 3 or 4 of
  its own (`knollsOf`, `KNOLLS`), seeded from the square: the first the biggest, 0.1 to 0.14 high, the rest 0.06 to 0.1.
  Each is a raised cosine, wholly inside the circle inside the square's outline, so nothing at the square's edge and no
  step there on any grid; where two meet, the land is the higher of them, a crease between. They stand on the square's
  own swells (0.16), outside the blend, so only its own square has them, round its middle, their tops past the shelf
  where a unit stands (below), each reaching as far as leaves it inside the circle (0.13 to 0.14 for the biggest, 0.1 to
  0.13 for the rest). A lone square of hills is about 0.19 to 0.22 high at its highest (0.22 to 0.235 as one ridged hill
  of 0.16, before #1511). A river through a square of hills runs in a valley between them, its channel and banks
  reaching 0.4 either side of it, and the highest left is about 0.15 to 0.18, as it was.
- **The shelf at the middle** (`HILL_SHELF`, #1517): a unit stands at a square's middle, its stand resting on the
  highest of the land as drawn under its 0.2 reach (`standHeight`), so neither its knolls nor the ridges through it lift
  any of the land within 0.24 of its middle, a little past that reach, as the land's drawn in triangles about 0.125
  apart, so it's nearly level under the stand; rising smoothly to their full height by 0.36, inside every grid's square
  (whose nearest edge is 0.5 from its middle), so there's no step at its edge. A unit stands about 0.002 to 0.003 over
  the land at the middle of a lone square of hills (median, on all three grids), and 0.007 to 0.021 in a block, at most
  about 0.047; against about 0.14 with the knolls up to its stand, and 0.012 to 0.023 (up to 0.09) as one ridged hill.
  Roads meet and a river runs there too. Raising hills' swells to 0.16 (from 0.08 with the knolls) keeps rivers coming
  down off them fast: between 42% and 68% of the way from a square of hills down into the land round it is fast enough
  for rapids (`RAPIDS`), against 58% to 69% as one ridged hill and 4% to 18% at 0.08. `test:hillStands` checks all three
  on the land as drawn.
- **Hills across squares** (`HILL_RIDGES`, #1517): as Civ1's hills run on a slant across neighbouring squares of hills,
  wandering, branching and breaking, where two Hills squares share an edge a long, low hill lies across it
  (`hillRidgeOf`, made by one of the pair and kept for each square it reaches, as a range's ridge is), so a block of
  hills runs in ridges one way. Each is a raised cosine over an ellipse round the middle of the edge, level along its
  crest for its middle 0.4 of its length either way, 0.4 to 0.75 of the way between the middles long either way and 0.18
  to 0.3 across, 0.12 to 0.22 high, seeded from the pair; on squares, the pieces along a line on the slant join into one
  ridge, a little higher than its pieces where they meet (on a world of hills), with valleys at the shelf's height
  between through the middles. Its crest runs at 45° from across, down and to the east as Civ1's do, turned by noise
  slowly over the world, never more than 30° either way. Then, by finer noise, so neighbouring pieces do alike and a
  ridge bends and steps as it runs on rather than coming apart, each is turned up to about 26° more either way (though
  never to within 30° of the way between the middles), and moved along its edge up to 0.18 of the way between them
  either way. One edge in about 16 has none, so now and then a ridge breaks; and about one in five with one rolls a spur
  too (one in six stands, as a spur that'd run within 30° of the way between the middles is left out), a shorter, lower
  piece (0.3 to 0.5 long, 0.08 to 0.14 high) across the slant, so ridges branch. Each is drawn in to stay clear of both
  middles, and lifts none of the shelf there, so units stand, roads meet and rivers run there as before; and left out
  where its slant would run within 30° of the way between them, as it'd lie between them rather than across it (on
  staggered iso every pair one way, on hex most). It's there as much as the blend's weight is Hills, none at 0.8 of it
  or less, so none on any other terrain, even at a corner where three of four squares are Hills, and all of it from
  0.95; so the land beside a block of hills, and a lone square of hills, are as they were. As much as it's there, a
  square's own knolls are lower, by up to three quarters, where a ridge across one of its edges is its own (one through
  it from beside it leaves them as they are), so a block reads as its ridges with a few low knolls between. On hexes the
  slant crosses the grid's edges at mixed angles, so its ridges are shorter and lumpier than on squares.
- **Blending:**
  - A point takes its square and that square's neighbours (from the topology), each weighted by a smooth kernel of its
    distance from the square's middle (Wendland C2, radius 1.2 squares).
  - Mountains' peaks are weighted by the square of their weight, so a peak stays inside its own square and doesn't
    spill into the plain beside it.
  - Neighbouring mountains are joined into ranges, as Civ1 joins its mountains: a ridge runs from each peak to its
    neighbour's, dipping to a saddle between them. Across the ridge, the land falls away as it does from a peak, so the
    plain beside a range isn't lifted either.
  - **The coast** (#1508): the land's colour and surfaces are blended from its squares (§4.3), but take in the sea
    floor's (Ocean's dark blue-grey, and sand) only under the sea: a point 0.01 or more under the sea's level
    (`SEA_FLOOR_FADE`) takes the whole blend, water squares and all; one at it or above, its land squares' alone (squares
    never seen count as land for its colour; its surfaces are the whole blend's where the only land near is never
    seen); and one between, the two mixed smoothly by how far under it is, rather than the water squares' weights
    scaled, which let the floor take over within a tiny depth where the land's weight was small. By its height before rivers cut their channels, so a
    river's bed cut under the sea's level near the coast is its land's colour, as the land round it is. So above the
    water a coast is its own land's colour and surface down to the water, ice to the sea's edge on a glacier, rather
    than a band darkened by the floor and grained like sand, and under it, where the sea all but hides it, the floor
    carries on from the land. How much of a point's blend is water squares (its `shore`, where it's wet) is as before,
    whatever its height.
  - So the land has no seams along square edges, on any grid.
- **Noise** is periodic over the world's period (lattice-periodic, as the hex art's is [verified: the hex pack's
  `src/hex.js`, `civ1-tileset-pixelart`]), so the seam where the world wraps has no seam either.
- **Sea depth** follows how far a square is from land, found by walking the squares (a breadth-first search).
- **Squares never seen** (terrain `Unknown`, as the client gets them [verified: `packages/map/components/Map/Fog.ts`])
  have no relief of their own, under cloud (§4.5). The client is never sent an unseen square's terrain, so the relief
  can't give it away.
  - **As built (#1393):** the land seen beside one carries on into it as the relief blends it, so there's no wall at
    the edge between them. Before, it dropped there to sea level over a step of the land's mesh, an eighth of a
    square: a sheer, dark side up to about 0.45 high on any grid, by the world (on the debug page's, seed 1, half
    seen: about 0.43 on the square grid, 0.23 on the iso and 0.17 on the hex), over the cloud at 0.18
    (`CLOUD_HEIGHT`).
    - **Under the cloud:** what stands over 0.14 is brought down to it, smoothly from the edge, wholly by 0.3 from
      the land seen, where the cloud's whole; and it all comes down to sea level from 0.4 to 0.55 (`UNDER_CLOUD` in
      `relief.ts`), as land seen nowhere near is. The sea's floor carries on under sea level, and the water over it
      (§4.4), coming up to sea level where the cloud's whole, so neither ends at a line where the cloud's thin (#1725).
      Until then it was held at sea level with no water over it, a dark strip along the cloud's edge at sea.
    - **Rivers** beside it cut the land carried on as they cut the land seen, under sea level at a mouth too, so
      there's no wall where one runs by the edge either.
    - **Its colour** carries on too, turning to the colour of land never seen as it comes down.
    - **Its surfaces** (#1416) are those of the land seen beside it at their edge, and it's as wet (`shore`), with no
      step; less and less as it goes under the cloud, as smoothly as its height comes down, and none from 0.3, where
      the cloud's whole. Not wet where it's the sea's floor carried on, as where that comes up to sea level it
      would be a dark, shining band under the cloud's edge: dry there, and as wet as the land seen only from 0.01
      over the sea's level (`UNDER_CLOUD.dry`), so less wet than it across the edge on a beach's last hundredth. So
      the detail, and with it the rock, snow and wet ground by where the land lies (§4.3), carries on down the slope
      and fades out under the cloud: a snow cap or a rock face at the edge no longer ends at a line, with a slope of
      plain colour past it.
    - **Only what's seen:** the height and colour it's given are those of the squares seen within the blend's reach,
      so nothing of its own is given away.
    - **Cost:** only a square never seen with one seen beside it, across an edge or a corner, is blended, and only
      its points within 0.55 of land seen. No point of any other is that near, as the nearest a square comes to one
      not beside it is 1 on the square and iso grids and 1/√3 on the hex grid (the relief suite checks); further off, it
      returns flat before the blend. Land never seen made flat no longer works out its colour each time. So building
      the debug world's land, on the square grid, is quicker with most of it unseen (about 60 ms rather than 100 with
      none seen, 196 rather than 208 with a fifth), about the same with a third seen, a few per cent slower from half
      (about 380 ms rather than 363), as the points carried on are blended, and the same with all of it seen.
    - **Its cells' diagonals** (`terrain/cells.ts`): each cell of points is two flat triangles, split from its bottom
      left to its top right; but one with a point under the sea's level is split along its lower diagonal
      (`splitsDown`), so it never rises above the water read between those points, and a pool by it keeps its round
      shore rather than being sliced off in a straight line. Everything that reads the land as it's drawn
      (`groundAt`, `Land#surfaceAt`, `cutAlong`) splits it the same way (`cellHeight`). The coarse triangles from far
      off keep the one split.
    - **Drawn:** a chunk that's flat and the same at every point, as one all of land never seen made flat is, is
      drawn as a fan of triangles from its middle to each step of its border (`flatIndices`, `ChunkMesh#flat`): about
      500 triangles rather than 33,000, and looking the same. Every point on its border is still a triangle's corner,
      so it meets the next chunk's edge point for point. It has nothing to shade, so it casts no shadow, and isn't
      drawn into the sun's shadow map.
    - **Drawn from far off:** a chunk that isn't flat carries a second set of triangles after its own, in one buffer,
      between every `COARSE_STRIDE`th of its points each way (`coarseIndices`, `ChunkMesh#coarse`): a quarter as
      many. The stage draws a chunk with them (`detailOf`, by its geometry's draw range) once one of their cells is
      `COARSE_PIXELS` of the page's pixels across or less where the camera looks (`coarseSeen`), for the screen and
      for the sun's shadows alike. It's by the camera's distance, so every chunk changes at once, and their edges
      still meet: every chunk has the same steps, so an edge's points are the same from its corner on both sides.
      Its points, and so its colours and its normals, are those it had.
    - **Refreshed:** a square seen changes the land carried on into squares never seen beside it, up to 0.55 past
      its edge, and wherever else land carried on is blended from it, which `refresh()` doesn't list: `Land` rebuilds
      over its own reach round each square it does list (`Land#reach`, 4 to 5), which takes them in, and the relief
      suite checks squares revealed a few at a time leave the land as if made afresh.
    - **The colour of land never seen** (#1416) is a light grey (`#a9b3c2`), where it was near black (`#1b1f24`).
      The cloud's 0.18 up, so from the side its edge is over land seen, and the ground under it shows past the edge:
      dark, that was a strip about a fifth of a square wide along the far side of land seen. Lit as the land is, the
      grey is a little darker than the cloud, which isn't lit, so it reads as the cloud's shaded foot rather than
      matching it. Land seen takes a little of this colour at the edge too, as it's blended with the squares beside it
      whether they've been seen or not, so it pales towards the cloud where it used to darken.
- **Deterministic:** the same squares always give the same land. Every random choice is seeded from the square's
  co-ordinates.

- **As built (slice 1.1):** `packages/map-3d/terrain/relief.ts`, with the table in `packages/models-builtin/terrain.ts`.
  - A point takes every square whose middle is within the kernel's radius, chosen by distance rather than from the
    topology's neighbours: on the hex grid a hex from the next ring out reaches a corner, and a neighbour list would
    leave a step there.
  - A peak keeps 65% of its height out of the blend, weighted by the square of its weight. The rest is blended.
  - The sea's floor is −0.03 beside land, falling to −0.15 three squares out. The walk goes no further.
  - The noise is gradient noise (Perlin's): value noise showed its lattice as lines across the sea.
  - Each peak stands off its square's middle by up to 0.22 either way, and is 0.75 to 1.25 times its terrain's height,
    both seeded from the square, so a range of mountains isn't a grid of cones (`peakOf`).
  - **Ranges:** every terrain whose shape is `peaked` is joined to each neighbour of that shape the topology gives,
    across a corner as well as an edge, so a chain of mountains running diagonally is a range too. Squares never seen
    and water are never joined.
    - A ridge runs from one peak to a saddle and on to the other. The saddle is between 0.2 and 0.5 of the lower peak's
      own height, and stands off the line between the peaks by up to 0.12 either way, both seeded from the pair.
    - The crest falls from each peak and levels out at the saddle. Across it, the land falls away by the kernel squared,
      as it does from a peak, and past each peak the ridge is that peak exactly. The land is the highest of the ridges
      and the peaks there, never their sum, so a block of mountains is a massif and not a spike.
    - Each ridge is made by one end, and listed under every square it reaches. A point reads only its own square's
      list, and passes over a ridge whose reach it's outside. The ridges are made again only when a square they join
      changes, or one comes to join them: a square of sea or plain newly seen, the most common change, leaves them.
    - **Cost:** on a world with 7–12% of its squares mountains, as Civ1's are, building the land takes 1–14% longer.
      Reading the terrain again takes no longer, unless a mountain has changed: then 2–5 ms longer (to 5–6 ms on an
      80×50 world, 13–15 ms on a 160×100 one). A world all mountains is the worst case: its land takes about 2.5 times
      as long to build, and reading its terrain again after a mountain changes 30–40 ms on an 80×50 world and about
      120 ms on a 160×100 one, rather than 3–10 ms.
    - A change to a mountain changes its neighbours' ridges, so `refresh` gives back the mountains joined to it, or
      that were, as well as the squares whose terrain changed. The land is rebuilt round them. What's marked on them
      and their neighbours (a unit, a city) is marked again on the land as it is now, and the yields over them laid
      out again.
  - A point's colour is blended more sharply than its height (each square's weight cubed), from a point moved by noise
    up to 0.22 either way (0.31 at most), so terrains' edges wander rather than run along the squares' edges. This makes the land about
    twice as slow to build: 750 ms for an 80×50 world. Spreading a chunk over frames is for M6.

### 4.2 The mesh

- **Chunks:** each chunk is a regular grid of points on the ground, about 8 per square across, with a height and a
  normal at each.
- **Level of detail:** distant chunks use 4 or 2 points per square, with skirts to hide the cracks between levels.
- **Grids:** the mesh doesn't follow squares' edges, so one builder serves every grid.
- **Updates:** a tile patch rebuilds only the chunks within one square of it. A change that leaves the relief alone
  (a road, say) touches only the chunk's colours.
- **As built (slice 1.1):** `packages/map-3d/terrain/chunks.ts` and `packages/map-3d/Land.ts`.
  - Chunks are about 16 squares across, as many as divide the world's period exactly, so each point is placed by its
    index on the whole ground and chunks meet without a seam.
  - Normals come from the height function either side of a point, not from a chunk's triangles, so the light has no
    seam along chunks' borders either.
  - A tile patch rebuilds only round the squares whose terrain it changed: every chunk within the kernel's reach of
    them, and of the sea within two squares, whose floor moves with them. Most patches (a unit moving, a city growing)
    change no terrain and rebuild nothing. The chunks waiting are built nearest the map's centre first, and put in
    order again when it moves. Water is the engine's (`tile.isWater`), not a terrain's name. There's no colour-only
    update yet, and no level of detail.
  - Each chunk is drawn once for each copy of the world (§3.1): nine copies when the world wraps both ways.

### 4.3 Surface

- **Blending:** the terrain shader blends materials by weights set at each point, from the squares around it. The
  weights use the same kernel as the relief, broken up by noise so the boundaries look natural and not square.
- **Materials:** each material is a texture set (colour, normal, roughness), kept in a texture array. Slope and height
  add their own:
  - bare rock on steep slopes, mapped from three sides (triplanar) so it stretches less;
  - snow above a height;
  - wet sand at the waterline.
- **The built-in set** uses textures made by code. A hosted set can bring CC0 photographic textures (D3).
- **As built (slice 3.1):** the surfaces' detail, blended, and rock, snow and wet ground by where the land lies.
  - **By where it lies** (`packages/map-3d/terrain/cover.ts`, the same numbers in the land's shader):
    - **rock** where the ground's steep: from about 14° from level, whole by about 28°. So it's on most of a
      mountain, the steeper parts of hills, and a mountain's foot where its slope reaches into a neighbour (since #1516,
      about half as much where the neighbour isn't rock, as below). Since
      #1391, mountains' sides reach about 64° to 68° at their steepest (58° for most of the steepest, 43° in the
      middle), hills about 34° (up to 55° at a mountain's foot), most under 26°, so about a sixth of a block of hills
      was rock, before hills were a set of knolls (#1511). Since then, on ground that isn't rock already (its
      surface's), rock's only steeper: from about 28°, whole by about 40°, mixed by how much of its surface is rock
      (`COVER.softFrom`, `softTo`), so a hill's knolls are grass and plains but for their steepest, and a mountain's as
      rocky as ever. Never on ground that's mostly sand, however steep (since #1366): a dune's steep side is sand
      still; less from half sand, so a mountain's foot beside a desert's as rocky as ever. Nor on an ice sheet's snow
      (#1366): less from 0.02 of the ground's snow, none from 0.3 (`COVER.iceFrom`, `iceTo`), as little as that, as
      its cliff at the sea is part sea floor's sand and part the shore's; there its steep faces are bare ice instead
      (`iceFace`, `#9cc3d5`), as much as there's snow, by the same steepness as rock on ground that isn't rock
      already. At the foot of a sheet's slope onto the tundra, where its snow's run out, and at its cliff's edge, where
      the sea floor's sand blends in, there's a little rock, at most about 0.33 of the ground on all three grids. About 9% to 10% of hills is rock on generated worlds, their knolls'
      steepest tops, against 9% to 14% before, on the slopes of one hill; mountains about 77%. Those are from the
      height a sixteenth of a square either side, which reads a little steeper than the land's mesh: before, measured
      so, mountains reached 44° to 49° (37° for most of the steepest, 23° in the middle). Its texture is laid from
      three sides (below);
    - **snow** above a snowline, 0.86 high at the equator and 0.56 at the poles, on ground level enough to hold it:
      none more upright than about 53° from level, whole by about 37°. A mountain's top is mostly 0.75 to 0.95 high,
      about 0.85, up to about 1.05 in a massif. So on the debug page's worlds, counting a peak capped where any of its
      square's points has snow over half, somewhat fewer peaks are capped near the equator than towards the poles, and
      nearly all from halfway to them, a little fewer at each latitude than before #1391. A cap is small, as a peak's
      top is steep. Its latitude is the same at every copy of the world,
      above or below;
    - **wet**, darker and shinier, at the waterline, where water squares are part of what the ground's blended from
      (`GroundSample#shore`, carried by the mesh). Not by height alone: a swamp or a river inland, however low, stays
      dry. A band along the water's edge (#1508): wholly within about 0.02 of the waterline and none past 0.06, by
      about how far it is from it, its height over how steeply it rises there (`fromWater`, taking level ground as
      rising at least 0.02 a unit). So a low, gentle shore is wet along the water, not all over, as it was by height
      alone (under 0.03). It shines as a sheen (roughness 0.5, its surface's bumps halved) rather than glinting off
      every bump, as wet grass sparkled at roughness 0.3. About 2 to 3 in a hundred of the points of land beside water
      are wet, against 4 to 6 before.
    - None on a square never seen.
  - **Surfaces:** each terrain in the table has a surface (`SURFACES` in `packages/models-builtin/terrain.ts`):
    grass, plains, sand, rock, snow, forest floor, mud and tundra. The sea's floor is sand.
  - **Weights:** the relief blends how much of each surface the ground is at a point as it blends the colour (each
    square's weight cubed, from a point moved by noise), so surfaces' edges wander as colours' do and have no step at
    a square's edge. The land's mesh carries them at each point as eight bytes (`surfacesA`, `surfacesB`).
  - **Detail, made by code** (`packages/map-3d/terrain/surfaces.ts`): each surface's texture, 128 texels a side, made
    from noise that repeats with it, so it tiles. Each texel says how much the land's colour is scaled (by 1 on
    average), which way its bumps tilt the ground, and how rough it is. Grass has patches and blades; plains dry grass
    and soil; sand ripples; rock cracks; snow soft drifts; forest floor leaf litter; mud wet patches, shinier; tundra
    lichen. All eight take about 70 ms to make, once for the page. Their bumps scale with their size, but for the finest, which a smaller texture can't hold (only the tests make one).
  - **Drawn** (`packages/map-3d/landMaterial.ts`): three.js's standard material, its colour the land's at each point,
    with the surfaces' detail sampled from a texture array, by where the point is on the ground, and blended by their
    weights. Each texture repeats every half a square or so, as many whole times as fit the world's period, so every
    copy of the world has the same detail and neither its seam nor a chunk's border has one. The bumps tilt the light
    along the ground's own slope. Far off, the detail's smaller copies even out to the colour, and each surface's own
    roughness: snow and mud shinier than before, rock a little, where all land was as rough. A square never seen has
    no surface of its own, and lends none to its neighbours; the land seen's carries on into its edge and fades out
    under the cloud (§4.1).
  - **Rock laid from three sides** (triplanar): from above, from the east or west and from the north or south, each
    weighed by how squarely the ground faces it (`rockFacing`, `COVER.rockFaces` and `COVER.rockSharp` in
    `cover.ts`).
    - **Why:** laid flat, a texture's stretched down a slope by one over the cosine of its tilt, so the rock's cracks
      ran down mountains' steep sides as streaks.
    - **How much less:** on the debug page's worlds, laid flat, half of the rock was stretched about 1.2 times or
      less, nine in ten 1.6 or less, and the rest up to 2.3. Laid from three sides: 1.22 (a touch more), 1.45, and
      never more than 1.73 (√3), on a slope facing a corner at about 55°, which faces all three sides alike. So the
      steepest sides gain most: the tenth of the rock laid flat stretched most is about 1.35 to 1.4 now (1.1 to 1.73). A
      slope of 45° facing a side is stretched about 1.4 either way. One of about 18° to 45° facing a side, or up to
      55° facing a corner, is stretched a little more than laid flat, as it's blended: at worst about 6% more (1.65
      rather than 1.56, at about 50° facing a corner; 40° facing east, 1.36 rather than 1.31). That's most of the
      rock, but a fifth of it by more than 3%.
    - **Gentle ground**, tilted less than about 17° (rock begins at about 14°), is laid from above alone, as before.
    - **Blended** where the ground faces two or three sides, so the rock would be smoother there, as their shades and
      bumps partly cancel: scaled back up about their mean (by one over the root of the sum of the weights' squares),
      so it's as rugged wherever it's laid from, within about a tenth. That takes the three to be unalike where they
      blend. Laid from the side, each is moved half a texture along the way it shares with laid from above (east to
      west, or north to south), and from the east or west it's laid up across and south down, so the two from the
      side share only height, one across and one down. Otherwise they'd match, or mirror, each other along lines or
      across patches of a slope, and be made too rugged there. The two from the side can still match along lines on
      a wall facing a corner, but the land's steepest is about 68°, where one of them weighs under 1%.
    - **Bumps** tilt the ground along the side each is laid from, carried as a direction east, up and south for every
      surface, rather than east and south.
    - **Seams:** laid from the side, it repeats east to west and north to south as laid from above, as many whole
      times as fit the world's period, and up by height, so neither the world's seam nor a chunk's border has one.
  - **Cost:** making the noise's slopes from a table rather than a sine and cosine each made the land quicker to build
    (about 520 ms for the debug world rather than 595), more than paying for the weights. Each point of the land
    samples all eight textures, so their smaller copies are chosen alike where surfaces meet, and rock's twice more,
    from the sides, everywhere: a branch would hide how they change from pixel to pixel, which chooses their smaller
    copies (`textureGrad` could skip them on gentle ground, if it's ever worth it). Measured by the GPU on an M2 Pro
    at 1600 by 1000, close in over the debug page's massif, with the browser's pane hidden so roughly, a frame took
    about 0.1 to 0.35 ms longer: 3.3 to 3.5 ms looking low across it, rather than 3.2 to 3.3, and 2.6 to 2.8 at the
    classic view's pitch, rather than 2.45.

### 4.4 Water

- **One sea surface** at height 0, coloured by the depth below it: clear at the shore, deep blue in the ocean.
- **Effects:**
  - foam where the water meets the land: a band along the shore, wholly within about 0.02 of it and none past 0.06, and
    the water clear over the land under it to 0.03, clearer still within 0.001 of the surface (`SHORE`, `shoreFoam` and
    `shoreClear` in `water.ts`, #1508). How far from the shore is about how deep the water is over how steeply the land
    falls away under it, read from the land's heights a point either side, taking level land as falling at least 0.02 a
    unit, so a shelf isn't foamy. By depth alone (foam under 0.01 deep, clear under 0.004), both spread over a gently
    shelving shore: 0.16 to 0.2 of foam off a swamp, against 0.04 off a hill. Now 0.035 to 0.045 off either. Where a
    river runs into the sea or a lake, there's no foam across its mouth, as its water runs on into the sea's, and the
    foam comes back smoothly past its banks rather than stopping at them: each point of the land has how much of a mouth
    it is (`mouthAt` in `terrain/ribbons.ts`), all of it across a mouth's water, as much as it's the sea's (`toSeaAt`),
    falling smoothly to none `MOUTH_REACH` (0.2) past its banks, over more than one of the land's points, an eighth of a
    unit apart. It's carried to the surface in the channel that says a square's never been seen (`ChunkMesh#mouth`, as
    less than none), as no mouth's on one. A square never seen is `UNSEEN` (64) there, not 1, so filtered between it and
    a mouth, the two don't cancel out half way between. Before, the foam stopped at a mouth's banks, a sliver of it over
    the mouth where the coast ran across it at a slant. Nor is the water clearer over a river's water at its mouth than
    it ever is (`shoreClear`), so the land just under it doesn't show as a line between the river's water and the sea's,
    where the foam would hide it along a shore; but a little past its banks it's as clear at the shore as anywhere, by
    how much of the mouth a point is to the power `SHORE.mouthOpaque` (8), under a twentieth half way to where the
    foam's all back. Where the land's a little over the sea's level or under it (`COAST_MOUTH`, 0.01), all of each point
    across any river's water is its mouth's, a mouth's or not, however much its water's the sea's (`WaterAt#across`): a
    river can meet the sea before its level's come down to the sea's, and the sea's surface is drawn there from a point
    read between one over it and one under, so half of it would leave the sea there clear, as a line where the river's
    water ends (#1542);
  - waves (#1365, `SEA_WAVES` in `water.ts`): five ridges running across it with the wind (`wind.ts`), each fitted to
    a whole number of times across and down the world, so they meet themselves where it wraps. The two longest
    (about 1.9 and 1.1 units) are swell, only where it's deep (all of it by 0.06); the three shorter (0.47 to 0.11),
    chop, everywhere. They're the surface's normals, not its height, so it stays at 0 for all that stands on it, picks
    and meets it. Each side's lit as it's turned towards the sun or away (`shade`, at most half again as light or
    dark), as from above, as the map mostly is, the sky's barely in it to show them; the sky and the sun's glint follow
    the normals too. A wave fades out where it's under about 4 pixels long, and is gone by 2, so the shortest go
    zoomed out and towards the horizon rather than shimmering; the surf too. A lake has a third of
    the chop and no swell; a river's mouth neither, as its water runs on into the sea's. They move by the clock
    (`Water#move`, `seaPhases`), and stay as they are where less motion's asked for;
  - surf (`SURF`, `surfAt`): waves breaking on the shore, by about how far from it a point is (`fromShore`). Each
    comes in from 0.3 out, slowing as it comes, a low ridge a little lighter than the water, and from 0.16 out breaks
    white, sharp in front and trailing foam behind; then its foam washes back out from the shore, as far as 0.14,
    its edge as soft as the wave's trail was and growing softer, so the foam runs on with no gap, breaking up into the
    water and fading away, over the rest of its 5.5 seconds. Each ridge rises out of the water as its pass begins. Each
    stretch of the shore breaks at its own moment, by a noise about 2.5 to a unit, so they don't all come in at once;
    none on a lake, nor where a lake's water is a point of the ground away (`SURF.lakeNear`), so a swamp's pool, a few
    points across, has none to its rim, while a sea's shore with a lake a tile inland keeps nearly all of it; nor
    across a river's mouth. Its foam's white over the land just under the water too, rather than seen through as the
    water is. The foam along the sea's shore reaches a quarter further out and back as each washes in, a lake's not;
  - frames: while any of the sea's near the camera and in sight (`MapView3D#waves`, by its squares, `Land#seas`, as
    rivers flow), it's drawn again at the idle rate. At play's zoom something else nearly always is anyway (plants,
    fish, rivers): on the debug world, 30 frames a second over open sea and over a coast both before and after, about
    3.1 ms each; zoomed out, none;
  - sky reflections that grow stronger at a low angle (Fresnel).
- **Lakes** (#1509, `terrain/lakes.ts`) use the same surface. Civ1 and Civ2 have none of their own: a lake is a body of
  water the engine says is the sea's, joined as the grid's neighbours are, of no more than `LAKE_MOST` (9) squares, with
  no square never seen beside it, as that could be more of it, or the sea's, nor at a pole of a world that doesn't wrap
  over it, as the sea could carry on past it (`lakesOf`, #1531; every grid wraps over its poles today, so that's for one
  that doesn't). Each refresh works them out again; a square seen that closes one in, or joins it to the sea, changes
  the lake's squares too, though their terrain hasn't, so their land's laid again. Its floor's `LAKE_FLOOR` (-0.05)
  under the middle of each square beside land, deeper than the sea's at its shore (-0.03), as most of a lake that size
  is at its shore: so it shelves from its banks to its middle rather than lying flat. Further out, the middle of a 3×3
  lake, it's as deep as the sea is as far from land, -0.09, so a bigger lake is deeper in its middle (#1530).
  - Each of the land's points says how much of its water is a lake's (`GroundSample#lake`): of the water squares its
    height's blended from, weighed as that is, and of the land beside water, as much as the water beside each is, so it
    reaches down a river's channel to a lake. The two are pooled with the water's weighed eight times heavier
    (`LAKE_WATER_WEIGHT`), so the share runs smoothly from a lake's to the sea's across land beside both, rather than
    stepping where a water square's reach ends. So a lake whose banks are beside the sea too is about 0.9 a lake's at
    its shore there. The sea's surface reads it from its texture.
  - Drawn in a river's water (`RIVER_WATER`), its banks' colour at the shore, wholly its middle's by `LAKE.deep` (0.04)
    deep, with the sky in it as the sea's; still, with a quarter of the sea's foam (`LAKE.foamShare`, 0.15) and clear
    over the land twice as far out (`LAKE.clearTo`, 0.06), so its shore's soft (`shoreFoam` and `shoreClear` take how
    much is a lake's).
- **Swamp pools** use the same surface as lakes, at the height of their own dip, in a lake's water (§4.1's pools). Lily
  pads float on them (`LILY_PADS` in `overlay/overlayMesh.ts`, from `Growth#floating`): in 9 clusters seeded about a
  swamp's square, 3 to 7 pads to a cluster, each 0.03 to 0.05 across, as far as 0.07 from its cluster's middle; only on
  the square's own water at least 0.01 deep, and none within 0.8 of a neighbouring sea's middle, so none float on the
  sea off its coast; and each wholly on the square's own water, each of its corners and sides' middles too, under the
  water both as the land's mesh is drawn and as the water reads the land (`Land#waterHeightAt`, blended between its
  points rather than cut into triangles, and never under water where any of the four is on a square never seen, as
  the water isn't drawn there: #1583), so none lies where no water's drawn; 0.0015 over the surface, so they're drawn
  over it; a fifth with a pink flower. They're laid before the swamp's reeds and dead trees, which keep clear of them.
- **Rivers** are covered in §5.3.

### 4.5 What the player hasn't seen

- **Unseen tiles** are covered by a cloud layer (a soft volume drawn in the shader) that thins out softly over the
  tiles seen beside them. A tile becoming seen clears its cloud over half a second, or at once under reduced motion.
  - As built (`water.ts`): the texture the sea reads holds four things for each of the land's points: its height,
    whether it's never been seen, how much cloud is over it, and how much of its water is a
    lake's (§4.4). Whether a chunk's been laid over it yet is kept beside it, as only the CPU reads it. Where a chunk is laid again with a point seen that was laid never seen, its water's there at once, and
    its cloud thins from where it was to none over `CLOUD_CLEARING` (half a second), from the frame its chunk's laid in,
    as the cloud's own noise breaks it up. Where a chunk is laid over a point for the first time, seen, as the game starts or
    the camera goes somewhere new, it has no cloud at all.
  - **Its edge** (`CLOUD_EDGE`, `CLOUD_PUFFS` in `water.ts`): how thick it is at a point is how much of the ground round
    it has never been seen, read there and on two rings round it, the outer 0.3 out, so it thins out over the tiles
    seen beside it, short of a unit's stand. Its billows, of three sizes, the largest about three quarters of a tile
    across, take the edge in and out by up to half of 0.45, so it doesn't follow the tiles' edges; each size goes a
    whole number of times round the world, so there's no seam. The ground is read where the line of sight through the
    cloud comes down to it, not straight under it, so however low the camera is, the cloud lies over what's never been
    seen and no more. Before, it was read on a 3 by 3 grid 0.18 apart, and its edge was a soft-cornered staircase of
    tiles. The sea and its floor run on under it (§4.1), so nothing ends at a line there.
  - **Past the poles** (#2483) of a world that doesn't wrap over them, or that the camera's stopped at: the cloud
    carries on, whole, as there's nothing there to see, so what of the screen lies past the edge of the map is cloud
    like the country never seen, and not the sky's flat colour behind a cloud that ended in a straight line. No
    mesh of its own: the cloud's plane already lies under the camera as far as it sees (`Clouds#follow`), and its
    shader used to leave out what was past a pole; now a point past one counts as never seen (`unseenAt`), there and
    on the rings round it, so the cloud thins out over the tiles seen in the pole's own row just as it does over those
    beside country never seen, by the same billows.
    - **A bank of cloud, not a line along the pole.** Counting a point as never seen from the pole itself left a
      straight seam there, and the land's own straight end showing through the thin cloud over it. So what's read
      comes on to all cloud over a feather (`CLOUD_PAST.feather`, 0.15) from what's over the pole's own row, beginning
      short of the pole, on the world's side: between 0.45 and 0.15 short (`CLOUD_PAST.from`, `.to`), in and out by
      the cloud's own largest billows. The cloud is then most of itself over the pole, where the land ends, and whole
      0.15 past it, however it billows; it's gone by where a unit stands on the pole's own row, half a tile in; and it
      thickens smoothly between. The cloud's own height does the rest: trees and hills in the pole's row stand up
      into it.
    - The sea has no land to read past a pole: there it's open sea (`OPEN_SEA`), shelving to that from the pole's own
      row, so a pole's land has a shore under the cloud and not the sky. It runs on for `PAST_EDGE` (0.75) past the
      pole, well past where the cloud's whole; further out it's left out as before.
    - **Past a side** of a world that doesn't go round (#2451) it's the same: how far past an edge a point is
      (`pastEdges` in both shaders) counts the sides as it does the poles, each only where the world doesn't wrap that
      way, and round a corner where a side meets a pole (`EDGE_CORNER`, 0.45: less than half a tile, so the corner's
      own tile is no more under cloud than any other at an edge). The land's points are held at the side's own column
      past it (`heldIn`), and the texture isn't repeated across.
  - The map draws frames while any is clearing. It clears at once under reduced motion, or with no frames to clear over.
  - A chunk laid sends the whole texture again, as before. Between those, each frame sends only the points clearing,
    unless more than `WHOLE_FROM` (4,096, about 64 squares) are, or what was last asked was never sent (the context
    lost and made again): then the whole is sent.
- **Squares seen before but not in sight now** are drawn as last seen, with the colour and light dimmed. This is only
  under rules that tell the two apart, the same as the 2D map.

### 4.6 The grid

- **Grid lines,** an option (off by default): lines along each square's outline, laid on the land, drawn from the
  layout.
- **The square under the pointer** gets a soft highlight in its outline. The squares a city works get one too, while the
  mouse rests on the city, and in its screen's own view (§2.2, #2273).
- **As built, the square under the pointer** (first part, `highlight.ts`):
  - **What:** a band of warm light inside its outline, `HIGHLIGHT.width` (0.09) wide all round, its inner corners where
    the bands along each side meet, as bright as `HIGHLIGHT.edge` (0.55) at the outline and fading smoothly to none at
    its inner edge, through two rings of points between, so the fade between them is the curve's, not a straight
    line's.
  - **Where it lies:** on the land as its mesh draws it (`Land#surface`), cut along its cells as rivers' water is
    (`lay` in `terrain/ribbons.ts`), `HIGHLIGHT.lift` (0.04) over it: over the highest of what's laid flat on the land,
    a runway's markings, there and on a bridge's deck over a river at the outline. That's pulled in front of the land
    (`polygonOffset`) further than the band's lift over it once the camera's far off, and further still on a slope,
    where its strips cut across the land's creases, so the band's pulled in front more (-4, -8, against the overlay's
    -2, -6): about two of its own depth slope's pixels, not enough to show through what stands. So it shows over
    fields, roads and railroads at any distance, on hills and mountains too, while trees, buildings and units stand in
    front of it. At sea, that much over the sea's surface. Drawn at every copy of the world, seen through, and clipped at the
    poles where the view stops there. Drawn after the sea (`HIGHLIGHT_ORDER`, before smog and the cloud, §4.5), as
    the sea, seen through, is one plane across the world that three.js can only order by that: drawn before it, the
    sea would be painted over it at sea and over drowned coasts.
  - **Which square:** the one under the mouse as it rests over the map with no button held (`CameraInput`'s `hover`,
    which also opens tooltips), picked as a click is (`#tileAt`, so a unit's square where a unit's under it). It's
    picked again in a frame where the camera's moved, once it's placed, as the map can move under a still mouse, and
    laid again only where it's another square or the land under it has changed. Where the square under the mouse was
    never seen, it's picked again when squares change, as it may be seen now. A unit walking under a still mouse doesn't
    move it. None over a square never seen, while a menu's open over the map, or once the mouse has left the map or
    pressed. A key doesn't end it, as it does a tooltip. None on a square lit for a battle with less motion asked for,
    nor after on it till the pointer moves or the map moves another square under it (§8.2, "Lit with less motion"),
    unless it was giving way to the squares a city works anyway. None on a square lit for the city the mouse rests on
    (below), till the hover ends.
  - **Cost:** a frame where the mouse moves onto another square; none as it moves within one. On a late Civ1 save,
    a move took 0.8 ms at the median and 1.6 ms at the 90th percentile, picking the square for the tooltip and the
    light. A frame where the camera's moved picks it once more; one where it hasn't, not at all.
- **As built, the squares a city works** (`workedSquares.ts`, `Stage#setWorked`, `MapView3D#placeWorked`):
  - **When:** while the mouse rests on a city's square, or its banner, from when its tooltip would open, 0.4 s on,
    whether or not there's a tooltip, till the hover ends as a tooltip's does (the mouse moving off, leaving the map, a
    press or a key, the camera moving, other players' moves, a menu opening). Not for a touch, nor from the keyboard,
    which can't rest on a city. A city's screen lights its own in its own view, whatever
    the mouse rests on (§2.2, #2273).
  - **Which:** the squares of the city's own (`City#tiles`) that say it works them (`Tile#workedBy`), its own square
    among them, read from the tiles rather than the city's `tilesWorked`, as each square's patch says when that
    changes, though the city's own isn't sent in an automated turn. Only the player's own cities: a rival's city has no
    squares sent, so lights none. Worked out again whenever tiles come while it's lit, as which it works, the land
    under them or the city itself may have changed, and laid again on the land as it is.
  - **How:** a band on each, as the square under the pointer has, all as one mesh (`mergedBands`), in two tones as a
    battle's square is (`litColours`): a dark navy (`0x06203d`) from its outline to a third of its width in, then a
    pale ice blue (`0xc4ecff`) at two thirds, both a little more solid than the pointer's (`WORKED_LIGHT`, 1.3), so
    the navy stands out from light land and the blue from dark land by how dark or light they are; apart from the
    pointer's warm white, a battle's red and orange and the active unit's gold ring, by more than their colour, as
    blue and orange are told apart by most who confuse reds and greens. Fainter where anything nearer hides it, as a
    battle's is.
  - **Which comes first:** a battle's light, where one's on a square it works, which drops out of the band till the
    light's gone; then the squares it works, over the pointer's band, which gives way on any of them, the city's own
    square among them.
  - **Its squares' yields:** while the mouse rests on the city, the yields' tokens stand over the squares it works and
    no others, one under a battle's light among them: what each yields that city, as the city screen shows it
    (`squareYields`, with the city's own figures where the rules have them). In its screen's own view (§2.2)
    they're the same, the squares it works and no others, changing as squares are worked and freed. Only on squares the
    player has seen: what one never seen yields isn't for the map to tell, as `y` doesn't (§11's yields), though Civ2's
    rules send a figure for it. None once the hover ends or the screen closes. The cities' banners give way only to
    `y`'s yields, so one may cover a few of the tokens: the city's own, as the hover's on it, and a neighbour's. With
    `y` on, every square's are shown, each what it yields the city on it or working it, as before.
- **As built, grid lines** (`grid.ts`):
  - **What:** a thin dark line along every square's outline, on every grid: squares, the staggered grid's diamonds and
    hexes. An option, off as it comes ("Grid lines on the 3D map"; `lines=1` on the debug page), shown or hidden at
    once as it's changed, without the map built again. `g` on the map changes the option itself
    (`gameKeys.toggleGrid`, Civilization V's key), once however long it's held, so the choice is kept and Options
    shows what the key did, its tick following where it's open; the 2D map, with no lines to draw, does nothing.
  - **How:** the land's own chunks drawn a second time with a material of their own, as each chunk's child. Each point
    is lifted `GRID.lift` (0.04, the light's) over the land, or over the sea's surface at sea, and drawn only near a
    square's edge: how far it is from the nearest edge of the square it's on comes from where it is on the ground, as
    each grid lays its squares (`edgeDistance` in TS, the same sums in GLSL, `gridGlsl`), so there's nothing to build
    and a line follows the land's mesh exactly, over hills and mountains alike. A line reaches `GRID.half` (0.012)
    either side of an edge, as dark as `GRID.opacity` (0.3). Further off, where that's thinner than 0.6 of a pixel
    either side, it's that wide and fainter instead, so it doesn't crawl. A pixel's width there is taken across the
    nearest edge from where the pixels are on the ground (`gridEdge` gives the edge's way across as well as how far
    it is), not from how fast the distance to it changes, which folds at the line and would say a line between two
    pixels has none. Where a square's under about 14 of the screen's device pixels across (taken the more foreshortened
    way, so about 20 with the view turned an eighth), it fades, gone by 6, as the lines would crowd it. A line's edge
    is ramped straight across a pixel, so however it falls between pixels it's as dark in all, and doesn't pulse as
    the view pans. None on squares never seen: only where every point round is (the chunks' `unseen`), so the line
    along the edge of what's been seen keeps its inner half at least, whichever square its points were taken from;
    the outer half's there on some sides only, and a line between two squares never seen can reach a step past the
    edge, under the cloud's soft edge, over the land seen carried on there (#1393), which may stand over the cloud.
  - **Order:** seen through and writing no depth, and pulled in front of what it lies on as the light is
    (`polygonOffset` -4, -8), so it's over fields, roads and railroads and under what stands. Drawn after the sea and
    before the light (`GRID_ORDER`, 1.2): the sea's one plane across the world, which three.js can only order by
    that, and the light's after the lines so it's over the line at a square's edge on every chunk alike, not over some
    and under others as the camera moves.
  - **Tried first:** strips laid along each square's outline like the light's band (`lay`), each square laying the
    half of each line inside it. They lay exactly, but cost about 190 ms a chunk to make, more than the land itself,
    which no frame's budget can split, and about as many triangles as the land.
  - **Cost:** nothing to make. Shown, the land's triangles are drawn twice, the second time with a short shader.
  - **Still to see:** the light's 0.04 lift and pulling forward that the lines share can put a tick of a line a pixel
    or two over a ridge's skyline, or over the foot of what stands near an edge, as the light's band can. Where the
    view's foreshortened, a line that reaches further is cut short a pixel or two before it crosses another, where the
    other's edge is nearer; it's faint there.

---

## 5. On the land: vegetation, rivers, improvements

### 5.1 Vegetation and ground cover

The model set's scatter table says what grows on each terrain:

- **forest:** a canopy of trees in stands, conifers towards the poles and broadleaf towards the equator;
- **jungle:** a dense canopy, with undergrowth;
- **swamp:** pools, reeds and dead trees;
- **grassland:** tufts and the odd bush;
- **plains:** sparse shrubs;
- **tundra:** low scrub and snow patches;
- **desert:** dunes in the relief, and rocks;
- **arctic and glacier:** ice;
- **hills:** rock and shrub;
- **mountains:** bare rock and snow, mostly from the relief and the surface.

For each kind it gives the models, a density, a size range and the slopes it allows.

How plants are placed:

- **Spacing:** points spread inside the square's outline (Poisson-disc) from the square's seed.
- **What they avoid:** roads, city lots, Wonders and improvements, so those clear their ground.
- **Drawing:** one instanced draw per model per chunk.
- **Level of detail:** full models nearby, flat cards (impostors) further out, then nothing.
- **Wind:** a gentle sway, which reduced motion turns off.
- **Wind, as built** (#1512, `packages/map-3d/wind.ts`): every plant but rocks and cactuses (`STILL_PLANTS`) leans and
  sways in one wind, blowing from the west-south-west (`WIND.towards`), so it's seen at the classic view.

  - **How far:** a point leans by the square of how far up its plant it is, none at its foot, up to a share of the
    plant's height at its top: a quarter for a plant 0.05 tall or less, a crop's, and 0.08 for a tree 0.3 tall or more,
    between them between (`WIND.small`, `WIND.large`). So a field of grain ripples visibly and a wood stirs.
  - **Gusts:** how far it leans rises and falls between 0.4 of its most and its most (`WIND.lull`), in gusts about 2.5
    apart (`WIND.apart`) that take 3.2 seconds to pass (`WIND.cycle`), rolling across the land with the wind. They're a
    whole number round a world that repeats, so they meet themselves at its seam (`windUniforms`). Each plant's a
    little out of step with its neighbours, by up to 0.3 of a cycle from a number of its own place (`WIND.ownStep`).
  - **Drawn** in the shaders of what draws plants, by one pair of uniforms the stage moves (`blow`): the overlay's
    (`overlayMaterial.ts`), for the built-in set's shapes laid in it, from each point's plant's foot, how far up it the
    point is and how tall it is (`OverlayMesh#sway`, from runs laid by `Layer#swayed`); and a set's plants' materials
    (`leanInstances`, for `plantMaterialOf` in `stage.ts`), from each copy's matrix, its foot where it stands and its
    height as drawn. Shadows don't sway: the shadow's drawn as the plant stands still, and a plant's lit from where it
    stands, leaning only where it's drawn, so it finds that shadow.
  - **Reduced motion:** the plants lean as they do at the wind's start, and stay so.
  - **Cost:** a few dozen instructions more a point of what's laid and of a set's plants. Where plants that sway are in
    sight, as the land was last drawn (each copy's bounds against the view), and the camera's as near as units idle
    (`IDLE_DISTANCE`, 12), the map's drawn again at the idle rate, about 30 frames a second (`IDLE_FRAME`), as for a
    river flowing; further out, the sway's too small to see, so nothing's drawn for it, and the plants rest in the lean
    they'd have with less motion asked for.

- **Woods, as built:** forest, jungle and swamp grow as one canopy across their squares, as Civ1's forests run together
  (`woodsPlants` in `packages/map-3d/overlay/overlayMesh.ts`).
  - **The lattice:** trees stand at the points of a lattice laid over the whole ground, about 0.17 apart (`CANOPY`;
    0.26 for a swamp, `Growth#spacing`), each jittered about its cell. The lattice repeats exactly with the world's
    period, so it has no seam, and its spacing isn't a whole share of a square, so its points don't line up with
    squares' edges. A whole square of forest or jungle grows about 25 trees (9 before #1363).
  - **Ownership:** each point is on the square the layout says (`GroundLayout#tileAt`). So no point is planted twice,
    none is past the edge of a world that doesn't wrap, and the canopy runs right across the edge between two squares.
  - **Which woods join:** the vegetation table's `canopy` says. Forest and jungle are one woods; swamp is its own. A
    neighbour counts only where it grows its woods: not a city's lot, cleared ground (fields, a fortress, an airbase),
    or a square never seen.
  - **The fringe:** a square of woods is whole, and whole across the edge to a neighbour of the same woods. Within 0.15
    of an edge to other ground, it thins to half its trees at the edge, and its trees grow smaller there (0.9 of their
    usual size, against 1.3 where whole). So a lone square of forest is a whole wood too, and a big one's edge is
    ragged.
  - **Stability:** each point has its own numbers for whether it's planted, what grows there and how big, and keeps
    the room it would where the woods are whole. So a neighbour turning to woods only ever adds trees, roads or not,
    away from the shore: there, the land under a tree can fall below the sea with the change.
  - **Spacing:** trees keep clear of a unit's stand, what stands on their own square, its roads, and its neighbours'
    roads that cross its corners (a diagonal road beside it, where it's drawn, §5.4), but not of each other: the lattice
    keeps them apart. A crown at a square's edge can reach over a neighbour's hut or mine by a few hundredths, as a tree
    can't see what stands on its neighbour's square.
  - **The clearing** (#1363): a unit stands in a clearing in the middle of its square, as everywhere. A tree's crown
    may reach a third of its room over the clearing's edge (`CROWN_OVER`), over the stand's rim (0.2 from the middle)
    but no further in than 0.17, short of its figures. Trees within 0.12 of the clearing's edge grow smaller, down to
    0.7 of their size at it (`GLADE`, `GLADE_SIZE`), so the tallest don't wall a unit in.
  - **Undergrowth** (#1363, `Growth#undergrowth`, `undergrowthPlants`): bushes, scrub and shrubs under the trees, on a
    lattice of their own (0.13 apart in a forest, 0.11 in a jungle), with the same fringe and stability, on 0.6 of its
    points in a forest and 0.7 in a jungle: about 34 a whole square of forest and 51 of jungle. Its scrub is a low
    five-sided mound. What stands no higher than a unit's stand's top (`GROUND_COVER`, 0.03 over the ground at the
    middle, however the land under it lies) grows in the clearing too, as near the middle as 0.04 and its room
    (`COVER_CLEAR`), under the stand where a unit stands; the rest keeps clear of the stand as trees do. It's built in
    whatever set draws the trees, in the overlay's own mesh.
  - **Stands** (#1363, `Growth#stands`, `standAt` in `overlay/stands.ts`): a forest's and a jungle's trees grow in
    patches of a kind or two, as woods do, rather than every kind mixed tree by tree.
    - **Where:** each stand is round a centre on a lattice about 1.4 apart over the whole ground
      (`STAND_SPACING`), each centre jittered about its cell, repeating with the world's period. A tree is in the stand
      of its nearest centre, a little nearer or further by a number of its own (`STAND_MINGLE`), so stands' edges
      mingle rather than meeting in a line.
    - **Which:** a centre's stand is chosen by a number of its own, as often as each stand's weight at the centre's
      latitude says (`latitudeAt` on the square's place, the land's own rule, where the centre is on the world rather
      than a period round), so a stand reaching over two squares, or over the seam where the world wraps, is one
      stand, and stands change with latitude as woods do.
    - **A forest's:** pine; spruce and fir with pines, the boreal forest, weighted towards the poles; birch among pines;
      a mix of beech, oak, birch and pine; beech; and oak among beeches, weighted towards the equator. At the poles a
      forest is about four fifths firs and pines among birches; at the equator about five sixths broadleaf, oaks and
      birches. The names are the kinds': with 0 A.D.'s trees, a forest's broadleaf is its large oak, its oak the holm
      oak, and its birch its beech.
    - **A jungle's:** rainforest, broadleaf under tall trees over the canopy and a palm or two; and palms with bananas
      between them.
    - **The kinds** they bring (`PLANT_KINDS`): a fir's narrow spire, an oak's spreading crown, a birch's white trunk,
      a tropical tree's high, flat crown, and a banana's broad leaves. Each has a built-in shape as tall as its kind
      (`PLANT_HEIGHT`) and reaching no further round than its room, and a base kind (`PLANT_BASE`): a set with no
      model for a kind draws its base's (`plantModelOf` on the land), so a set with pines and no firs draws pines for
      both rather than the built-in set's shapes among its own.
    - **Stability:** a stand comes from where things are on the world, so a neighbour turning to woods still only adds
      trees.
  - **The shore:** trees stand on dry land; a swamp's reeds stand in the shallows too, and its lily pads float on its
    pools (§4.4).
  - **Cost** (#1363): a whole square of forest at the middle latitudes is about 975 triangles with the built-in shapes
    and 3,060 with 0 A.D.'s trees, against 210 and 630 before; of jungle, about 1,180 and 5,040, against 220 and
    1,280. Laying one takes 0.1–0.3 ms. A set's trees are thinned far off (below); the undergrowth, in the overlay's
    mesh, isn't.
- **A set's trees** (#1335): where a set of models draws a kind of plant (`names.plant`, §10), each of that kind is laid
  as where it stands, how tall, its turn and (since #1363) its rank for thinning (the overlay's `plants`, by the
  model), not as the built-in set's shapes, and drawn as the set's model.
  - **Which:** of several sets, the earliest the page names draws a kind, as with units. A kind on a terrain of its own
    (`Jungle:broadleaf`) is drawn with its own model before the kind's, but only where no earlier set draws the kind.
    Once all a set's models have been tried, if any draws a plant, every chunk's overlay is laid again
    (`Land#growWith`), nearest the camera first: once a set, not once a model.
  - **Size:** as tall as the built-in set's shape of its kind would be (`PLANT_HEIGHT`, times its size), by the model's
    height over its origin, where it meets the ground; its roots may reach below. Not at the set's scale, which is its
    units'.
  - **Room** (#1363): each keeps the room its model takes, as far as the model reaches round its origin for each of its
    height (measured by the stage, given to the land with the models, `Land#growWith`), at the height it's drawn
    (`roomOf`), rather than the built-in set's shape's: so a fir drawn with a set's pine keeps the pine's spread at a
    fir's height, clear of the clearing and the roads as the built-in shapes are.
  - **Drawing:** a chunk's plants of each model are one instanced draw call for each of its parts at each copy of the
    world, their matrices one buffer every copy shares, and how far they reach worked out once. Since #1363, they're
    ordered by a rank laid with each (`ditherRank` in `overlay/thinning.ts`, the overlay's sixth number for a plant):
    a 4 by 4 dither over the cells of the lattice it stands on, and within that a fraction of its own; a plant not on
    a lattice, scattered about its square, takes a fraction from the square's seed. Where a lattice's cells round the
    world aren't a whole number of fours, the dither slips at the world's seam, so a line of trees there is kept in
    pairs once they're thinned. As the view
    draws, a chunk's copy whose nearest tree is deep enough into the view (along the way the camera looks) that a tree
    0.3 tall there would stand under 8 of the page's pixels (`PLANTS_FULL_PIXELS`) draws fewer of them, the first few
    by rank, an even scatter: as many to the screen's area as at 8 pixels, never under a fifth (`plantsKept`), the
    same share for each of a model's parts. At the default view, the furthest ground it shows is about 32 deep, so on
    a view 640 pixels tall or more all of its woods are drawn; only a camera drawn well out, or looking low to the
    horizon, thins them. The isometric view looks lower: at the default distance it's whole from about 1,260 pixels
    tall, and on a view 900 tall its top edge keeps about half. Every copy's let go of together, when the chunk's laid
    again or the copies drawn change, as they share the buffer. Leaves are cut out where their texture's under half
    solid, drawn from both sides, and cast shadows cut out as they are (three.js makes the shadow's material from the
    leaves'). They're clipped past a pole the view's stopped at, as the rest of the overlay is.
  - **The shipped trees:** civ-clone/models-0ad's, from 0 A.D.: a pine (`conifer`, 58 triangles), a fir (`fir`, 64,
    0 A.D.'s fir sapling), a large oak (`broadleaf`, 129), a holm oak (`oak`, 236), a beech drawn as the map's birch
    (`birch`, 82), a teak (`Jungle:broadleaf`, 124), a tropical tree (`tropical`, 144), a date palm (`palm`, 208), a
    banana (`banana`, 242) and a dead tree (`deadTree`, 199), since civ-clone/models-0ad#9 (#1363). A forest of them
    costs more than the built-in set's shapes: about 3,060 triangles a whole square at the middle latitudes, against
    975 (the cost, above), and a jungle about 5,040.
  - **The shipped crops** (§5.4): civ-clone/models-0ad's too, since civ-clone/models-0ad#15: wheat, barley and millet
    (crossed cards of stalks, 12 triangles each, reaching 1.35 of their heights round them), rice shoots (24), a small
    leafy bush for vegetables (8), a hedge for a vine row (8), and an olive (119) and an apple (145) for groves and
    orchards; a date grove's palms are its date palm.

### 5.2 Specials and huts

- **Specials:** a special (Fish, Coal, Wheat…) gets a small model on its square. It's looked up as `Terrain:Special`,
  the same key the tilesets use [verified: `names.special` in `packages/tileset-civ2/civ2.json`].
  - **As built** (#1335, made by code until a hosted set brings models): big enough to be seen at play's zoom, each
    takes up to 0.2 of room (`SPECIAL_ROOMS`) 0.85 of the way from the square's middle to its edge, clear of the unit's
    stand and inside the square but for 0.03 (`EDGE_REACH`), so in one of its corners where there's room: nothing on a
    neighbouring square keeps clear of it. Its place is sought a little nearer in too, where a hex's corners have the
    most room. Where there's less (roads, walls, a hex's shallower corners), it takes the most there is, down to 0.1,
    and is drawn smaller to fit, by its own reach (`SPECIAL_REACH`), never bigger than its own size (logs a little
    bigger). What isn't a beast or logs keeps its height as it's drawn narrower, so it's never lower than it was.
    Keeping to its square keeps it off the sea's floor past a shore; and as a guard, nothing on land stands deeper than
    the sea's floor begins beside land (`inTheSea`), though it may stand on land just under the water's level, as a
    low swamp's is at the shore. Inside a fortress's walls, where nothing has room, it takes the spot with the most, as
    before.
  - **Beasts** (`overlay/beasts.ts`) are made of plain shapes as units are, each a little larger than life, beside
    units drawn twice life: horses with manes, tails and hooves, oxen (buffalo) with a hump and horns, deer (game, and
    caribou on the tundra) with antlers, foxes (furs) with a bushy tail, an elephant (ivory) with its trunk and tusks,
    seals lying with their heads up, and pheasants. A herd stands side by side, each a little ahead or behind and turned
    a little its own way, as big as its room allows, by each beast's reach as its parts are turned (`beastReach`); one
    whose place is in the sea isn't drawn. Horses are a bay, a chestnut and a grey (`coats`), so a herd shows
    on the plains' tan.
  - **Apart** (`spreadBeasts`, chosen on 2026-11-30): a special's several beasts or fish each stand on their own round
    the square, not shoulder to shoulder in one corner. Each square groups them its own way, by its seed (`spreadPlan`,
    `SPREAD_GROUPS`, 2026-12-18), so a wide stretch of them doesn't look alike: in one to three groups, each its own way
    round and from 0.75 to 1.2 of 0.72 of the way out (`SPREAD_OUT`; the middle's kept for a unit's stand; a beast's
    range scaled to end at 0.72, as only its middle's sure to be on the land), each of a group a little apart round and
    nearer or further. Each is where its plan asks, or where there's no room there the first place with room on round
    from it, as far out or a little nearer or further, else 0.72 out, clear of what's there as a special's room is, a
    beast on the land and a fish in the sea, all of its room and drift (#1935), each turned its own way. A fish with no
    room anywhere is left out; the rest still laid. Each is as big as it'd be in its herd in the most room a special
    takes, or a little smaller where there's less (down to 0.7 of it). Where there isn't room for them all apart (a
    small square, a strip of land, inside a fortress), what they took is given back and they're laid together as above.
    A lone fish is drawn by its own length, not its shoal's ring.
  - **The rest:** Civ1's shield on grassland (and Civ2's resources) is a stack of six logs, their cut ends pale; ores,
    crops and turf are piles and clumps round a point (peat stacks of cut turves, dark and lighter by turns); a shoal of
    fish swims round where its fish can't be laid apart, one in three leaping (and as many apart); a whale spouts; an
    oasis's palms lean out round its pool.
  - **The debug page** lays out every special, one to a square, with `specials=1` (plan 2.1).
  - **A set's specials** (`names.special`, §10): where a set of models draws a special, it's laid with the set's
    models, as a set's trees are, and none of the built-in set's shapes with them (`specialModels` in
    `overlay/overlayMesh.ts`):
    - **Which:** `Terrain:Feature` before the feature, as the built-in table looks them up. The earliest set that draws
      a feature draws it everywhere; a later set's `Tundra:Game` is drawn only where no earlier set draws `Game`
      (`drawnFirst`, as for plants). The sets that ship draw horses (three coats), bison, caribou on the tundra, foxes,
      tuna, gold, iron, silk, wine and a swamp's oil (models-realistic-cc0), and elephants, elk, seals, pheasants, blue
      whales, wheat, spice, a grassland's shield, gems, fruit, coal, an oasis's palms and oil (models-realistic-by).
    - **A herd** stands as the built-in set's does, apart or together, as many beasts, each the next of the special's
      models in the order its set names them, spaced by the biggest model's reach: as big as its room allows, and no
      longer than the built-in set's beast at its biggest, so a herd is as big beside the rest as it was.
    - **The rest** lie round a ring as the built-in set's pieces do, each as long as its piece and never reaching past
      its room: a whale (0.27 at its own size, back and flukes) and fish (0.065) at the water's surface, on their
      origins (a whale's at its waterline, a fish's at its middle), the rest 0.15 long on the land, none in the sea.
      None is taller than 1.5 of its length (`SPECIAL_MODEL_TALL`, by its model's height, `SpecialModels#tall`), so a
      tall thin plant, a palm or spice's stems, stands no taller beside the rest than the built-in set's. Fewer where a
      set's model is a group itself (`SPECIAL_MODEL_COUNT`): two log piles for a grassland's shield, not six logs. An
      oasis's palms, three, stand round its pool, which the map lays, as the built-in set's.
    - **Drawn** instanced, a draw for each model's parts in each chunk at each copy of the world, never thinned far
      off as trees are. A model that can't be had leaves the built-in set's beast.
    - **Seen through the water** (#1510, `afloat.ts`): a set's model that draws only fish or whales (`afloatSpecials`)
      is drawn after the sea (`AFLOAT_ORDER`, between it and the grid's lines), so it doesn't hide it, as it did all but
      a whale's back: what's of it under the surface fades with depth to 0.4 of it by 0.08 down (`AFLOAT`,
      `afloatSeen`), and is tinted towards the shallows' colour by up to 0.55 (`afloatTint`), as though seen through the
      water: the sea's, or a lake's as much as the water there is a lake's, read from the water's texture as the river's
      water reads it (`AfloatLakes`, #1532), and as the lake's surface is drawn, its shallows' (`RIVER_WATER.shallow`)
      at its shore and its depths' (`RIVER_WATER.deep`) from `LAKE.deep` down. A copy of each of its materials does it,
      with a program of its own, by where each point of each copy is as it's posed; and its rigged copy's materials,
      idling, likewise. A double-sided model's drawn in two passes, its back faces then its front, each keeping less
      (`afloatPassSeen`, about 0.23 at its deepest), so a closed hull's as seen as a one-sided model's one pass at every
      depth; a single sheet, a fin or a fluke, is drawn in only one, so a little fainter. Which it is is read as its
      materials are copied, as three.js turns a copy's side to each pass's, and the two have programs of their own. The
      built-in set's whale is as it was: drawn with the rest of what's laid on the land, half of it over the water
      already.
    - **A shoal's splashes** (`SHOAL_SPLASH`): fish are small at play's zoom, too small to find even drawn over the
      sea, so a shoal, the built-in set's or a set's, is marked on the water: a flat white splash under each fish
      that leaps, as long as it, and two drops beside it on the shoal's side, but for a fish on its own, apart
      (`spreadBeasts`) or a shoal of one, which has no shoal's side; none over a fish that swims, which, still, read
      as a mistake.
      Just over the water's surface, so the sea, drawn after, doesn't cover them; white on the water, they find a
      shoal from afar, and reach no further than the room its fish take.
    - **Idling:** a beast whose model has a rigged copy with an idle clip (`rigged` in the manifest) idles near the
      camera, as units do (§10, its fifth part): drawn with its rigged copy in its model's place, from the
      start of its clip, where it stands as its model does, so it doesn't jump as it swaps.
    - **Leaping:** every third fish leaps clear of the water as the built-in set's does, as its leap has it when it
      swims (`leapLaid`, about 0.033 over the surface, its front (its +z) raised about 0.59 radians): a plant laid
      with how far its front's raised (`PLANT_NUMBERS`, the seventh number, none for the rest), turned about the
      vertical and then raised about its own across (`plantMatrix`).
    - **Swimming** (#1510, `swimming.ts`): a set's fish swim near the camera, as units idle (`idleSquares`), a whole
      shoal at once, by its square, with motion not reduced. Pure and by the clock, as walks are: where each is,
      `swimPose`, seconds after it began, from where it's laid, so it's exactly as laid where it begins and the swap
      doesn't show (its matrix is laid as its plant's, `plantMatrix`).
      - **Its way:** a shoal laid together mills round its middle, each along its ring as it's laid facing, drawing
        in a little now and then (`SWIM.breathe`), never further out than it's laid, so it keeps to its room. A fish
        apart swims round its own loop through where it's laid, along the way it faces (`loopCentre`): the widest of
        `SWIM.loops` that's all sea, clear of all else on its square that's taken room and of its mates' loops, of its
        lines (a city's piers) and of the unit's stand, out past the square's edge at sea where it must (`loopOf`, once
        all that's laid has taken its room). It sees only its own square, so a loop past its edge may cross a
        neighbour's. With room for none, it swims where it is: turning a little either way and drifting back and
        forth (`SWIM.wander`, `drift`). Each dips under the surface now and then (`SWIM.dip`), back at it round a leap.
      - **Its leaps:** each leaps clear of the water now and then, a smooth hump (`leapHeight`), its front raised as
        it leaves the water and lowered as it comes back, turning over through it and before and after under the
        water (`leapPitch`), faster along its way at its height (`LEAP.boost`). A shoal's fish leap as often as one
        another, each its own while into it, so none gains on another round its shoal by more than a leap takes it.
        One laid leaping is laid `LEAP.laid` into its leap, and swims on from there.
      - **Its splash and foam:** while it swims, its splash's taken away (its points in the overlay, which reports
        where they are, `SWIMMER_NUMBERS`, are drawn as one, and put back as they were when it stops; a chunk gets its
        own copy of its points the first time a splash is taken away from it, as the land keeps what it laid, to give
        again as it was). Behind each, at
        the surface, a trail of foam, a small wake (`SWIM_FOAM`, `wakeShape`), its own way a moment ago; and where it
        leaves the water and comes back, a ring spreading, widening and fading away (`SWIM_RING`). All of them one wake at the
        sea's surface, laid again each frame. No state: each is where its way was then, each fish's start worked out
        once.
      - **Drawn:** its model's matrices are posed each frame, and what's drawn of a chunk with swimming fish reaches
        further than they're laid (`SWIM_REACH`), so none's left out at the screen's edge. One that stops is laid as
        it was at once: by then the camera's drawn back or away from it.
- **Huts:** a goody hut is drawn as the ruins of something old, so it's seen at play's zoom among what grows there
  (#1513). What it is in the rules doesn't change, only how it's drawn (`ruin` in `overlayMesh.ts`).
  - **Where:** it claims the most room it can of `RUIN_ROOMS` (0.2, 0.17, 0.14, 0.11 or 0.08 from its middle), as far
    out as a special stands, where that's most room: towards a corner, clear of the unit's stand, the square's roads
    and its rivers' channels, and out of the water where it can be. Every piece of it is inside that room, drawn to
    fit, so a ruin crowded by roads is smaller: 0.11 or 0.08 with roads every way. On the square and staggered grids,
    an open square gives it 0.2, about a third of the square across; a hex's corners are nearer, so 0.17 there. What
    grows there, a farm's crops and a city's houses keep clear of it, as they do of a special.
  - **On a slope:** each block, the tower's stub, the columns and the fallen drums reach down to the lowest of the
    ground under them, so none hangs over a slope; paving lies only where the ground under a slab is gentle.
  - **What:** an L of broken walls, lower as they go from their corner, with gaps; a round tower's stub at their
    corner; a row of columns before them, broken off, some fallen with their drums lying beside them; paving, some of
    it gone; and rubble. Pale stone, so it stands out against grass, sand and snow. Each turned and broken by the
    square's seed, so no two are alike. It's built by code; a set's model can replace it later.
  - **Overgrown:** moss along its tops and ivy down its walls, a tree beside its middle and what grows low about its
    stones, each as its terrain grows (`RUIN_GROWTH`, through the set's plants): no moss or ivy in a desert, and no
    tree where none would grow.
  - **A glow** (`glow.ts`), to catch the eye while it's yet to be found: a soft pool of warm gold light on the land
    round the ruin, reaching 2.4 times as far as the ruin's room (`RUIN_GLOW`), 0.035 over the land, over the fields,
    roads and rivers' water laid on it, brightest at its middle and thinning to nothing at its edge. It's laid in the
    overlay as smog is (`Layer#haze`, into `OverlayMesh#glow`, smooth rather than in wisps), and drawn adding its light
    to the land and what's on it (`glowMaterial`, additive, writing no depth), so the ruin's stones and what grows round
    it stand in it rather than being hidden. Over 3.6 seconds (`GLOW.cycle`) it slowly brightens and fades, from 0.18 of
    its light to half of it at its brightest, by the wind's uniforms (`glowPhase`, set by `blow`), so its square's chunk
    is drawn again while it's in sight, as one with plants that sway is. Where less motion's asked for, or the camera's
    drawn back past where plants sway, it shines steadily at 0.35 of its light, so it's still seen. In the distance it
    fades into the haze with the land, rather than taking the haze's colour, which added would brighten it. It goes with
    the hut, when the hut's entered.

### 5.3 Rivers

- **Where they come from:** a river terrain (Civ1's `River`) or a river on the square (Civ2's).
- **Course:** a spline runs from each river square to each edge-neighbour with a river, and to the sea. Edge-neighbours
  come from the topology, so a river follows square edges on the square grid and hex sides on the hex grid.
- **On the land:** the spline cuts a channel into the relief, and carries a water ribbon that flows downhill.
- **As built** (first part, `terrain/rivers.ts`, `terrain/relief.ts`):
  - **Where:** a square has a river if its terrain is `River` (Civ1) or it has the `River` feature (Civ2), and it's
    been seen (`ReliefSource#riverAt`). It joins each neighbour seen across an edge (`ReliefSource#edgeNeighbours`)
    with a river, and each that's water with a mouth, of those it keeps (`terrain/joins.ts`, #1903): each network of
    river squares is joined as a tree, from one mouth, into the sea where it meets it, or else into a lake, at the
    square by it that makes the longest river, and on from there, each square to the neighbour most straight on from
    the way the river came, so a clump is a few long rivers, not a ring round each sliver of land with a mouth into
    every square of sea beside it; and joined once to each other lake it meets. With neither, it's a pond (below), where every square beside it's
    been seen and nothing's built on it (`ReliefSource#builtAt`: a city, hidden or not, its fields, a fort, a mine, a
    goody hut); or a pool, where one hasn't, as the river may go on into it, so a pond doesn't turn into a river as the
    world's found, or where something's built, which would otherwise stand in the water. A special stays beside a
    pond, if smaller, as Civ1 puts a shield on half its rivers. Built on or cleared, any river square is read again
    as changed, as joined as a tree a square with rivers either side can be where one rises (a spring, #1590). No Wonder stands in a pond: its square's taken, so one that
    prefers a river finds another; the land's read again before Wonders are, and a pond's in what they're worked out
    again for (`Land#printOf`). A square never seen joins nothing.
  - **Bends** (#1906): each course knows how sharply it bends at each point (`Course#bends`, `bendsOf`). It's wider
    round a sharp bend, by up to `WIDEN.bend` of its width, and wider or narrower as its own, by up to `WIDEN.wobble`,
    most halfway and not at all at its ends, so courses meeting at a square's middle are as wide as each other; a
    mouth and a pool aren't. Routes beside it keep off it as far as `MOST_WIDENED` wide (`overlay/banks.ts`). On the
    inside of a sharp bend, its bank's sand rather than wet mud (`SAND`, `cutBy`'s third value): pale, and the ground's
    sand surface, from its water out as far as `SAND.out` the sharper it bends.
  - **Ponds** (#1509): a river on its own is a pond round its square's middle (`POND`, `pondShore`): its shore about
    0.3 out, lobed two, three and four times round its own way, as much as 0.22 of that either way, never nearer than
    a pool's. Its land's cut to its bed as far out as its shore is each way round, and its bed and bank past that, as a
    river's; its level's under the lowest land round its real shore. Where the land round it falls more than
    `POND.drop` (0.08) across, it's drawn in (`POND.shrinks`, to 0.6 of it at most) so it isn't cut into the hillside as a quarry. A unit
    stands in it as in a river, and a road crosses it on a bridge to the middle. Its square's laid even with nothing
    else on it (`SquareOverlay#pond`). Round its shore, reeds and bulrushes (`bulrush`, reeds with brown heads, a set's
    reeds where it has none of its own) in clumps, from its shallows to its wet ground, with gaps; and one to three
    ducks on its water (`POND_LIFE`), still. Each clear of its lines, and out of the unit's stand (`STAND_REACH`, 0.2),
    nearer the middle than the rest keep, as they're at its water's edge and on its water; a pond drawn in on a slope
    may have room for no ducks. A duck's the built-in set's look (a body, a head, a beak), or, where a set draws one
    (`names.pond.duck`, §10, `PondModel`), its model, as long as the built-in set's, `POND_LIFE.dip` (0.002) under the
    water's surface, as it's cut flat at its waterline and open underneath there.
  - **Course:** a curve from one square's middle to the other's, made once, by the end that comes first down the world,
    and listed under every square it reaches into, at every copy of the world, as a range's ridges are. A mouth opens
    out like a trumpet (#1509, `FLARE`, `mouthWidthAt`): from its start, wider and wider by the square of how far it's
    come, to `MOUTH` (4.5) times `RIVER_WIDTH` at the coast, halfway, however wide the river coming to it, so its
    channel's cut into the coast as an estuary; and past it, under the sea, where its water's not drawn, back to the
    river's width by seven eighths of the way, so its
    channel's end cuts no further into the land past the sea than a river's (a one-square sea's far shore). On the iso
    and hex grids, it's wider at the coast than the edge its square shares with the sea (about 0.58 on hexes), so it
    cuts into the coast either side too, as an estuary would, but only within its widest, bed and bank of its way into
    the sea (#1528).
  - **Through a square, one curve** (#1497): each course leaves each end the way the river goes through that square,
    as roads' halves do (`leavingWay` in `ways.ts`, which `routeLeaving` shares): the square's ways (to each river and
    each sea beside it, across an edge) are paired, the most nearly opposite first, where they turn no more than a
    right angle, and each pair's courses leave its middle back to back, swayed a seeded way by as much as 0.35 radians
    (`RIVER_SWAY`), but no more than keeps each within 50° of the line to its neighbour (`RIVER_TURN`). A way left over
    leaves halfway between its own way and the nearer way through, so a river joining another merges in as a fork does.
    A source, a mouth's sea end, and a way left over with no way through near enough its own to merge into, leave along
    the line. So a river round a corner sweeps round it, and a long straight one wanders from side to side, with no kink
    at any square's middle.
  - **Its shape:** along the line between its ends evenly, so each point falls on that line as far along it as it is
    along the curve (which `chordAlong` leans on, so the land has no step); and across it, a quintic that's nothing at
    both ends, leaving the first and coming to the last at their slopes (`courseFrom`'s `start` and `end`), straight
    at both (`leaveAt`), so where two courses meet at a square's middle the river bends no more there than along
    either (#1572); and a seeded bow, flat at both ends, up to `MEANDER` (0.1) at its middle, cut down as far as keeps
    it from curving tighter than `RIVER_RADIUS` (0.25), wider than a route along its bank keeps from it, so its bank
    rarely folds back round the inside of a bend (where how it leaves its ends alone curves it tighter, `onBank` cuts
    across the fold). So it's no further off the line than five-sixteenths of its length times the tangent of
    `RIVER_TURN`, and `MEANDER` more (`bendOf`): what the land round it is looked at for. A course that's turned as a
    river comes or goes beside either end is made again, and its land looked at again.
  - **Level:** what its channel's cut under. At each point along it, under the lowest of the land round it as it would
    be with no rivers (seen and dry, at it, at its bed's edge and at its bank's top, every quarter of a piece along
    both pieces beside it, to three quarters of the way to the points either side), by `MARGIN`, or less near the
    sea's level, so land over the sea keeps its river over it (`underLand`). So the water drawn between two points, a
    mix of their levels, is under the land all along it (#1572). A mouth's, from two points before the coast to the
    coast, looks only halfway to the points either side, so its level doesn't come down to the sea's a point early from
    the low land at the coast. At each end, the same for every course from that square, so they meet at one level at its
    middle. A mouth's comes down to the sea's at the coast, and on under it. Away from a square's middle, each course
    is at its own level, so one falling faster than another where they meet (a mouth to the sea, say) can cut the land
    beside the other's channel lower than the other's level: the water lies on the land as it's drawn, not at the
    level.
  - **Width** (#1572, `RIVER_WIDTHS`, `riverWidthOf`): by how many river squares drain through its square, itself and
    every one upstream (`drainageOf` in `terrain/flow.ts`, below): 0.055 either side from 1, 0.068 from 2, 0.08 from 4,
    0.095 from 7 and 0.11 from 12. So it's narrow near its source and wider downstream, and wider below where another
    joins it. In steps rather than by every square, so a square seen far upstream changes a river's width, and so its
    channel, only where it crosses one. Each course runs from the width at its first end to the width at its last, so
    every course meeting at a square's middle is as wide there, and a smaller one joining a bigger widens into it. A
    network that meets neither the sea nor a lake in what's been seen is 0.055 all along, as where it goes is unknown.
    On the debug page's worlds, rivers are short, up to about 8 squares draining; a long one on a real map widens more.
    Courses reach at least as far, and are listed under at least as many squares, as they did at 0.08, so what keeps
    off a river (a route along its bank) is told of it at least as far off.
  - **Springs** (#1590, #2275, `SPRING`, `Course#spring`): where a river rises, its water narrows to its end over its
    last three points (`TAPER`), as at any end nothing else meets (`Course#lone`), rather than ending round, and the
    ground round it's damp. Relief says where (`refresh`), once it knows which way every
    course flows: at a square only one course meets, which flows away from it; on a river that meets the sea or a lake
    somewhere, as one that meets neither only drains to its lowest square for want of knowing where it goes; with every
    square beside it seen, so it isn't a river running on into the unknown and its spring doesn't come and go as the
    tiles round it are found (it does come once its river's mouth is); and with nothing built on it, as a pond's. The
    channel's cut as it is along the rest of the river. When a river's tile is built on or cleared, its rivers are
    looked at again, and only one whose spring, or pond, comes or goes then counts as changed.
  - **Channel:** across its water and `FLOOR` (0.18, about the land's mesh's diagonal) past it, or past 0.08 where
    it's narrower (`bedWidthOf`), so a narrow river's channel is cut as it always was, the land is cut flat to its bed,
    so no triangle under its water rises over it, wherever the mesh's points fall. Its bank rises back to the land over
    `BANK` (0.14), and is wet, darker, from the water to halfway up, fading out as the land comes down the last 0.0002
    to the sea's level, so it's not where the sea's drawn, in a mouth or on the sea's floor under it.
  - **Bed and the sea:** where its level's over the sea's, its bed is `DEPTH` (0.004) under it, or nearer, but over the
    sea's, so the sea's surface never shows inland. At the sea's level its bed is too, and under it, further under,
    so where a river comes down to the sea, the sea is its water. The bed's continuous through all of these, and its
    level and width are taken by where a point falls along the course's line, which changes smoothly, so the land
    has no step.
  - **Changes:** every course is made again when any terrain's changed, and each that's changed, or come or gone, says
    the squares it reaches into, so their chunks are built again (`ReliefMap#refresh`). A river feature that comes or
    goes counts as a change.
  - **Water** (second part, `terrain/ribbons.ts`): a strip along each course, as wide as its water, each section in two
    either side of its middle, with a disc at each end where it joins others (a fan of 12 triangles round its middle),
    so bends and junctions are round; a pool's a disc, and a pond's out to its shore, a fan of pieces round its middle,
    each convex, as its shore's lobed. So it has a point down its middle, where it's deepest (its look, below). It's
    laid on the land as the chunk's mesh draws it, `RIVER_LIFT` (0.004) over it: its triangles are cut along the land's
    cells and their diagonals (`lay`), so each piece lies over one of the land's triangles, and both are flat there, so
    the water's exactly its lift over the land everywhere, however creased the land is, as it is where courses cut each
    other's banks over hills and mountains. So it's never under the land, nor left standing over it. A river's never
    under the sea's level, where the sea's surface is. Only where its level's over the sea's, and on to where it meets
    it. A mouth's runs on down its channel to a point past its last over the sea's level, never lifted to the sea's, and
    past where its level last comes down to the sea's (`leavesForSea`) never over its level where that's under it, so
    where a level dips under the sea's and comes back over it, as it can where the land round it does (none does on the
    debug page's worlds), the dip's the river's, its bed cut only to the sea's level (`cutBy`) and its water lifted over
    that, rather than the sea's surface showing through mid-river (#1528), where the land along it stays over the
    sea's level (it isn't raised where it's under it): so
    wherever the land or its level goes under the sea's surface, so does its water, and its material draws none of it
    wherever the sea's surface is drawn: by the texture that surface is drawn by (§4.4), so where that and the land's
    points disagree on where the coast is, no more than a sliver of land's left showing between them. There, it's by the
    land under its water, and by the sea where the line of sight through it meets the sea's surface, as that's what's
    seen in its place (straight under it, its bed showed past its end as a dark line across the mouth, seen from out at
    sea); as each point of it carries it (`RibbonMesh#land`), not by its water's own height, lifted over
    the land and held at the sea's level, which past a gently shelving coast stood over the sea's surface for up to a
    cell of the land (#1542); and where the texture's filtering reads under the sea's level in a cell whose land's drawn
    over it, its water's still drawn (`riverHidden`). So it stops at the coast, whichever way the coast runs across it,
    rather than lying on the sea as a wedge with straight edges. Each course's is carried by the chunk its first end's
    in (`carriedBy`, worked out the same way for every chunk, so one carries it even on a chunk's border), relative to
    its corner as the land's points are, laid on that chunk's points and, past its edge, on the next chunk's as they'll
    be, and drawn with the land at each copy of the world: one more draw call a chunk with a river. With the view
    stopped at the poles, it's clipped at them as the overlays are (a course across the poles has water only on the far
    edge's side for now: #1379). It's white where it breaks (the fifth part, below), and a little in front of the land
    under it (`polygonOffset`, `riverMaterial.ts`). It flows (its flow, below).
  - **Its look** (#1509, `riverMaterial.ts`): drawn more as the sea's water is, still opaque.
    - **By its depth:** each point of its water has a `deep`, from 0 at its bank to 1 down its middle, by how far it is
      from its course's middle over how wide its water is there; a pool's and a pond's from their middle out to their
      edge or shore (`deepAt`). A course's water alone falls away round its end, where the next course's carries on, so
      each point's as deep as the deepest course reaching it there (`waterOf`, within `WATER_REACH` of each course's
      square's middle: a unit, to its neighbour's, and a mouth's water's half-width past it): each chunk lays its water
      with every course within reach of it, at each copy of the world near it, across and, where the world wraps over
      its poles, down. So where courses meet and their strips and discs overlap, they're as deep as each other, by where
      a point is alone, as their foam is. Its water's lighter at its banks, where its bed shows (`RIVER_WATER.shallow`),
      darkening to its colour down its middle (`RIVER_WATER.deep`), darker and greener than the sea, as a river carries
      silt, from three quarters of the way in.
    - **The sky in it:** as in the sea, `RIVER_WATER.sky` (0.12) of it seen from straight over it, and up to
      `RIVER_WATER.skyLow` (0.5) more at a low angle (Fresnel), but none where it breaks white. The sun's glint is its
      material's, lit as the land is, but for as much of a mouth's water as is the sea's, which is drawn as the sea is:
      in the sea's colour and the sky, unlit, with the sea's own glint (`GLINT`), from the sea's own sun (`Water#sun`,
      which `follow` moves), so the two meet in a low sun without a seam (#1525).
    - **At a mouth:** each point has a `toSea`, from 0 to 1, only in a mouth's water, out to its banks, so a river
      beside one keeps its own colour: none at its start, where the river it carries on from meets it, to all of it
      where its level first comes down to the sea's (or at the coast, where it hasn't by then), smoothly along it
      (`toSeaAt`, `meetsSea`), so however low it starts (Civ1's about a hundredth over the sea's) it meets the river
      above it without a step (all of it, if it starts at the sea's level or under). By how far along it is rather than
      by its level as it's cut, which steps down where the land beside it dips, so it never jumps (#1572). Its water
      takes the sea's colour at its shore (`SHALLOW` in `water.ts`), with the sky, so the two meet without a seam; or at
      a lake, its own banks' colour, as a lake's shallows are, as much as the water there is a lake's, read from the
      texture the sea's surface reads (§4.4). Not by height alone, which took ponds and rivers on low land for the sea,
      nor from a fixed height over the sea's, which started Civ1's mouths most of the way to the sea's colour. Its banks
      keep the river's own shallows' colour down a mouth, so its flared sides meet the land as a river's do anywhere,
      rather than the sea's colour cut sharp against the grass, until the land under them is within
      `RIVER_WATER.seaBanks` (0.006) of the sea's level, where they take the sea's, so the river's end at the coast
      meets the sea's colour. And near where the sea's surface is drawn, all of any river's water takes the sea's colour
      as the land under it comes down to the sea's level, from `RIVER_WATER.coast` (0.012) over it, however much it's
      the sea's by its level: its channel's bed comes down to the sea's level well before its level does, so a river
      used to meet the sea's surface still in its own colour, 25 to 50 levels from it (#1542). How near is read from the
      same texture, in two rings round it, `RIVER_WATER.near` (0.3) and half that off, each place as much as it's under
      the sea's level, up to `RIVER_WATER.under` (0.005), so the colour changes without a step: not by the land alone,
      as a river's bed inland can be nearly as low.
  - **Keeping clear** (third part, `overlayMesh.ts`): what's laid on a square keeps clear of the channels of the rivers
    through it (`ReliefMap#coursesAt`, each placed at the square's copy of the world, as `Land` gives them its overlay),
    out to their flat beds' edges (their water's width and `FLOOR`), as it keeps clear of its roads: what grows there,
    woods' trees, its specials, a mine, a hut and a farm's buildings (each through `Layer#clearance`), and the houses
    of a city beside it that have spread onto it (`SuburbClear#channels`). Where there's room nowhere, each takes the
    place with the most, which can take it a little into a channel's bed, though not, where I've looked, its water. A
    field's rows stop short of a channel either side, where its round ends and the band between them cross the row
    (`channelAcross`, met at five lines down it). A city's lot is left alone: its plaza and buildings stand over the
    river, as the 2D map's city covers its square.
  - **Bridges** (fourth part, `overlayMesh.ts`): roads, railroads and an airbase's runway cross a river's water on a
    bridge, and a city's plaza and streets lie on the same deck over it.
    - **The deck:** where each is over the water, it's laid on a deck `BRIDGE.clearance` (0.008) over the water's
      surface, flat across the water and `BRIDGE.past` (0.03) either side, then falling to the land as steeply as
      `BRIDGE.slope` (0.35), never under the land (`Layer#deckAt`).
    - **Its height:** the water's surface is taken from the river's level, where a point falls along its course, as
      its channel's cut takes it (`riverNear`, from `ReliefMap#coursesAt`, which gives each course's levels with its
      points). So the deck's height is the same at a point from either square, and two squares' roads, railroads and a
      city's streets meet at one height at the edge between them, on a bridge or not. Where no river's near, a square's
      laid as it was. Each point on a deck is worked out once for its square, as strips' triangles share their corners.
    - **Its walls:** along a road's, railroad's, runway's or apron's edges, wherever the edge itself is on the deck
      (not only its middle: a runway's far edge needn't be), from the land or the river's bed to `BRIDGE.parapet`
      (0.012) over it: stone for a road, iron girders for a railroad, concrete for a runway and its apron. They stand
      on its edges as its ribbon lays them, so they follow its bends and end where it does. A road through the square,
      its halves turning no more than about 70° at its middle, has its walls as one, mitred there. Elsewhere they open
      where the square's other roads and railroads join or a road or railroad on its own lies, and where an airbase's
      runway or apron crosses (so roads' and railroads' walls are laid last, once the apron's laid); and a runway's and
      its apron's open for each other: no corner of a wall stands on one. Lengths shorter than 0.06 are left out, so a
      road just reaching over the water at a junction has none. A railroad's girders stand on its ballast's deck. Each
      wall's inner face starts `BRIDGE.under` (0.005) under the deck, as its route is laid less finely than its walls
      where its deck bends. Straight, evenly sloped lengths are one face. A city's streets have no walls.
    - **Causeways** (#1581): a swamp's pools keep off a square's middle but not off the middle of its edges, where
      its roads leave it. So where there can be a pool (`ReliefMap#poolsAt`: on a `pools` terrain, seen, not built on,
      no nearer a square of water than pools keep off, `POOLS.kept`; given to what's laid as
      `OverlayPlace#poolsAt`), what's laid on a deck is never lower than `CAUSEWAY.level`
      (0.003): just over a pool's water, meeting the land at its shore with no step, the higher of it and a bridge's
      deck where a river's there too. A bridge's walls stand along it where the land's under the water (`walledAt`),
      from the pool's bed, not where it's only a little over low, dry land. A square with pools on it or beside it is
      laid as finely as one with a river (`STEP`), as its deck isn't flat between the land's points. The land isn't
      changed, so building a road moves no pool. By the sea, a lake or a harbour nothing's changed: no pool can be
      that near water, so a swamp's road through a corner by the sea dips under it as any other does.
    - **Where they meet** (#1541, `overlay/banks.ts`): a road or railroad keeps off a river's water and crosses it
      only where it has to.
      - _Along a river:_ where a river links two squares, the route between them keeps to one of its banks, `BANK_ROOM`
        (0.22) off its middle all the way. That's past where a deck's ramp still stands over the land beside the water
        (0.14 off on the debug page's worlds, 0.185 at most). A railroad's ballast, its edge 0.17 off, clears it too,
        but for the few decks that reach furthest. Its half follows the course's own curve (`onBank`, on a smooth curve
        through its points) to where that bank crosses the edge the squares share (`bankOf`), and leaves the square
        there going along the river. Both squares work it out from the same course, so they meet at the same point going
        the same way, across the world's seam too.
      - _Which bank:_ the left as the river flows (`RiverPath#flow`, which `ReliefMap#coursesAt` now carries; as its
        points run, where it's still), so a road along a river keeps one bank down its whole run. Where the left bank
        would cross the edge more than `BANK_CORNER` (0.1) past its end, it takes the other. A hexagon's edges are only
        0.58 long, so without that allowance a road there would switch banks wherever the river crossed an edge near its
        middle. Past an end is the square that shares the corner, on hexes (13 of 91 links on the debug page's worlds,
        up to 0.093 past): `Land` gives that square the route as it's drawn (`SquareOverlay#pastRoutes`), and its trees,
        houses and Wonder keep clear of it as of its own. Where neither fits, or the edge is only a corner, it's laid as
        it was, on the water.
      - _Where its routes meet:_ where a river runs through a square's middle, its roads and railroads meet off it, on a
        bank (`bankJunction`, carried as `SquareOverlay#junction`, as on a mountain). `Land` tries places round the
        middle on rings from 0.22 to 0.4 out, every 15° (`JUNCTION_TRIED`), keeps those a bank's width from every river
        through the square, and puts them in order: nearest the furthest of the banks its routes keep to first, and of
        those as near, nearest the middle. It takes the first from which every half beside a river gets to its bank
        keeping as far off every river through the square as a route keeps off the water (`deckClear`, 0.16 from its
        middle, a wider river's extra width further), or, where none does, the one from which fewest don't (#1554):
        before, about 1 half in 80 crossed a river's water to its bank. Each half beside a river is eased from there
        onto its bank over its first half (`bankHalf`), joining it where it's nearest of where it gets to going the way
        the bank runs on (`bankStart`), and walking the bank by its length, as round the inside of a bend it creeps
        along the course for a while, so it never doubles back (#1572). It never joins it from across its river's
        water: where getting there from the meeting place would cross it, the half has no way onto that bank from there
        (#1594). Others leave as before, towards where each way leaves the square. A way through
        leaves there as one curve, its two halves back to back along its line (`routeLeaving`), which is kept off the
        rivers the halves keep to the banks of: that line's way towards either river is taken out (`offTheRivers`), once
        for the pair, where `leavingWay` pairs them (its `adjust`), so both have the same; a way left over, merging into
        one, likewise. Where what's left would start a half back along its bank, there's no one curve: the half beside
        the river eases onto its bank its own way, and its other half leaves along the line as it was (about 1 pair in
        300 on the debug page's square grids, 1 in 50 on the staggered grid and 1 in 700 on hexagons, with up to three
        other ways at a square).
      - _Where it has to cross:_ a road across a river crosses once, on a bridge, from where its routes meet on one
        bank. Where a river's flow turns round at a square, its left bank does too, and the road crosses there. Where
        two rivers meet at a middle at a sharp angle, the bank between them may be too narrow for a place to meet,
        and the road crosses one to reach it. That's 1 in 60 routes beside a river on the debug page's square grids,
        1 in 8 on the staggered grid and 14 in 100 on hexagons, whose rivers turn as sharply as 60°, over their worlds'
        own bends and a few others.
      - _Left as they were:_ a pool's or a pond's square, whose road still crosses to its middle on a bridge; a city's
        lot and an airbase, whose routes meet at the middle (their halves still end on the bank); and a mountain's
        peak, whose own junction wins.
    - **A fortress's walls,** where a length of them is over the water, or within `BRIDGE.past` of it, at its middle
      or either end, leave a gate for it, their foot `WATER_GATE` (0.02) over its surface.
      A gate's tower by a river, over its water or within `BRIDGE.past` of it at its middle, as where a road leaves
      the way the river does, is left out (#1438), as a city's are.
    - **A unit** at a river square's middle still stands on the land, so a little lower than a road's deck there.
  - **White water** (fifth part, `foamAt` in `terrain/ribbons.ts`, `riverMaterial.ts`): where a river's water falls
    steeply, it breaks white.
    - **How white:** each point of its water has a `foam`, from 0 to 1, by how steeply the water falls there as it's
      laid, taken just either side of it (a 32nd of the land's spacing), so by the land's triangles that meet there, not
      a bank half a cell off: none under `RAPIDS.from` (0.13), all from `RAPIDS.full` (0.25), and more the steeper
      between. By the sea it's slack, however its bed tilts under it: none where it's `SLACK.to` (0.006) or less over
      the sea's level, all as steep makes it from `SLACK.from` (0.01) (#1572). Drawn between its points, a drop over one
      of the land's cells whitens the water a little above and below it too. It's by where a point is alone, so wherever
      strips and discs share a point or overlap, at bends and junctions, or two chunks draw water at one place, they're
      as white as each other. Its points and triangles are as they were.
    - **Where:** Civ1's rivers, in their valleys, are nearly flat: along them they fall no more than about 0.06, and
      their water's steepest, where a mouth comes down to the sea, up to about 0.12 along it however its course bends,
      under `RAPIDS.from`, and up to about 0.16 across its bed on some bends, where it lies a hair over the sea's level
      or under it, slack, so they don't break. Civ2's, a feature on hills and mountains, fall as steeply as 0.5 to 0.75
      in places (0.3 to 0.5 before #1391). A river's levels aren't ordered downhill yet, so where one climbs out of a
      saddle between mountains, it breaks white there too (#1388).
    - **Drawn:** the shader whitens the water where its foam's over a noise of two sizes, by where it is on the ground
      (about 22 and 66 to a unit, a whole number of them to the world's period, so it's the same at every copy of the
      world: `latticeOf`), so it breaks in patches: more of them the more it foams, and nearly all white where it's
      steepest, with flecks of water between. It's rough there, as broken water's no mirror. It's carried down the
      river as it flows (its flow, below).
    - **No falls of their own:** a river holding its upper level to the edge between its squares, then falling, barely
      sharpens its drop, as the land caps how long a level can be held, and it looks as its white water does. A fall
      would need the land itself to step, or a river's levels ordered downhill first (#1388).
  - **Its flow** (#1509, #1365): its ripples and white water carried down its course.
    - **Which way** (`terrain/flow.ts`, `flowsOf`): Civ1 and Civ2 say where a river is, but not which way it runs, so
      each river's network of squares, as its courses join them, drains to the sea where any of it meets the sea; or,
      meeting none, to a lake it meets; or, meeting neither, to its lowest square. Each course runs down from the square
      more squares from where it drains to the one fewer, and is still where its ends are as many (a divide), as a pool
      and a pond are. A mouth into the sea runs into it; one into a lake runs into it where its network has no mouth
      into the sea, and out of it where it has, as the lake drains through the river. How many squares drain through
      each (`drainageOf`, for its width, above) is worked out from the same ways, before any course is made: each square
      counts itself and every square draining into it, through every neighbour a square further from where its network
      drains, each counted once, so a river's never narrower downstream and never counts more than its network. Past
      `DRAINAGE_CAP` (64) it counts no further: as far past the 12 a river's widest from as keeps every width, and so a
      great clump of river squares, as only a made map has, costs as much as its size, not its size squared (#1589: a
      block of 60 by 60 takes about 15 ms on each update, where it took 2 to 7 s). Relief
      works the ways out again over every river whenever its rivers are made again (`ReliefMap#courses`, each course's
      `flow`, 1 along its points, -1 back along them, 0 still): a mouth seen, or a lake joined to the sea, can turn a
      river round far off, so every square a course that's turned reaches into has changed too, and its water's laid
      again. So a river can turn round as the world's found.
    - **At each point** (`waterOf`, `RibbonMesh#flow`): the way its course runs there as it flows, a unit long within a
      single course's water. Each course's way counts fully across its water and falls smoothly to nothing `FLOW_REACH`
      (0.3) past its edge, so the water flows as strongly at its banks as down its middle. Where courses meet it turns
      smoothly from one's to the other's rather than all at once, where what's carried along it would fold, and it's
      still between two running either way from a divide. Worked out with its `deep` and `toSea`, once a point, from one
      nearest point on each course.
    - **Drawn** (`riverMaterial.ts`, `FLOW`): as a flow map. Its ripples (a noise about 30 to a unit, 0.002 high) and
      its white water's noise are carried along each point's flow, 0.06 a second, for a cycle of 2 seconds, then back,
      in two layers half a cycle apart, each faded out as it's carried back. So it never stretches however a river
      bends, and it's never seen going back. It's no faster in its white water: that starts and stops within one of the
      land's cells, and carried faster there, the pattern would fold at its head. Each point's cycle is a little off its
      neighbours', by a noise 3 to a unit (`FLOW.phases`), so the river doesn't pulse all at once, yet the pattern's
      carried smoothly rather than folded, as it would be by a noise as fine as the white water's (the suite checks
      the bound). The ripples tilt the water as the light's taken, and catch more or less of the sky as they slope one
      way or the other (`FLOW.glint`), but not in its white water. The phase through a cycle is worked out on the CPU,
      where the clock's a double, so it's as smooth however long the game's run.
    - **Frames** (`MapView3D#flow`): drawn for it as for units idling (§10), only while a river that flows is near the
      camera and on the screen (`idlePoints`, its courses' squares, `Land#flowing`). Each frame for it only moves the
      water and draws. On the debug world at Delphi's mouth, on an M2 Pro, that's about 27 frames a second, each about
      2 ms of the main thread and the GPU together, from close to and drawn back to 11. With less motion asked for,
      units' moves set to off, or no frames, it's still, drawn exactly as before it flowed, and no frames are drawn for
      it.

### 5.4 Tile improvements

Each is looked up by its type name in the model set.

- **Laid flat, as built** (`Layer#flat` in `overlayMesh.ts`): roads, railroads, fields, a runway and its apron, and the
  discs where routes meet are cut along the land's cells and their diagonals (`cutAlong` in `terrain/ribbons.ts`, as
  rivers' water is), which `Land` gives them (`OverlayPlace#spacing`). So each piece lies over one of the land's
  triangles, and all of it lies exactly its lift over the land, between its points as at them, however steep the land.
  Each layer stays in its order everywhere: fields at 0.01, ditches 0.011, a special's disc 0.012, roads 0.014, an
  apron 0.015, ballast 0.016, sleepers 0.018, rails 0.02, a runway 0.022 and its markings 0.024. Cut so, it needs no
  points of its own between the land's. A strip's or a ribbon's length is one piece, cut where the land creases. A
  route that may be on a bridge's deck (anywhere on a square a river reaches into) keeps points every `STEP` (0.06),
  as a deck is curved, not flat between the land's points, as where the land's cells aren't known. On a 60 by 40 world
  with roads everywhere, railroads on every other row and irrigation, that's 4% more triangles than laid at its own
  points every 0.06 and 22% more time; on a late Civ1 save, 2% more triangles and 22% more time.

- **Road:** a strip laid on the land, from the square's middle toward neighbours that have a road.
  - **Which links (`overlay/routeLinks.ts`):** a square with a road joins every neighbour with one in the rules, so
    countryside built up with roads, as the AI's is, would be a lattice of links criss-crossing every square. Unlike the
    2D map, the 3D map draws only enough of them that every square with one is reached (`drawnLinks`, the cheapest
    first, a spanning forest), as a road network grows: a few long roads with branches, and the fields and woods between
    them whole. Each costs how far apart its squares' middles are, as a share of the nearest neighbour's (so on any grid
    a link across a corner costs more than one across an edge), a little more a seeded way. Between two squares with
    railroads, a tenth of that (`RAIL`), less than any road's, so a railroad's joined along its own links before any
    road's, and none of its squares is left with no link of its railroad's, to a railroad or a city, drawn: a railroad's
    drawn only along its links. (Links into a city come first of all, so a railroad round a city may be drawn as spurs
    into it.) On a square grid, links along a trunk (a row every third row, a column every third column, or where three
    doesn't divide the world, as many as fit three or more apart, evenly round it, so none's two apart at its seam:
    `trunkLine`) cost 0.4 of the rest (`TRUNK`), so long straight roads are drawn first and the rest branch from them;
    on other grids, whose rows don't run straight, there are none. Every link into a city's drawn: it's where roads go.
    `Land` works them out for the whole world (`#drawnLinks`), again once a square's road, railroad or city changes, and
    lays again the squares at the ends of any link drawn now and not before, or before and not now, and those beside
    them, where what's laid on them has changed: a road built or taken up may change which are drawn some way off, but
    nothing else far off is laid again. With the towns hidden, as though no city stood there. A city kept as it was
    through a battle (`keepCities`) has its square told `changed` as it's kept, so if the world's dropped it already,
    it's laid again as it's kept, with its Wonders, and its links are worked out again with it. The land's read with
    it too (`builtAt`, `quayAt`), so no pond's dug under it and its harbour stays cut till its blow falls (#1522).
    Units still move as the rules have it; between squares whose link isn't drawn, they walk straight. A road past a
    square's corner, between two of its neighbours, is kept clear of by what grows or stands on it only where that
    link's drawn (`SquareOverlay#pathLinks`).
  - **As built (`roadHalf` and `routeLeaving` in `overlayMesh.ts`, pairing ways as rivers do, `leavingWay` in
    `ways.ts`):** each half, from the middle to the edge it shares
    with the neighbour, comes to the edge along the line between the squares' middles, so it meets the neighbour's
    half, which does the same, at the same point going the same way, whatever ways the neighbour has. How it leaves the
    middle hangs on all the ways the square's roads and railroads leave it: they're paired, the most nearly opposite
    first, where they turn no more than a right angle, and each pair's halves leave the middle back to back, along the
    line from one way to the other, swayed a seeded way by as much as 0.2 radians (`ROUTE_SWAY`), so a way through the
    square is one curve, sweeping round a corner, and a long straight road meanders. A way left over leaves halfway
    between its own way and the nearer way through, merging into it as a fork does; with no way through it could merge
    into, it bows a seeded way, as far as 9% of its length from the straight line (`ROAD_BOW`). Two ways sharper than a
    right angle aren't paired, so there's no hairpin. It stays on its own square, and what stands there keeps clear of
    it along its bend. Beside a river linking the squares, it keeps to the river's bank instead, and comes to the edge
    along the river (§5.3, _Where they meet_).
  - **Round a mountain's peak** (#1383, `overlay/junctions.ts`): a square's roads and railroads meet at its middle, but
    where that's on a mountain's peak, beside it. `Land` tries the middle and places round it, on rings 0.1, 0.18 and
    0.26 out, 12 round each (`JUNCTION_RINGS`, `JUNCTION_ANGLES`), and takes the one whose routes, straight to where
    each leaves the square, cross the lowest ground at their highest, a little in favour of the shorter
    (`JUNCTION_LENGTH`); but the middle unless that ground's lower by 0.06 at least (`JUNCTION_GAIN`), so on flat land
    or a hill's low middle between its knolls they meet at the middle as ever (on about a third of hill squares, a
    route's way out crosses a knoll's flank, and they meet beside the middle, so it goes round: #1516), and a little
    change beside it doesn't move them off it (though on a peak with two flanks as low, a little change may move them
    from one to the other). Where the highest of the routes' ends isn't that much lower than the highest ground over the
    middle, no place can do better, and nothing else is tried; and a place's land is read only until it can't be taken,
    its score already no better than the best so far (#1506), which halves the search. It's worked out once for the ways
    the square's routes leave it, till the land near it changes (`Land#junctionFor`, `#junctionsReshaped`), and carried
    on its overlay (`SquareOverlay#junction`), so what's drawn and the way units walk agree. Each half starts there
    (`roadHalf`'s `junction`), which ways pair is as from the
    middle, but each pair's line is drawn from there, and each still comes to its edge along the line between the
    squares' middles; the road's and the ballast's round joints are there, and a railroad's half has as many sleepers as
    from the middle, or more or fewer, as far apart along its bend. Units still stand on the middle: they walk from it
    to where the routes meet, and on (`Land#roadPath`, from middle to middle); passing through along the road as a
    GoTo's steps come together, by where the routes meet, not up to the middle and back (`WalkPoint#junction`), at the
    height a unit stands there. Moved on late, still on its way there, it goes by there all the same: from where it is,
    as fast over the ground, its height eased to its new way's over half a step (`Walk#lifted`, as its facing is); once
    past there, up towards the middle, through the middle. Not on a city's lot, whose streets meet at its middle, nor an
    airbase. On the Zulu save's mountains with roads, whose middles are 0.58–0.84 high, the highest ground their roads
    cross is now 0.35–0.63. Tunnels, and routes along a saddle between two peaks, aren't drawn.
- **Railroad:** the same, with ballast, sleepers and rails following its bends: the ballast and each rail ribbons along
  its half, five sleepers evenly along it, square to it. Where a square has both, the railroad takes the ways it joins
  from the road; the two bend as one, as the pairing takes both's ways.
- **Irrigation and Farmland:** fields laid over the square, with ditches running from water. Farmland is denser.

  - **As built, its plots** (`overlay/plots.ts`, #1512): a square's fields are a patchwork of a few plots, not one
    block of rows the same on every square.
    - **Their angle** (`fieldAngle`): on flat land, one of 12 over a half turn (`FIELD.angles`), chosen for the patch
      the square's in, on the crops' lattice (`standAt`, by a number of the patch's own, so it doesn't follow its
      crop): squares in one patch lie at one angle. On a slope, along its contours, so a hillside's rows run across it:
      from the land rising 0.15 for a unit across (`FIELD.slopeFrom`) to 0.4 (`FIELD.slopeTo`), between the two, the
      way it rises from its heights 0.15 either side of the middle.
    - **Their reach** (`reachOf`): 0.9 of the way from the square's middle to each edge of its outline
      (`FIELD.reach`), but to within half a margin of an edge with fields across it (`SquareOverlay#fields`, its
      neighbours irrigated or farmland, not a city's or a Wonder's square), so the two squares' fields meet there with
      a margin between, as two plots do, rather than each standing in its own square of grass. A Wonder's square lists
      none, as none lists it. The neighbour across an edge is the one whose middle is the edge's mirror of this
      square's, on any grid. A neighbour's fields given or taken change the square's overlay, so it's laid again.
    - **The plots** (`plotsOf`): in a frame turned to that angle, bands across it, each about 0.42 across
      (`FIELD.plot`), each split along it as often, 0.045 apart (`FIELD.margin`), so the grass shows between them as
      field margins. The bands and the cuts along them are one grid across the whole world at that angle, each edge
      moved a seeded way by up to a quarter of a plot, cell by cell (`cellFraction`, by the angle and the cell), so
      neighbours at the same angle (a patch's squares on flat land) lay the same grid: their ditches line up, and a plot
      cut by the edge between them is the same plot on both sides, turned one way and, where both are irrigated alike,
      at one stage with its rows lined up across the margin. Only there, across an edge with a neighbour's fields like
      its own (`SquareOverlay#alike`: as irrigated, or farmland, on the same terrain) sown with the same crop, at the
      same angle (`sameGrid`, worked out from the neighbour's middle with `fieldAngle`), and not across the world's
      seam, where the neighbour lays its grid from its own copy of the world (`OverlayPlace#home`), is a plot cut
      (#1551): one across at least 0.12 (`FIELD.smallest`) of the middle 0.9 of that edge of the outline, with as much
      inside the fields on either side of it beside that middle, is its whole cell, as both squares agree (both try
      every cell crossing the edge, even one outside their own reach), laid alike either side so it's as wide across the
      edge on both, at one stage (it's never the plot made ripe, below, which only one side would do), its rows running
      on to the edge (`seamReach`) and the neighbour's on from there, with no margin between, as its ditches do: cut by
      the reach's other edges too, near the joined edge's ends, as the neighbour's edges there may differ. Every other
      is shrunk inside the reach, its corner past each edge cut off square as leaves it biggest, so one only clipped by
      the joined edge is shrunk on the side with more of it and left out on the other, rather than left a sliver. One
      left narrower than `FIELD.smallest` is left out, but for the biggest where none's as wide, so the square has
      fields. The fields' edge is ragged, whole plots rather than ones cut in half, and they cover less of the square
      than they did: on flat land about 57% of an isolated square's area rather than 79%. A ditch runs only as far as
      there are plots on both sides. Its rows run along the frame, or now and then (two in five) across it, but only
      along it where the land's as steep as `FIELD.slopeTo`. Its rows are about as far apart as four across the biggest
      square inside the outline (six on farmland), up to a quarter more rather than squeezing in another, filling it,
      each 0.8 of that wide. Each row's ends are cut to the reach (`spanAcross`, `clipTo`), or for a plot cut across a
      joined edge, to the edge; its plants stand only where it's wholly inside (`spanInside`), so a cut plot's carry on
      into the neighbour's half with no gap.
    - **Their stages** (`STAGES`): by their cell, on irrigated land 30% young, their rows greener (`youngOf`) and
      their plants 0.6 of their size, as far apart, and 15% fallow, bare earth (`FALLOW`) with nothing sown; farmland,
      worked harder, is never fallow. Its ripe plots are laid first; where none of their plants stands bigger than a
      shoot (none's ripe, or their rows are too short for one, or roads and buildings leave them no room), the plot
      where the most would is made ripe (`ripened`, counted without sowing), so a square always shows its crop
      standing.
    - **Ditches:** along each margin between bands with room for a band either side inside the reach, as far as the
      fields reach, 0.016 wide, and none between rows. Each winds along its margin (`swayAt` in `overlay/ditches.ts`, by
      up to 0.012, between the plots either side), by where it is on the fields' grid, so it carries on across an edge;
      goes round a building in its way (`ditchWays`), up to 0.14 off its line, the rows there giving way to it, or where
      it can't, stops either side of it; runs on into a river that crosses it; and narrows to its end where it runs out
      among the plots. They're water, drawn as the rivers' is (`Layer#waterways`, into
      `OverlayMesh#water`, drawn with `riverMaterial.ts`): mitred where they bend, deepest down their middles and
      shallow at their banks, `LIFT.ditch` over the land, flowing at 0.3 of a river's speed (`DITCH_FLOW`), each piece
      away from where its water comes from, and the one the feeder meets either way from where it meets it. They're
      laid as one, as deep where two meet as the deeper, so there's no seam where the feeder runs in (#1548).
    - **Their feeder** (`feederOf`): a channel 0.024 wide, flowing at half a river's speed (`FEEDER`), from the water
      the fields are irrigated from to the nearest ditch (or the nearest of the reach's edge, where there's no ditch):
      one curve (`sweep`) that sets off straight from the water and turns into the ditch along it, the way most of it
      runs. From a river through the square, from inside its water (0.8 of the way to its bank, or a pond's shore, that
      way), where a point of its course on the square itself comes nearest them; or else from the sea beside it
      (`SquareOverlay#watered`, its neighbours that are sea), from 0.9 of the way to that neighbour's middle, cut back
      to where the land's 0.03 under the sea's level (`FEEDER.under`): it comes down onto the land as that comes down to
      the sea's level, taking the sea's colour, and runs on under the sea's water, fading out there (`RIVER_WATER.fade`,
      drawn by its pixels' samples, `alphaToCoverage`) by a third of the way to where it's hidden, so there's no gap
      between them, and no line of it seen through the clear shallows. Where a building's in its way it turns the other
      way along the ditch, less strongly, sets off to one side, or goes straight across to it; none where none of those
      is clear. The rows give way to it, as to a river. None where there's no water beside the square: a river only on a
      neighbouring square (its course reaching in), or fields watered only by an irrigated neighbour, aren't fed yet.
    - **Their texture** (`overlayMaterial.ts`, `fieldTexture` in `terrain/surfaces.ts`): a plot's rows are textured
      along them, over their colour, as the land's surfaces are over its: 24 furrows across every 0.5
      (`FIELD_FURROWS`, `FIELD_TILE`), lit by their bumps; streaks along the rows, about 0.125 long and four times
      longer than across, where it was worked unevenly; and patches about 0.25 across, lusher and thinner. Each of a
      row's points carries which way its rows run (`OverlayMesh#grain`, from the runs `Layer#grained` notes), none for
      anything else laid, which the overlay's shader draws plain. It's laid in its chunk's own co-ordinates, the same
      at every copy of the world, shifted by where the chunk's corner is in it (`OverlayMesh#grainShift`,
      `grainShiftOf`, within a tile so it stays exact), so a plot that runs on across the edge between two chunks
      runs on in its texture too.
  - **As built, its crops** (`overlay/crops.ts`): a field's sown with a crop that suits its land and its latitude, so
    fields vary across the map as woods do, rather than being the same green strips everywhere.

    - **Which:** each terrain's crops (`CROP_TABLE`), each with a weight at the equator and at the poles, as woods'
      stands have theirs, a weight below none at one end growing the crop only on the other side of where it crosses
      none. Crops grow in patches about a square or two across, on woods' stands' lattice (`standAt`), each
      patch's crop chosen by its weight at the patch's latitude, so a square's crop comes from where it is on the world:
      the same whatever its neighbours, and the same laid again.

      | Terrain                    | Its crops                                                                                                |
      | -------------------------- | -------------------------------------------------------------------------------------------------------- |
      | Grassland                  | rice in the tropics, wheat towards the poles, and an apple orchard now and then                          |
      | Plains                     | millet in the heat, wheat, barley in the cold                                                            |
      | Desert                     | a grove of date palms, and vegetables                                                                    |
      | Hills                      | rice terraces in the tropics, olives where it's warm, vines where it's temperate, apples where it's cool |
      | River (Civ1's)             | rice where it's warm, vegetables where it's not                                                          |
      | Tundra (Civ2 irrigates it) | barley                                                                                                   |
      | Any other                  | grassland's                                                                                              |

    - **Its rows:** each row's strip is its crop's colour (`CROPS`: gold wheat, pale barley, olive millet, green rice
      and vegetables, grass under trees), so it shows however few of its plants are drawn. Its plants stand on it
      (`sow`, in its plot's frame): on a jittered grid their `spacing` of their heights apart along the row and across
      it, as many across as fit, each turned its own way but a vine row's, along the row; 0.9 to 1.1 of their usual
      size (a date grove's palms 0.85 of a wild palm's).
      - **Clear of what's there:** they're laid along the pieces of the row left clear of houses, a farm's buildings, a
        Wonder and rivers (`rowAround`, their footprints and channels turned into the plot's frame, so a footprint's box
        there, square with the rows, is what's kept clear of), each far enough in from a piece's ends that it reaches no
        further than it (its room, `roomOf`: as far as a set's model reaches, or the built-in set's shape), and none
        bigger than its row has room for across. Each needs room clear of the square's roads and railroads, what's
        claimed its place before the farm (a special, a hut, a mine; the rows keep clear of the farm's buildings) and
        its rivers' channels, as anything standing on a square does (`Layer#hasRoom`); where it hasn't, it's half its
        size if that has room (`SOWN_EDGE`), as a field's edge is. None stands under water, and on a shore the row's
        strip stops where the land along its middle goes under the sea's level (`ashore`, #1540), so no row lies under
        the shallows (but on a square whose middle is under it, whose rows are all that shows it's irrigated); its
        ditches, water themselves, are hidden there as a river's water is (§5.3).
      - **The unit's stand:** a crop keeps its room 0.17 from the square's middle (`SOWN_STAND`): into the stand's
        outer ring (`STAND_REACH`, 0.2), but not over its figures, as near as woods' tallest trees' crowns reach.
        Nearer, only shoots lower than the stand grow (`SHOOTS`, 0.025 tall), as woods' ground cover does, and no
        orchard's or grove's trees. With the woods' wider clearing (`STAND_CLEAR`, 0.22), a diamond's or a hex's
        smaller fields (`inner` about 0.35) would be about half shoots; as it is, about a quarter (the overlay's tests
        check it's under 30%).
      - **Walks:** on a Wonder's square, an orchard's or a grove's trees keep clear of the ways units walk off it into
        the cities beside it (`WALKWAY`) and to the squares round it (`WALK_ROOM`), as the Wonder does. Field crops,
        low as they are, and trees elsewhere don't, as woods' trees don't.
    - **Farmland** is sown with two crops in turn, six rows: its crop and a companion that grows where it does, mostly
      gold with green (wheat, barley and date palms with vegetables, millet, vines and olives with wheat, apples with
      barley, rice with vegetables), so it's told from irrigation at a glance as the 2D map's striped farmland is.
    - **Drawn** as plants are (§5.1): each crop is a kind of plant (`PLANT_KINDS`: `wheat`, `barley`, `millet`, `rice`,
      `vegetables`, `vines`, `olive`, `apple`, and `palm` for date groves), as tall as `PLANT_HEIGHT` says, drawn with
      a set's model where it has one (`names.plant`), thinned far off as its trees are, or the built-in set's shape: a
      tuft of grain or rice (five triangles), a low leafy head, a mound of vine, or a small tree. A set with no olive or
      apple of its own draws its broadleaf for them (`PLANT_BASE`). They sway in the wind as all plants do (§5.1), a
      crop leaning further for its height than a tree, so a field ripples.
    - **Cost:** a field's or farmland's crops are at most 400 triangles with the built-in set's shapes, about 95 to
      310, and at most 60 of a set's plants, about 10 to 43 (the overlay's tests check every terrain at three latitudes).
      A set's crops are thinned far off as its trees are, by how tall a tree stands on the screen (`PLANT_TALL`), so,
      being lower, they're thinned later than they might be.

  - **As built, its farm** (#1335): where no city's houses have spread onto the square, a farm's buildings stand among
    its fields, square with their rows (turned to the fields' angle, `fieldAngle`, along them or across them, #1540): a
    farmhouse (its walls and roof their own colours, so a city's houses are told from it), a red barn with a gabled
    roof, and haystacks, or on farmland a silo. They take the room left inside the square (`FARM_ROOMS`, 0.13 down to
    0.08) and are drawn to fit, and the fields' rows keep clear of them, as of a city's houses. Like a city's houses,
    they stand out of the water, all the room they take, where a river or the shore dips the land below it. Where
    nowhere they might stand is dry (a one-square island, or a river or the shore on every side), there's no farm, only
    fields. The farmhouse's and the barn's walls run from the lowest of the ground under them to their height over the
    highest; the haystacks and the silo reach down to the lowest of the ground round their rims.

- **Mine:** a shaft head and spoil heaps on hills; a cut on mountains.
  - **As built** (#1335): on a mountain, a tunnel's dark mouth in its frame, posts and a lintel, dug into the rock
    behind it: a wedge in the mountain's colour, its face upright behind the mouth and over the lintel, sloping back
    into the ground, so seen from behind it's a rise in the slope. A fan of spoil is tipped below it, with a cart. It
    faces the way the land falls the most from behind its mouth to where its spoil's tipped, of 32 ways round, so a
    ridge or a saddle nearby doesn't turn it up the slope (in a hollow, the way it rises least, and out from the
    square's middle where it's about flat). Elsewhere, a headframe over the shaft, four legs leaning in, braced, its
    wheel at the top, an engine house with its chimney behind it, its walls as a house's, spoil heaps and a cart. Each
    part reaches down into the ground at its lowest, so none hangs over a slope. It takes the room left inside the
    square, as a special does (`MINE_ROOMS`, 0.15 down to 0.1), and is drawn to fit.
- **Fortress and Airbase:** a model on the square.
  - **As built, a fortress** (#1335): stone walls round the square's middle, 0.62 of its radius out (the lines what
    else stands there keeps clear of), clear of the unit's stand. Each wall is laid in lengths that step with the
    ground, from the lowest under each to 0.05 over the highest, with merlons along its outer edge. A round tower under
    a slate roof stands at each corner. Wherever a road or railroad leaves through a wall there's a gate, flanked by two
    square towers, as wide as the road, or the railroad's ballast, across the wall at the angle it crosses, with room
    for the towers' depth and a little more; or, where none does, one in the south wall (towards the camera at its
    starting heading). Where a road leaves through a corner, both walls are open there, as far as the gate that opened
    it reaches, with no tower; a gate's tower that would stand in a corner's tower isn't drawn, nor one by a river
    (#1438).
  - **As built, an airbase** (#1335): a runway across the square south of its middle, marked with a dashed line down
    its middle, its edges, and bars across each end; a hangar under a vaulted roof, its doors facing the runway, an
    apron of tarmac between, over any road it crosses and under a railroad; and a control tower, a shaft with its glass
    cab. The runway and its markings lie over a railroad that crosses them: each kind laid over the land has a lift of
    its own (`LIFT`), so none lies in another's plane. The hangar and the tower each claim the most room there is for
    them inside the square, as a special does, off the runway (what stands there keeps its room clear of the line down
    its middle); the tower, and what's claimed after, off the apron too. Their walls stand on the ground.
  - **The debug page** lays out fortresses, airbases, mines and farms, some with roads, with `improvements=1`; and on
    Civ1's River squares with rivers through them, a road and a railroad across one, a road along one, a fortress and
    an airbase on one. Then Civ2's River on hills, falling from mountains to grassland, white where it's steepest, a
    road across it. Last, swamps: a road and a railroad out of one every way, through more swamp, over their pools.
- **Pollution and fallout:** smog, a low, sooty brown haze over the square (#1335), darker than open land and rock,
  so it shows over mountains (forest, jungle and swamp are about as dark, and it's told from them by its hue):
  see-through, so the land and what's on it show through, thickest at its
  middle and thinning to nothing at its edges, reaching a little past the square's so polluted neighbours' join
  (`SMOG_REACH`, 1.4 times its radius), with wisps over it, higher and thinner. Draped over the land, as what's laid
  on it is, 0.07 to 0.16 over it, about a figure's height, so it hangs round units on the square, its spokes no
  further apart than its rings so it follows a slope. Past the shore it carries on over the water, riding its surface
  rather than the sea's floor. It's a mesh of its own in each chunk's overlay (`Layer#haze`, the overlay's `haze`),
  each point as solid as it says, drawn from both sides in one pass with one material, unlit, writing no depth, so its
  layers don't hide each other. It's drawn after the sea and before the cloud (`SMOG_ORDER`, 1.5, between the sea's 1
  and the cloud's 2, all in `water.ts`): the sea is one see-through plane across the world, which three.js can only
  order by that, and drawn before it, smog over the land with the sea behind it would be painted over, cut along the
  shore. On high land the smog can be over the cloud's plane, which is still drawn after it, as it's under it on low
  land, which is more often. Dithering it (`alphaHash`, as fading units are) would need no order, but a soft haze,
  mostly faint, would be grainy and shimmer as the camera moves. It doesn't drift: that would
  need frames drawn all the time, as idling does. Fallout, when a rule sends it, can take the same haze, darker.

### 5.5 Landmarks' names

A map's landmarks (a river, a range, a plain, a sea: docs/plugin-design.md, Landmarks) have their names written along
them on the ground (`landmarkNames.ts`), as a map's annotations are, not standing over it.

- **Where:** the 2D map's own sums place the line and each letter (`@civ-clone/ui-client/lib/landmarkLabels`), over
  the tiles' middles as the ground's layout has them, so both maps put a name in the same place. A name keeps clear of
  cities and of the other names where it can, and is laid again the other way along once the camera has come to rest
  somewhere it would read upside down from.
- **Lying on the land:** each letter is a piece of the ground, turned as the line runs under it and laid on the land
  as a border's band is (`lay`), cut along the land's cells, and on the sea's surface over the sea. It's drawn after
  the borders and before the tile lit under the pointer (`NAME_ORDER`), and again at half strength where something
  nearer hides it (`NAME_THROUGH`), so a forest's name reads over its trees.
- **Raised over rough land:** letters draped over a range of mountains are stretched down every slope and can't be
  read. So where the land under half a name's letters stands more than `NAMES.rough` of a tile (0.45) over the
  lowest land under it (`reliefUnder` reads round each letter, and `NameRelief.most` is the middle one's highest),
  the name is raised off it: every letter a flat piece at one height, still along the range's line as seen from
  above. A water's name is never raised, a river's is a water's, and a plain's lies on the land as before, though a
  letter or two of it are by a mountain's flank.
  - **How high** (`NAMES.ridge`, `raisedTo`): 0.6 of the way from the lowest land under the name to the highest,
    about where the range's ridges are, so the name lies among the peaks and the tallest stand through it (it shows at
    half strength over them). At the highest peak's height it read cleanly from above, but from a low camera it
    floated beside and behind the range it names.
  - **Kept as it was:** what a name found under it is kept with it (`LaidName.relief`) and used when it's laid again
    for a camera's turn or a city founded by it, so it doesn't change between raised and lying, or in height, as the
    camera moves. It's placed as far clear as it was placed then, too (`LaidName.apart`), so it's laid by the rule
    it was first laid by. It's read again only when the land under the landmark moves or other tiles of it are seen
    (`#namesReshaped`), not when a new city moves the name along its landmark: it keeps its height there. Nothing
    is read as a frame is drawn.
  - **Clear of cities and other names:** seen from the side, a raised name is drawn that much further up the screen
    than where it is on the ground. So it keeps further clear of cities and the other names, and they of it, by how
    high it is over the lowest land under it (`NAMES.clear`, `keptClearOf`), in plan, where there is room.
  - **Never over what stands on the map:** a name in the air could otherwise hide a unit or a city behind or under
    it. Every solid part of a unit marks where it's seen in the stencil (`overNames`, `OVER_NAMES`), and a raised
    name, with its half-strength copy, isn't drawn there (`notOverMarkers`), wherever the unit stands. Units are
    drawn after the land and what's laid on it (`MODEL_ORDER`), so one hidden by a hill or a tree marks nothing
    there. A
    city's buildings are laid with the land, which doesn't mark, so each city marks about the room its buildings
    take instead, with a part of which nothing is drawn (`MarkerKit#cityRoom`, `CITY_ROOM`): its middle isn't
    under a name, though the outermost houses of a large one, and a Wonder beside it, can be. The room is left
    out with the units' models where they'd be too small to see (`modelSeen`), so far off a letter can cross a
    city (#2523). Flags, labels and
    banners are drawn over everything as before. The land still hides a raised name as it does any other. This
    takes a stencil with the map's depth (`stencil: true`), and no more drawing: one more batch of instances for
    all the cities' rooms.
- **Clicks** are found from the land and the units (§9.2), never from what's drawn of a name, so a click on a letter
  goes to the tile behind it.

---

## 6. Units

### 6.1 The model set's entry for a unit type

```json
"Phalanx": {
  "model": "infantry/hoplite",
  "formation": { "count": 3, "spacing": 0.12 },
  "scale": 1,
  "domain": "land",
  "clips": { "idle": "Idle", "move": "Walk", "attack": "Stab", "defend": "Block", "die": "Death", "fortify": "Brace", "work": "Dig" },
  "colourMask": true
}
```

- **`domain`:**
  - `land` stands on the ground;
  - `sea` floats at the sea's height and rocks with the waves;
  - `air` flies at a height and sways.
- **`colourMask`:** the owner's colours are painted into the model's masked parts (a tunic, a sail, a flag).
- **Missing clips** fall back to `idle`.
- **Missing models:** a unit type with no model uses the built-in set's model for its domain. If the built-in set has
  no model for the type either, a plain marker with its symbol stands in, so a unit is never missing from the map.

### 6.2 Where a unit stands

- **Anywhere:** a unit has a position anywhere on the ground, not a slot on a square. It's placed on the square's
  middle when standing still, and anywhere along its path when moving.
- **Stacks:** a stack shows its defender, the unit with the best defence, as the 2D map does (D5). The flag over it
  carries the count.
- **In a city:** a unit stands at the city's edge, on its own side (the side it came in from), not inside the
  buildings.
- **Facing:** a unit faces the way it last moved.
- **Height:** it stands on the land's height at its feet. Its stand's flat, so on a peak or a steep slope it stands on
  the highest of the land under it (`markers/standHeight.ts`: the land's points under it, and its rim all round,
  where it crosses the land's creases too), never sunk into it, and no higher. A walk through a square's middle
  passes at that height too (`WalkPoint#middleLift`). At sea, a ship has no stand, so it rides the water at the
  middle. Since mountains rose (#1391), a stand on a mountain perches on its summit, its rim off the land on the
  steep side; and a unit in a city, which stands in front of the middle, is still at the middle's height, so it can
  sink into a slope there; and the active unit's ring and a fortified unit's wall, a little wider than the stand,
  can dip into a steep side (#1397).
- **Size:** twice life size (`UNIT_SCALE`), as a tabletop game's figures are, so units read at a glance beside the
  cities and land, which are drawn life size. Their stands, and a fortified unit's wall, stay as they are, so a squad
  or a vehicle may reach past its stand, as a counter on a table does. A set says its models' sizes against each
  other: 0 A.D.'s riders and chariot are drawn at three-quarters of its scale, so a horse doesn't tower over a tank.
  Options has the size of the 3D map's units, from half to half as big again, for a player who'd rather have them read
  from further away. (Life size until 2026-11-21, when I tried twice life size in a game and kept it.)
- **Aircraft:** an aircraft flies over its stand, wherever it is: the built-in set's are drawn so, and one drawn with
  a model flies as high, its underside `AIRBORNE_LIFT` times its size over the stand (`MarkerKit.modelFigures`).
- **Squads:** a squad's figures spread around its position, each with a small fixed offset, so they don't line up like
  a parade.

### 6.3 What a unit shows

- **Owner:** a flag in the owner's colours on a short pole above the unit. It carries:
  - a veteran mark;
  - the number of units in its stack, when it has more than one;
  - hit points, under Civ2.
- **Fortified:** the `fortify` clip, standing behind a low wall.
- **Sentry, and orders:** a small symbol on the flag, from the interface art, as the 2D map does today.
- **Working (Settlers):** the `work` clip (not played yet: #1447).
- **The active unit:** a ring laid on the land under it. It follows the unit marker option (ring, blink or both) and the
  theme's colours [verified: `UnitMarker` and the `--ui-unit-ring` tokens, `packages/game/MapView2D.ts`].
  - As built (`MapView3D#blink`, `markers/drawMarker.ts`): the page passes the option as the 2D map reads it
    (`unitMarkerMode`: the theme's choice where the player hasn't made one, or a ring under reduced motion) and the
    theme's `--ui-unit-ring`. Both are read again every half a second, at the blink's tick, so a choice in Options or a
    new theme takes at the next tick.
  - **Ring, or both:** a ring at the unit's feet, in the theme's colour (the modern theme's gold, the classic theme's
    white), whether it's standing or walking.
  - **Blink, or both:** its figures are hidden and shown in turn every half a second, as the 2D map's blink, while its
    flag and the pointer over it stay, and its stand where it's drawn with a model (the built-in set's figures are one
    mesh with their stand). A tick that only hides or shows them draws the scene again and nothing more, in a frame
    like those for units idling (§10, its fifth part). Marked afresh, it's shown, and blinks from there. Walking, it
    doesn't blink. Hidden, its figures are still picked (§9.2, `BLINKED_OUT`), as the 2D map's blink doesn't change
    what's clicked either.
  - **On the minimap** its mark blinks in step with its figures, as the 2D map's does (#1375), so it's found there:
    placed at each tick (`#showMinimap`), and steady where it's a ring alone, or the units are hidden (`t`).
  - **The pointer** over it, in the theme's colour, is drawn however it's marked, so it's found at any distance.
- **Drawn together** (#1424, `markers/badges.ts`): what stands over units and cities, a unit's flag, label and bar and
  a city's name, is drawn in one draw call for all of them in sight, where each was a draw call of its own.
  - Each is still a sprite in its marker, placed, copied, walked and faded with it, but on a layer the camera doesn't
    draw (`BADGE_LAYER`).
  - As each frame's drawn, the stage gathers those shown and draws each as an instance of one quad, as three.js draws a
    sprite: the same size on the screen, over all, in the haze. They're in the order three.js would sort them, far
    before near, and a marker's in the order they're made.
  - The labels' pictures are copied into one atlas, each with its edges drawn round it, so it's drawn as its own picture
    was. Flags and bars are drawn from a white block in it.
  - It's copied afresh with only the labels drawn when one doesn't fit, or when it holds many that aren't drawn any
    more. It's grown when they still don't fit, or when they'd take most of it, up to 4,096 px tall: 400 to 600 city
    names. Past that it holds as many as fit, and isn't copied afresh again until the labels drawn change. A label it
    can't hold is drawn as a sprite of its own, as they all were, but under the rest.
  - The pointer over the unit awaiting orders stays a sprite of its own, drawn after them all.
  - On a late game (a Civ2 save at turn 271, on a 52 × 130 map), it draws in one call what took 302 a frame for each
    copy of the world drawn. At the closest zoom a frame drops from 463 calls to 162, and at the default from 1,491
    to 888.
- **Drawn as instances** (#1204, `markers/instances.ts`): a unit's figures, stand, wall and the ring at its feet are
  drawn as instances (a city's walls were too, a ring round its buildings, till they were laid with the land, §7.3). All
  those of the same shape in the same material are one draw call, as the camera sees them and again for the sun's
  shadows.
  - Each is still a mesh in its marker, but on a layer the camera doesn't draw (`MARKER_LAYER`). As each frame's drawn,
    the stage gathers those shown, with the badges, in one walk.
  - It keeps those the camera sees, or that cast a shadow the sun's shadow map covers, and fills a batch for each
    shape, material and way of casting shadows. A batch is bounded round its instances for three.js to cull it by.
  - Figures playing a clip are skinned, each posed its own way, so they're drawn as they were. So is a mesh whose
    material is see-through, or more than one: it's put back on the camera's layer.
  - A marker fading has materials of its own, so it's a batch of its own.
  - A batch with none drawn in it is hidden, and kept for three seconds before it's let go of, so a unit blinking out
    and in doesn't make one afresh each time.
  - Picking a unit still finds its meshes: the picker looks on every layer.
  - On that late game, at the default view a frame drops from 235 calls to 137, and looking low (30°) at the same
    distance from 441 to 291. Each mesh kept is drawn in both passes now, so triangles rise a little: 1.36M to 1.38M,
    and 2.59M to 2.63M.
- **Hidden units:** `t` hides units and cities, as it does on the 2D map, so the land shows as it is: the unit awaiting
  orders and its ring too (#1375), which doesn't blink, walk or fade while it's hidden, and is back, ringed or blinking
  as before, once they're shown. The minimap marks it throughout. A city's name
  goes, and its town: its buildings and walls, on its square and round it, are laid with the land (§7.2), so every
  square with a city on it or beside it is laid again as though none stood there, its woods and fields whole (but for
  one spot, below), and its roads as they run (`Land#showTowns`). Shown again, by `t` or for a unit to give orders to,
  they're laid again with the town. Each chunk keeps what's laid on it both ways, so after the first time, `t` takes
  them again rather than laying them: while nothing laid on them has changed, and the land hasn't changed near enough to
  move the heights they're laid on. A unit in a city still stands where it would in front of its buildings, so what
  grows on its square keeps clear of that spot too, as of the middle (`front`), and a ship there is still in port. On
  the square grid, where the spot is 0.24 from the square's edge, the trees of the square beside it can reach within
  about 0.13 of it, clear of the unit's stand. (Chosen on 2026-11-20: `t` shows the terrain.)

### 6.4 Animation

All of these are driven by map events (§8):

- **Move:**
  - the unit walks along its path to the next square;
  - the path is a curve over the land between the squares' middles, along the road where both squares have one;
  - ships sail, with a wake behind them;
  - aircraft fly an arc.
- **Attack:**
  - the attacker advances to the edge between the two squares and plays `attack`;
  - a ranged unit fires instead, with a shot or shell flying to the target;
  - the defender plays `defend`.
- **Rounds:** under rules with rounds (Civ2's hit points), the exchange plays out in beats. It doesn't play every round.
- **Defeat:** the loser plays `die` and then fades away, in a puff of smoke. The winner returns to its square, or stays
  where the rules moved it.
- **Arriving or leaving with no move:** a unit that's built, bought, unloaded, disbanded or lost fades in or out.

---

## 7. Cities

### 7.1 What a city is drawn from

- **Your own:**
  - its square and size;
  - its squares and worked squares;
  - its buildings;
  - the owner's colours.
- **A rival's:** its square, size and owner. With D9, also its `appearance` (era and landmarks). Its Wonders are a
  follow-up (D9).
- **Both:** the land around the city: terrain, rivers, roads and improvements.

### 7.2 Sprawl

- **The area** is the squares the city may build on (D8):
  - under classic rules, its own square and its neighbours, and then the squares it works;
  - under rules with territory, its own squares.
- **Never built on:**
  - water, except a Harbour's docks;
  - steep slopes: mountains;
  - Wonder sites;
  - squares where a mine, a fortress or an airbase takes the ground.
- **Fields give way:** a square of fields is built on where the town reaches it, its rows of crops stopping short of the
  houses. So a city ringed by fields, as most grown ones are, still spreads. (Chosen on 2026-11-20: in one of my saves,
  most neighbours of grown cities were irrigated, so built only on open land, most cities would have spread onto one or
  two squares, or none.)
- **Streets:**
  - the city's square holds a square or plaza;
  - main streets run from it toward each neighbouring square with a road, and toward the sea;
  - side streets fill in between, following the land.
- **Lots** line the streets. A lot holds one building.
- **How many lots are built** grows with the city's size:
  - dense at the middle, thinning outward;
  - reaching neighbouring squares at about size 4;
  - reaching the roads two out at about size 10 (as built, below: not worked squares, which a rival's aren't sent).
- **Deterministic:** everything is seeded from the city's square (#1430). The same city, at the same size and era, is
  always laid out the same, whoever holds it.
- **Growing:**
  - A city that grows keeps its buildings and adds lots.
  - A city that shrinks loses the outermost.
  - A new era rebuilds lots a few at a time, each on a seeded turn, so a city modernises gradually rather than all at
    once.
- **As built (4.1, first part: the city's own square;** `overlay/sprawl.ts`, laid with the land by `overlayMesh.ts`):
  - A city's lot is laid with the land, as its overlay (`overlayFor`'s `city`): it follows the land and casts shadows,
    and nothing else is laid there. Its marker keeps its name and size. Its walls, a ring round the buildings on the
    marker at first, are laid with it since 4.2's second part (§7.3).
  - A paved plaza at its middle, and streets from it to the edge it shares with each neighbour whose road or railroad
    comes in (where the neighbour's half arrives), and one down to its quay, to the neighbour of sea most nearly the way
    they all lie on the ground.
  - Side streets (`lanesFor`): lanes 0.026 wide, narrower than a street's 0.04, paved as the streets are. One runs
    round the middle about 0.2 out, wandering a little in and out, and up to four run out from it towards the walls,
    each bent a little to one side, between the streets: one within about 30° of a street's way is left out. Seeded
    from the city, so it has the same lanes at every size, and only the lanes out hang on its streets, so a road built
    takes away at most the lane out too near it. They go nowhere out of the city, so the walls have no gate for them,
    and a landmark standing on one takes its place.
  - Lots: one sequence seeded from the city's square, nearest the middle first: rows along each side of each street
    and lane, each lot its own seeded width along it with the room left round each between them, and behind them a
    jostled grid over the rest of the square. A city of a size has that many from the front, 5 at size 1 and 2 more
    each size, up to 30 or as many as fit, so one that grows keeps its buildings and adds the next out, and one that
    shrinks loses the outermost. About 25 fit with a street or two, up to 30, and 16 or more with one out every way.
    A road built clears a street through the lots in its way and lines it with a row, rather than laying the city out
    afresh. A row is seeded by where its street or lane starts, so it's the same however many others there are.
  - Each building's footprint, out to its roof's eaves, is inside the walls and clear of the streets, the plaza, the
    lots before it, and the stand of a unit in front of the buildings, with the ring at its feet or its bank. So the
    buildings stand round the plaza and behind the unit, which stands in the open.
  - Each lot a house: in a row beside a street or lane, set along it, its front 0.008 back from its edge, facing it,
    square to it, so the houses line it; otherwise facing the plaza. A
    storey or two, taller near the middle each six sizes, sunk to its lowest corner on a slope, roofed in a seeded
    colour of its own lot's, none the owner's.
  - A city attacked is laid as it was till the battle's blow, as its marker shows it: one that shrinks loses its outer
    houses then, and one destroyed its whole town.
  - Still to come: lanes following the land. Modernising a few lots at a time is in (#1656), and squares further out
    are the third part, below; landmarks, the palace and docks are 4.2's (§7.3).
- **As built (4.1, second part: neighbouring squares;** `suburb` in `overlay/sprawl.ts`, laid by `overlayMesh.ts`):
  - From size 4, a city's houses spill onto the squares round it. Each square lays them on its own ground, as each lays
    its own half of a road, from the city beside it (`overlayFor`'s `suburbs`: its seed, how far it's spread, and the
    way to it), so it needs to know only its neighbours, and is laid again when they change.
  - How far they reach from the city's middle grows a step each size, from 0.62 at size 4 to 1.17 at 15, then stops.
    A city that grows keeps its houses and adds the next out, as on its own square: the lots are one seeded sequence
    on each square, nearest the city first, and a size takes those within its reach.
  - Fewer are built further out: all those with room at the city's edge, about half at its furthest.
  - Lots come from a jostled grid over the square, and along each road and railroad on it, either side, facing it, so
    the houses line the roads into town. The grid's lots keep off the roadside, which is left for those. Each road's
    lots are seeded from the way it goes, so a road built another way leaves them be, but for any in its way.
  - On land a city builds on, which isn't the sea, mountains, a mine, a fortress or an airbase, or never seen, and out
    of the water where the land dips under it at the shore. Fields give way: their rows stop short of each house. The
    trees and other plants on a house's square keep clear of it (a neighbouring wood's trees, at the edge, can crowd
    it), and what was on the square first (its specials and hut) stays where it was.
  - Each house's footprint, out to its eaves, is on its own square, with room to its edge, so no two squares' houses
    meet; outside the city's walls; clear of the unit in front of each city's buildings and of one standing on the
    square, at its middle; clear of the square's roads and railroads, the roads past its corners that are drawn (§5.4),
    what's claimed its place there first, and every house before it.
  - The ways in are kept clear: from the square's middle to where units stand in front of each city beside it, as a unit
    walks it, where no road or railroad takes it (`Land#roadPath`); where one does, it's kept clear. A way in with
    neither is kept clear a unit's width either side, as far as its figures reach across its way (0.13), so a unit's
    figures walk between the houses, though its stand and ring, wider and low, still reach into the walls of the
    nearest. Roads and railroads are kept clear only to the roadside (0.055), so the houses line them closely, and a
    unit walking along one passes through those beside it, its figures through their eaves and its stand through their
    walls (#1282). (Chosen on 2026-11-20: a unit's width along the roads too cost a quarter of the houses round cities,
    and most of those lining the roads into town.) A unit walking into a city from another square can still cross a
    corner of this one, and one walking between two squares round a city, not into it, through their houses (#1282).
  - A house beside a road, railroad or way in faces it, square to it; any other faces the city. A storey, and some two.
  - Between two cities, or more, each builds on its own side of a square, nearer its own middle than the other's,
    whatever size the other is. So a city's houses there hang on that city and the square alone: it keeps them as it
    grows, whatever the others do.
  - A city attacked keeps its houses round it till the battle's blow, as it keeps its town.
- **As built (4.1, third part: two out;** `SuburbPlan#far` in `overlay/sprawl.ts`, found by `Land`):
  - From size 10, a city's houses line the roads and railroads on the squares two out from it: on a grid with
    diagonals, those two steps away by more than one way, as Civ1's city radius has them on the square grid, its
    corners left out; on a hex grid, the whole ring, as a city's radius is there. Not the squares it works, as the
    plan had it: a rival's aren't sent, so a city would look another way as it changed hands, and a city's laid the
    same whoever holds it (#1430). A road's there for anyone to see.
  - Only on a square with no city on or beside it, whose neighbours' houses stand there instead, and on land a city
    builds on, as on its neighbours' squares. Two cities of 10 or more two out each build on their own side of it; a
    smaller one two out doesn't hold a larger one's houses back from its side.
  - Only along its roads, not on a grid over it, so they read as a row of houses along the road out of town: from
    1.85 from the city's middle at size 10, over the near part of the square, a step of 0.05 further each size, to
    2.4 at 21, past its middle. That's tuned for the square grid, whose square two out has its middle 2 out; on a hex
    grid, the squares between the axes have theirs at about 1.73, so houses there reach past it from size 10. 0.7 of
    the lots there are built, more than at the edge of its neighbours' squares.
  - The squares with a road two out from a city are laid again as it changes or goes, or the towns are hidden or
    shown (`t`), as their houses hang on it, whichever chunk they're in. `Land` remembers which cities have had houses
    laid two out, so a city that goes before its own square's ever laid still takes them with it. A chunk with such
    a road on it is kept for the towns shown and hidden apart, as one with a town on or beside it is.

### 7.3 Buildings

The building kit is an era's set of building models: `ancient`, `classical`, `medieval`, `renaissance`, `industrial`,
`modern`.

- **Ancient:** huts.
- **Medieval:** timber houses.
- **Industrial:** brick terraces and works.
- **Modern:** apartment blocks, with towers near the middle that grow taller with the city's size.

How the kit is made:

- **The built-in kit** makes buildings by code, from a footprint, a number of floors, a roof type and materials.
- **A model set** can replace any building, or the whole kit, for each era. It can also give a civilization a style of
  its own, as Civ2's art does [verified: `cities.styles` in `packages/tileset-civ2/civ2.json`].
- **As built (4.2, first part: a look for each era;** `overlay/eras.ts`, laid by `overlayMesh.ts`'s `house`):
  - A city's plan carries its owner's age (`CityPlan#era`, from `city.player.era`, D9), a rival's as its stand-in
    carries it, and so does each square its houses spill onto (`SuburbPlan#era`). A new era changes the plan, so its
    squares are laid again. With no age (a world with no game), there's none, and it's laid as it always was.
  - The lots are the same in every era: the streets, where each building stands, how wide it is and which way it
    faces. Only what stands there changes. Every building's roof still reaches its lot's edges and no further, with its
    walls under its eaves.
  - Each era's buildings (`LOOKS`), their walls and roofs in colours seeded by lot, none their owner's:
    - **ancient:** huts, round daub walls under thatched cones, a storey each, lower than a house;
    - **classical:** whitewashed stone under low hipped roofs of terracotta;
    - **medieval:** timber and plaster under steep gables of slate, shingle and thatch, their gable ends to the street;
    - **renaissance:** ochre stucco under hipped roofs of tile, a little taller a storey;
    - **industrial:** brick under slate gables, a storey taller;
    - **modern:** concrete and glass blocks with flat roofs, twice as many storeys and one more, so those near the
      middle, taller as the city grows, stand over the rest; nine at the most (`TOWERS`), so a big city's middle
      doesn't tower without limit over its units, which stand in front of it (a camera turned to look across it at
      its lowest can still lose a unit behind one).
  - Each civilization builds in its own tradition (`STYLES`, by its `buildingStyle` attribute, `BuildingStyle`) until
    the industrial age, after which every city builds alike, as in Civ2. Civ1's fourteen are in the tradition Civ2
    draws them in (its city styles, RULES.TXT's @LEADERS); under Civ2's rules each tribe's city style gives it; the
    rest of the world's (the Civilizations add-on's, `ui-civilizations`) as Civ2 draws those it has (Japanese, Viking, Sioux), the others
    by where they are. Where a tradition has nothing of its own for an era, its buildings are the era's (`LOOKS`), and
    none of its houses is taller than the era's, so its landmarks still stand over them. A civilization without one (a
    mod's, say) builds as timber does. Landmarks keep to the era alone; fires in disorder and flags celebrating stand
    on the roofs as each tradition builds them:
    - **earthen** (Aztec, Babylonian, Egyptian, Mongol, Zulu; Ethiopian, Inca, Kongo, Malian, Sioux): mud brick under
      flat roofs of earth, from the ancient age to the renaissance, whitewashed and taller as the ages go on, never a
      chimney;
    - **stone** (American, Greek, Roman; Brazilian): whitewashed stucco under low terracotta through the medieval age
      as well as the classical;
    - **eastern** (Chinese, Indian; Indonesian, Japanese, Khmer): dark tiled hipped roofs over white plaster and
      red-brown timber, in the classical, medieval and renaissance ages;
    - **timber** (English, French, German, Russian; Australian, Chukchi, Viking): the eras' own, as the map has always
      drawn them.
  - Their walls' and roofs' detail (#1573, `FACADE`, drawn by `overlayMaterial.ts`'s `FACADE_GLSL`), worked out in
    the shader from where each point is on them (`OverlayMesh#facade`: how far along, how far up from the ground at its
    highest or from its eaves, the look, and its storey's height or how far apart its courses are), so it costs no
    triangles. Walls: a narrow window each storey in stone, a timber frame and narrow windows, a line at each floor and
    windows in stucco, windows in brick and plaster, bands of glass with some lit in concrete; a hut's daub stays
    plain. Roofs (`EraLook#roofStyles`, one to each of its colours): thatch, tile, slate, shingle or a concrete slab,
    in courses a seventh of the house's width apart, each tile or slate a shade of its own, darker under the eaves,
    and weathered in patches about half a roof across, which start at each house's own place along it so no two are
    alike. Each of a roof's triangles is measured along its own face (`facadeOn`): along its level edge, its eaves on
    a slope, so its courses lie level and its tiles along them; across and along a flat roof, square to its edges;
    and round a hut's cone from its front either way, so it has no seam. Walls are measured along each face from its
    corners. A farmhouse stays plain. At a distance of 5 a house is about 10 pixels across (20 on a screen of twice
    the density), so the courses and tiles fade to their average there and only the weathering and the dark under
    the eaves show; at the nearest the camera comes, 2, they're two and a half times as big, and the courses show.
    Each pattern, the weathering too, fades to its average where it's finer than a few pixels, so a far city doesn't
    shimmer and is no lighter or darker than a near one.
  - What stands on their roofs (`rooftop`, #1573), modelled rather than drawn, for its shape against the sky:
    chimneys of stone or brick, each with a dark pot, from the medieval era on (`EraLook#chimneys`), on three houses
    in four, near an end of the ridge (off the peak of a hipped roof), two to an industrial terrace's house, one at
    each end; and a box of plant on a modern block's slab. A farmhouse has none. Each chimney is two boxes, 24
    triangles, so a city of 200 houses has under 10,000 more.
  - Fires in disorder and flags celebrating stand on the roofs as each era builds them: in every era, over 8 seeds
    of the suites' cities, every city had as many as its size has.
  - Its houses come up to a new age a few at a time (`lotEraOf`), as its owner learns its advances, rather than by a
    count of turns: with their age, the page is sent how much of it and of every age before it each player knows
    (`eraShares`, from 0 to 1 each: the share of each age's advances, of every research tier folded into it, to a
    tenth), a rival's on its stand-in. Added up, they're how many ages' worth the player knows. Each house has a share
    of its own (`Lot#roof`, times 13, past its whole part); that total less its share, its whole part, is the house's
    age, by its place among them, no later than its city's. So each advance moves a house an age forward at most, the
    same houses staying changed as more follow; a house lags its owner's learning by an age at most, and a player who
    passed over much of the ages before has houses further behind their age; and coming into a new age moves no more
    houses than any other advance. Its landmarks are always in its age.
    - An advance that changes a share (to the tenth) sends its player's age and shares and their cities' squares
      again, as one into a new age does, so at most about ten times an age; one in no age (Future Technology, which
      can be repeated) sends nothing more.
    - The tenths make the steps uneven in a short age: of the ancient age's seven advances, some move a fifth of its
      houses, others a tenth; in the long ages (eleven advances or more), some move none. No step moves a house more
      than an age.
    - A rival's shares tell you how many of an age's advances they know, to a tenth of the age, about as much as their
      houses show.
    - Only Civ1's rules send shares. Under Civ2's (`peopleEra`, from key advances), there are none, and a city's houses
      all change at once, as they did before.
  - A city taken stays in its old owner's age till its battle's blow, as its town's kept till then, and is then in its
    new owner's.

Landmark buildings replace ordinary lots near the middle:

- **Your own cities:** each building the kit draws stands among its houses (a Temple, a Marketplace, a Factory with
  chimneys, a Library, a Colosseum, a Cathedral, a Granary, a University, Barracks, a Courthouse and a Bank; the rest
  can follow the same way).
  - **As built (4.2, fourth part;** `overlay/landmarks.ts`, sited by `sprawl.ts`, built by `overlayMesh.ts`'s `temple`,
    `marketplace`, `factory`, `library`, `colosseum`, `cathedral`, `granary`, `university`, `barracks`, `courthouse` and
    `bank`): the kit (`LANDMARKS`) is the Palace (below), the Temple, the Marketplace, the Factory, the Library, the
    Colosseum, the Cathedral, the Granary, the University, the Barracks, the Courthouse and the Bank, in that order. One
    on a single lot didn't read among a city's houses at the default distance, so each has a site of its own, about two
    lots across, as the palace has. Each is found room for after those before it in the kit, whether the city has them
    or not, so no building's place moves as another's built or sold, or as the capital moves. One added to the kit goes
    at the end, so those before it keep theirs.
  - Each faces the middle, as near it as there's room, and then as near its heading (`FOOTINGS`): a temple, 0.1 across
    its front by 0.08 deep, from the north-west, and a marketplace, 0.1 each way, from the east, each as far round as
    there's room; and a factory, 0.11 by 0.08, from the north, no further round than east or west, so its middle is
    never in front of the city's, beyond the units, as they're seen from the south. Its chimneys, at its back, are
    behind the middle on every grid with any streets, as the sprawl suite checks. On the square, diamond and hex grids
    every one has room at every size with any streets. A fifth larger each way, some cities on the hex grid with four
    streets or more would have no room for a factory. A street built or lost moves only those in its way and those they
    push aside (#1442, `sitesFor`): each is first found room for as though the city had no streets, and stays there
    unless a street runs through it or one before it, moved, is in its way. One that must move is found room for clear
    of those after it that no street or landmark is yet in the way of where they stood, if that's no more than 0.15
    further out (`LANDMARK_SHIFT`), or else as near the middle as there's room, clear only of those before it, and those
    after it in its way move in turn. So its sites hang on which streets it has, not the order they were built in. On
    the square grid with all twelve, one street north moves five (two are in its way), and one north-east and one
    north-west move nine (eight are in their way); every one moved before. The middle of a city is closely built, so a
    street every way still moves them all. One added to the kit, at the end, can move one a street's moved.
  - A game's plugin's building can be drawn as one of the kit, scaled (`landmarkLooks`, docs/plugin-design.md section
    7): a Shrine as a Temple 0.6 its size, say. The city's plan carries them apart from the kit's
    (`CityPlan#pluginLandmarks`, from `pluginLandmarksOf`), and they're found room for after the whole kit, whether the
    city has it or not, so no building of the kit moves for one (`pluginSitesFor`). Each is clear of every one of the
    kit and of the plugin's before it, in their names' order; where that leaves no room, clear only of the kit's the
    city has. Its footing is the one it's like, scaled each way (`footingOf`), and it's built by that one's code with
    its era's storeys scaled too.
  - A set of models may draw one with a model of its own (`names.building`, §10), the earliest such set's, in place of
    the landmark it's like: on the same site, facing as the site does, fitted to it as a Wonder's model is to its own
    (`layBoxModel`: its box's middle on the site's, as big as fits it across and deep, no taller than `WONDER_TALL`,
    1.75, of its width, its box's foot halfway between the lowest of the ground under it and the highest). The site is
    the footing of the landmark it's like, scaled by the look (`footingOf`), so the look says how big the model's
    drawn: a model whose footprint isn't the footing's shape fills the site one way and is narrower the other, and a
    tall one is narrower both ways. The look is still needed, for its footing and where it's tried first: a building
    with a model and no look isn't drawn, as the city's plan is made without knowing the sets' models. The model is
    the same in every era and for every owner, with no owner's colour, has none of the smoke a Factory's look has, and
    the city's smoke and flags keep clear of its box up to its top. With no set loaded, or none that names the
    building, it's drawn as its look, as before. Each set's laid again once it's loaded, as its Wonders are
    (`Land#growWith`).
  - A game's plugin's tile improvement can be drawn as one of the kit too (`improvementLooks`, docs/plugin-design.md
    section 7): a Holy Site as a Temple, say. Its square's overlay carries them (`SquareOverlay#pluginImprovements`,
    from `pluginImprovementsOf`) in their names' order, with the era they're built in: the first city beside the square
    whose owner's age is known, or else ancient (`IMPROVEMENT_ERA`). One that `clears` has no plants on its open ground
    and a glade in its woods, its spot and `GLADE_ROUND` (0.04) round it, with the trees growing on past that, so a
    forest with a Holy Site still looks like a forest; one that `takes` joins `UNBUILT` (`clearedBy`, `takenBy`,
    `takersOf`), and a square with one is never empty and has no pond. Each claims a spot as a mine does
    (`IMPROVEMENT_SPOT`, after the mine, a fortress, an airbase, pollution and the piers, before the specials and the
    hut), room for its scaled footing's corners, or 0.85 or 0.7 of it where there's no more and that keeps its scale 0.5
    or more, as a temple's fixed steps would leave a smaller one inside out, and is built by the kit's code on a site
    there facing the square's middle. A square with none has the overlay it always had.
  - A set of models may draw one with a model of its own (`names.improvement`, §10), the earliest such set's, in place
    of its look: on the same spot, facing the square's middle, fitted to the site its look would stand on as a Wonder's
    model is to its own (`layBoxModel`: as big as fits it across and deep, no taller than `WONDER_TALL` of its width,
    its box's foot halfway between the lowest of the ground under it and the highest). The look is still needed, for
    its room and whether it clears and takes its ground: an improvement with a model and no look isn't drawn, as the
    square's overlay is made without knowing the sets' models. Each set's laid again once it's loaded, as its Wonders
    are (`Land#growWith`).
  - The city's lots are laid as they'd be with none, and those in the way of the ones it has go, with no others in their
    place, the next lots out making up its size. With all four (measured before the Library, the Colosseum and the
    Cathedral), a city of size 14 or more has about 11 fewer houses on its square, and up to 18 fewer. Where its streets
    take most of the room, it can have as few as 4 left: a city of public buildings, its houses on the squares round it
    as they were.
  - A temple stands on a platform of pale stone, three steps up, with six columns along its front and six along its
    back, round its walls, each a storey taller than its era's smallest building, under a lintel and a low roof in its
    era's first roof colour whose gable faces the middle. An ancient one is a platform of three terraces in its era's
    walls, each a hut's storey, drawn in as it rises, with a round shrine on top under a cone.
  - A marketplace is paved over, with six stalls in two rows, each a counter under an awning a storey up, the awnings
    in six bright colours, each stall's seeded from the city. Each stands on its paving, from the highest of the land
    across its site, or of a bridge's deck under it where a river crosses, so its counter shows over the paving.
  - A factory is a long, low brick shed, two of its era's storeys, under four slate ridges along its front, with two
    chimneys at its back corners, on its roof, four storeys over its eaves and two over the city's tallest buildings
    (`tierFor`).
  - The Library, the Colosseum and the Cathedral came after the first four (#1633 has higher-detail models for all of
    them as a later upgrade), each added to the end of the kit so the others keep their places. A library is the
    smallest, 0.06 across by 0.05 deep, from the south-west, so it crowds out few houses: a hall two storeys tall in its
    era's walls, of stone where they're timber framed and of mud brick where they're daub, with a porch of four pale
    stone columns under a pediment across its front, a stone ledge round its flat roof, and a copper dome over its
    middle. A colosseum, 0.1 by 0.08, from the south-east, is low enough to stand in front: an oval wall of pale stone
    0.28 of its width tall in any era, as low and wide as the Roman one, with three rows of arches round it
    (`FACADE.arcade`), open over its middle, its seats in tiers (`bowl`, a cone drawn in to its foot and facing in, so
    it's seen from above) down to an oval arena of sand. A cathedral, 0.06 by 0.09, from the north, no further round
    than east or west, as a factory is: of pale stone in any era, a nave three storeys tall under a steep roof of lead,
    crossed by a transept as tall, with a square tower at its front, two storeys over the city's tallest buildings, and
    a spire on it. Larger, a cathedral had no room in some cities on the square grid, or a city of size 1 with every one
    of them had a house fewer, as the sprawl suite checks.
  - The Granary and the University came next, at the end of the kit in that order. A granary, 0.05 by 0.035, from the
    south, is two round silos side by side in its era's walls, or mud brick where they're daub, each a little taller
    than it's wide, under a cone of its era's roof. A university, 0.08 by 0.05, from the east, is a hall two storeys
    tall in its era's grand walls, or mud brick where they're daub, under a ridge along its front (a flat roof where
    its era's are flat), with a tower over its middle two storeys over the hall's eaves, under a pyramid. They're kept
    large enough to read, so they crowd out houses: a city of size 1 with the first seven still has 5 houses, as
    before, but with all nine, where streets leave it every way, it can have as few as 2 (the sprawl suite checks
    both). An aqueduct isn't one of them: it runs to the city across the land (below).
  - Barracks, a Courthouse and a Bank came next, at the end of the kit in that order, smaller still. Barracks, 0.07 by
    0.045, from the west, are two long, low wings, three quarters of a storey tall, along the site's front and back,
    each under a ridge (a slab where the era's roofs are flat), a drill yard between them with a flagpole at its middle,
    its flag over the wings: the owner's first colour with a band of their second across its middle (`CityPlan#colours`,
    as their civilization's `colors` attribute says, which units are marked in too), or red where it doesn't say them. A
    courthouse, 0.05 square, from the north-east, is a block two storeys tall in its era's grand walls, or mud brick,
    under a ridge, with a portico of four pale stone columns under a pediment at its front, and a cupola on its roof
    under a pyramid. A bank, 0.045 square, from the south-east, is a block of pale stone with windows, three storeys
    tall (mud brick in the ancient era, a treasury), under a flat roof behind a cornice that reaches out all round, with
    plain pilasters up its front. With all twelve, a city of size 1 can be left with no houses on its own square where
    its streets leave every way; with the first nine it keeps at least 2, as before (the sprawl suite checks both). No
    city so small has so many buildings in play.
  - Each has its walls' and roofs' detail, as the houses have (`FACADE`): a palace's walls are its era's, or stone where
    its houses are timber framed, so it isn't taken for a large house, under its era's roof's courses, round on its
    dome; a temple's stone laid in blocks, its columns fluted; an ancient temple's terraces in mud brick; a
    marketplace's counters and poles of planks, its awnings striped; and a factory's brick walls with windows, under
    slate, its chimneys in brick courses; a library's dome in copper seams; a colosseum's wall in arches and its seats
    in tiers; and a cathedral's stone with windows, under lead. The palace's and the shrine's cones are a hut's roof
    (`hutRoof`), so their thatch has no seam. Only the paving, the chimneys' tops and a colosseum's sand are plain, and
    a hut's daub walls, as a house's are.
  - None burns in disorder or flies a flag celebrating: they stand among the roofs (`among`), so no smoke from a roof's
    fire passes into one, nor any pennant across one, lower than its top or into a chimney. Where they stand behind the
    middle in place of houses that would burn, a city with all four (measured before the Library, the Colosseum and the
    Cathedral) burns fewer columns in disorder than it would with none in about 1% of cities (one fewer in most, two in
    a few), and celebrating flies fewer flags in about 3% (one fewer in two of three, and as many as five fewer). From
    size 4 it always has a fire, and a flag. A capital smaller than that, with its palace and factory pushed out due
    north, burns on the ground to one side of them where there's a spot clear (#1445), which may be on a street.
- **An aqueduct:** your own city's runs to it across the land from water nearby, as the Great Wall's run does, rather
  than standing among its houses.
  - **As built** (`overlay/aqueducts.ts`'s `aqueductRuns`, laid by `Land.ts` with the Wonders, drawn by
    `overlayMesh.ts`'s `aqueduct`): from the city out, a square at a time across their edges, to the nearest of its
    squares that's hills or mountains, a spring, as a Roman aqueduct's was; where there are none, the nearest river;
    never the sea. It crosses only land a Wonder could stand on, clear of every Wonder's square, the Great Wall's run
    and other cities' aqueducts, and ends on its source, which may be a mountain it doesn't otherwise cross. Ties, and
    which way it goes round, by a seed from the city and the square. Where no source is in reach, it runs a square out,
    a short length of arches heading off, ending in a pier. Cities' runs are laid in turn by their squares, so one's
    never moves another's laid before it. Like a Wonder's square, it's chosen from what changes seldom, so it doesn't
    move as the city grows: the land, what's built on it (a mine, a hut, a field's pond), and the Wonders, walls and
    earlier runs it keeps off.
  - Each square's piece runs from joint to joint, out along each edge past the room round a unit (short of the edge's
    end, on a hex grid), and is bowed sideways round the middle only where it has to be (`aqueductCourse`), as one curve
    that sets off and arrives square across each edge, so it carries on into the next tile's with no corner between
    them. At its far end it runs to its river's channel, or a quarter of the way round the middle from where it comes
    in, on the side away from the city. Its channel is 0.09 over the ground at each joint, so the pieces meet, and
    climbs between them along a smooth line (`aqueductTops`) as steeply at each joint as the next piece does, lifted as
    a taut line is over any rise in its way, about half that over the ground at the least: carried on stone over a row
    of open arches (`archBay`, real geometry, each a pier either side and a round arch between), and, where there's
    room, over a row of larger ones under them down to the ground, as the Pont du Gard's are. The bays curve and climb
    with it, rather than standing as straight pieces with a pier filling each bend. Its water runs along its top between
    two lips, one unbroken channel from its source to its city. At a spring, a spring house: a stone tower over its
    channel under a stone pyramid; at a river, and where it meets its city's tile, a pier. Pale stone in every era, in
    courses (`FACADE.masonry`). What's laid after it keeps off it, as off a road, and it's hidden with the towns.
- **Rivals' cities:** only the landmarks the rules make public (D9): their walls, for now.
- **The palace:** a capital's palace takes the middle.
  - **As built (4.2, third part;** `overlay/landmarks.ts`, sited by `sprawl.ts`, built by `overlayMesh.ts`'s `palace`):
    a city's plan carries its landmarks (`CityPlan#landmarks`), those of its buildings, by type name, that the built-in
    kit draws (`LANDMARKS`): the Palace, and a Temple, a Marketplace and a Factory (above). Your own cities send their
    buildings and a rival's stand-in doesn't, so only your own cities have them, and only your capital a palace.
    (Civ2's `style.larger` isn't the capital: it's a Palace in a person's city, or a computer player's below King.) A
    city that builds one, or loses one, is laid again: our cities are sent in full at the hand-over, and the page
    queues a city's square when its buildings change (`GameState`'s `drawnCity`). Buildings the kit doesn't draw don't
    change its plan, so building them lays nothing again.
  - Its site (`Site`), 0.16 across its front by 0.1 deep, faces the middle, just behind the plaza: as near the middle as
    there's room, and as near north, so it's seen past the units through the walls' open front; then round either way a
    thirty-second of a turn at a time, as far as east and west, and further out 0.02 at a time. It's on its square,
    inside the walls, and clear of the plaza, the streets and the units' room. On the square, diamond and hex grids it
    has room at every size with any streets; with a street every way it's pushed out to about 0.3 (0.24 on hex).
  - The city's lots are laid as they'd be with no palace, and those in its way go, with no others in their place. So
    every other house stands where it would if the city weren't the capital, at any size, and a city that becomes the
    capital, or stops being it, keeps them. The next lots out make up its size, so it has fewer houses only once its
    square's full (`lotsFor`, as many as fit): hardly ever below size 8, and mostly a few fewer from about 12.
  - It's built in its era's first wall and roof colours: a hall across its front, two of its era's storeys (three,
    industrial; five, modern), under a roof whose ridge runs along it (a slab, modern); and a tower over its middle, 0.6
    of its depth across, three storeys over the hall and a storey over the city's tallest buildings (`tierFor`), under a
    pyramid where its era's roofs are gabled (medieval, industrial), or else a dome (classical, renaissance and modern,
    a modern one's among the flat roofs of the blocks round it, and with no era). An ancient palace is a great round
    hall three huts' storeys tall under a cone, with a hut either side.
  - Fires in disorder and flags celebrating stay on houses' roofs, and no smoke passes into the palace, nor any flag's
    pennant across it, lower than its top (`disorderPieces`' and `celebrationPieces`' `among`). With no other
    landmark, a capital has as many as it would if it weren't the capital; with the rest of the kit, a few have one
    fewer, as the kit's figures above say.
  - It's the first of the kit (above), so it stands where it would alone, whichever others the city has.
  - Still to come: each era's own palace, and rivals' public landmarks.
- **City Walls:** walls in a ring around the city's square, with gates where the roads leave.
  - **As built (4.2, second part;** `cityWalls` in `overlayMesh.ts`): a city whose `walled` is set (#1170), your own or
    a rival's stand-in, has it in its plan (`CityPlan#walled`). So a city that builds its walls, or loses them, is laid
    again. They're laid with its buildings, so `t` hides them with its town, and a city attacked keeps them till the
    blow.
  - They stand on the ring its sprawl has always kept for them (`WALLS`: 0.42 from the middle, 0.025 either way), its
    buildings inside and the houses it spreads onto its neighbours outside, so its lots are as they were.
  - Stone lengths of wall, laid as a fortress's are (§5.4, with the same pieces), a little thinner (`CITY_WALLS`): each
    no longer than 0.08, stepping with the ground from the lowest of it to 0.05 over the highest, with merlons along
    its outer edge, the lengths meeting on the outside where they turn. Over a river, a gate for it under the wall.
  - Open in front, where its units stand, as far round as the ring's inside comes within the room its buildings keep
    for them (`UNIT_ROOM`), about 39° either side of south. Units stand 0.26 in front of the middle, and their stand,
    0.2 round, reaches past the ring there (the old ring ran through it).
  - A gate wherever a street leaves, to a road, a railroad or its quay, as wide as the street with room for a tower
    each side. Each opening, the front's too, has a square tower under a slate roof either side. Openings too near
    each other for a length of wall and two towers between them are one, so a city's streets south-east and
    south-west open into its front.
  - Round towers under slate cones, one halfway between each two ways its streets can go, as its grid has them round
    it (eight on squares and diamonds, six on hexes: every world wraps both ways, so every square has them all), but
    by an opening, where its gates' towers stand: six on squares and five on hexes. They're narrower than a fortress's
    (0.022 round), so they and their roofs stay inside the ring.
  - Every tower stands over the walls beside it, however steeply the ground rises under them: a length's top is 0.05
    over the highest ground along it, which on a slope can be higher than a tower's own ground, so a tower among
    lengths that stand higher than it would rises with them (a round one 0.035 over their tops, a gate's 0.022).
  - Where the ring reaches past the shore, no length stands with an end or its middle in the sea, nor a tower with its
    middle there, so its stone reaches no more than 0.03 past it (a tower's roof); and no tower, round or a gate's,
    stands by a river.
  - The same stone in every era.
  - On the Sioux save at turn 292, with every city walled, the triangles drawn at the default view rise 3.3% (1.119M to
    1.156M), and looking low (30°) 3.0% (1.424M to 1.467M). The draw calls are as they were, as the walls are part of
    each chunk's overlay. The ring they replace was 288 triangles a city, drawn as instances in both passes.
  - A unit walking into a city from a square with no road, where its walls aren't open, walks through them, as one
    walking along a road does the houses beside it (#1282). One walking in along a street passes between its gate's
    towers, but its stand, 0.4 across, reaches through them, as the gate's only the street's width and a little
    (0.092 between them).
- **A Harbour:** docks.
  - **As built** (`overlay/docks.ts`, `docks` in `overlayMesh.ts`): your own city with a Harbour, and the sea beside it
    (`CityPlan#docks`), has a pier out into the sea its quay's street runs down to (`quayOf`), laid with its lot, so
    it's hidden with its town (`t`). A rival's buildings aren't sent, so a rival's city has none.
  - **Where:** beside the street's end, 0.16 to one side, clear of a large ship's hull (0.09 either side of its line)
    and the pier's head (0.05 either side of its own) (`pierSides`):
    - on the side away from where a ship in port stands, in front of the city's buildings, so a ship sailing from
      there to the sea square's middle, or back, passes it;
    - where the street runs straight up or down the map, on the side with fewer of the city's other sea squares
      beside it ahead of its middle, so fewer ships sailing out to those pass over it, then the side the city's seed
      has it;
    - and where there's no room on that side, as where Hills or Mountains beside the quay push the coast out, on the
      other;
    - and where it would come within 0.12 of the pier of a city beside it with docks that's laid first, the one in an
      earlier row, or earlier in the same row, on the other side, or none where both are in the way (`piersBeside`,
      #1468). That one's laid without regard to it, so it's decided alike from either city and from the sea.
  - **Nearest:** it starts no nearer than where its deck clears the outer face of the walls (0.445 from the middle)
    and the room the city's buildings keep round a unit in front of them (0.254 round where it stands), and a step more
    for the piles at its end (`nearestOf`). That's 0.43 out along its line, or up to 0.48 where the room in front is in
    its way, as on a quay straight down the map.
  - **From and to:** from there it looks for the shore, the first point where the land's under the sea, not a river
    through the city's square, nor on another square beside it that isn't the sea (on a corner, its line crosses one).
    It starts 0.02 back on the land so it meets it; where the land by the shore's under the water too, as on a River
    square, further back, to where it's dry, but no nearer than that. On a corner, that may be across the water of the
    square beside it, but never its dry land, so it stays clear of what's built there. Out 0.26 from the shore, or as
    far as stops 0.32 short of the sea square's middle (along its line), so a ship there is clear of it, turned any way
    it can face; and shorter again where a large ship there as it's turned until it's first moved, toward `+v`, would
    still reach over its deck or head, as on the hex grid where it's on the side that ship's bow faces. None where the
    land doesn't meet the sea before then, or where that leaves under 0.08.
  - **Past its square:** it's the first of a city's pieces laid past its own square, as a chunk's shapes may be. For
    each square beside a city with docks, other than another city's, `Land` lays the city's pier as `docks` does
    (`pierOf`), and tells the square which square its quay's street runs down to (`quayOf`), itself or one of its
    neighbours, and which side the pier's on. The square keeps what stands on it clear of the pier's line from the
    town's edge out as far as it could reach, as of a road (`harbours`, `pierClearOf`): at sea a whale or fish, and on
    the land beside a corner, which a pier crosses, its plants and the houses of the cities beside it. `Land`'s overhang
    reaches as far as a pier reads the land, so a land change near enough to reshape where it meets the sea lets go of a
    chunk kept while the towns are hidden (`t`); the land's own rebuild lays it again.
  - **Its harbour** (`HARBOUR_CUT` in `terrain/relief.ts`, #1467): a coastal city's land is cut down toward its quay,
    where that's across an edge, so the sea comes in to 0.55 out from its middle along the way there, however steep the
    land it stands on. Hills and Mountains run further out into the sea than flatter land, their coast past 0.7 out,
    which would leave no room for a pier before a ship at the sea square's middle. The cut's a strip 0.22 either side of
    the way to the quay's middle, eased off over 0.1 past its sides, from 0.4 to 0.48 out, so the town inside its walls
    stands as it was, and from the quay's middle to 0.2 past it, so a far shore across a narrow inlet isn't cut. The
    land in it falls 1 for each unit out, to no deeper than 0.02 under the sea's level, and runs on through the shallows
    to meet the sea's bed there without a step. It's cut only on the city's own square and its quay's, so the land on
    the other squares beside it is as it was. Flatter land, whose coast is nearer, is barely touched: on the hex grid, a
    little of the dry land within 0.05 of the water's edge comes down. A quay on a corner has room as it is, and a cut
    toward it would leave the land on the squares beside that corner standing between it and the sea, so there's none
    there. It's part of the land (`ReliefSource#quayAt`), so the land's mesh, the water over it, its shore's foam, and
    all that stands on it see it alike. It's any coastal city's, with a Harbour or not, a rival's too, and stays when
    the towns are hidden (`t`), as the land is the same either way and gives none of that away.
  - **What:** a deck 0.06 wide, 0.018 over the water, with bollards along both its edges, built in the city's era
    (`DOCK_LOOKS`): timber on timber piles to the medieval, with no era too; a stone mole built up from the sea's
    floor in the renaissance; and concrete on concrete piles with a head across its end, for ships to lie alongside,
    in the industrial and modern eras.
  - **A lighthouse** (`lighthouse` in `overlayMesh.ts`, `LIGHTHOUSE`) stands on the deck, its foot 0.7 of the deck's
    width, inside it, as near the end as keeps its middle 0.47 from the sea square's middle, past a ship's bow as it
    turns there and a Carrier's flight deck turned to a corner; a pier too short for that has none. Up to the medieval
    era, and with no era, a round beacon of stone 0.09 tall, drawn in as it rises, its fire burning on top; from the
    renaissance (`BANDED`) a tower 0.12 tall painted in four bands, white and red, each drawn in as the whole is, so
    each meets the next, under a lit lantern with a dark gallery round its foot and a red cap.
  - **Not yet:**
    - Hills or Mountains on another land square beside a quay aren't cut, so they can still leave a pier no room on
      that side, and too little on the other: Mountains beside a quay on a corner, Hills either side of one on the hex
      grid, or Hills on the land beside a quay to the north-east on the hex grid, where the other side's too short once
      it's clear of a ship at the quay that hasn't moved.
    - A ship sailing out from port to a sea square beside the quay on the pier's side, or to a neighbouring city's,
      can pass over the pier's landward end. On a straight coast one of those does, whichever side it's on. Where the
      pier's had to go on the other side, a ship sailing out to the quay can too.
    - A large ship in port, turned to a corner, can reach over the pier's landward end, as it does over the town's
      houses round it; and a Carrier at the quay, turned to a corner, over the end of its head.
    - Some pass over it, above its deck: a ship coming in to the quay from another sea square, its bow as it turns at
      the quay's middle; a Trireme's oars, sailing along the street; and a Carrier's flight deck, at the quay or sailing
      along the street, over its head. A Trireme's oars reach a little past the deck's inner edge, so they cut the
      foot of a beacon as it sails past.
    - On a city whose own land is low, as Swamp or River can be, the land's under the water as far in as the pier
      may start, so it starts there, short of the dry land.
    - Its shore's found along its middle, so where it starts on a corner, its deck's landward end can lie over the
      edge of the square beside it, over ground too low to show.
    - A Carrier at the quay that hasn't moved since the game was loaded can still reach over the pier's end: it's kept
      clear of a sailing ship's or a steamship's hull, not a Carrier's flight deck.
    - The land beside a corner quay keeps clear of the whole line the pier could take, from the town's edge out, not
      only where it crosses, so its plants and houses can leave a strip bare across its dry land.
    - Its room for ships is worked out for units at their usual size. With the units drawn larger (the game's unit
      size, up to 1.5 times), a large ship at the quay or sailing along the street can reach over its end and head.
  - **Still to do:** cranes and warehouses, ships moored alongside, and Civ2's Port Facility.

### 7.4 States

- **Civil disorder:** smoke and fires.
  - **As built** (`packages/map-3d/overlay/disorder.ts`): laid with the land, as its buildings are
    (`overlayMesh.ts`'s `city`), so a fire stays on its roof however the city's lots are laid out, and goes with its
    buildings when the towns are hidden (`t`). Its plan says how many columns (`CityPlan#disorder`): one for a city
    under size 4, two from 4 and three from 8, so its square's laid again as it goes into disorder and out of it.
  - **Where:** fires on roofs behind its middle, chosen by its seed, as many as its columns, of those whose whole column
    keeps the room its buildings leave its units (`UNIT_ROOM` and the gap round each house, 0.254 from where they
    stand), so smoke and fire are no nearer a unit than a house is, and whose smoke passes over every roof it reaches,
    as far as the roof's corners, rather than into a taller one. In the suites, over 3,600 cities laid on the square
    grid (30 seeds at 10 sizes up to 40, streets out 4 sets of ways, the sea north or west or none), each had as many
    roofs to burn as it has columns. With none behind its middle it can burn on, one burns on the ground behind its
    plaza, its smoke kept clear of its houses and landmarks as a roof's fire's is, its flames' foot of where they
    stand, though not of its streets. Where a capital's palace stands there, it burns further back (0.28, then 0.36,
    from the middle); then either side of that line, east first, 0.08 and 0.16 out, at 0.2 and 0.28 back
    (`GROUND_SPOTS`, #1445), as a palace and a factory can take all of it between them; or not at all where none of
    those is clear.
  - **Which:** chosen by where each house stands in the city, not which lot it is, and its smoke billows by that too.
    When a road's built and its street clears some lots, a house left standing keeps its fire and its smoke just as
    they were, unless a lot taken further out in place of those cleared ranks ahead of it: about one in twelve did, in
    the suites.
  - **Each column:** one fire (#1546, #1934, `plume.ts`), as wide as the roof and within its eaves, rising from them
    about 0.1 tall, a little taller or shorter by where the fire is in its city. Over it, a plume of smoke (#1933): its
    foot a little over the flames' tips, leaning away from where the units stand and with the wind, as big as
    `DISORDER.plume` (0.45). Embers rise into it from the fire. All of the plume, at every phase, is within the balls
    `plumeEnvelope` gives, so it's kept clear of the units' room, the city's houses and its landmarks by those.
  - **Drawn** (`plume.ts`): both as billboards moved wholly in their materials' vertex shaders, by a phase the wind's
    uniforms carry (`plumePhase`, a 12 s cycle, `PLUME_CYCLE`), so nothing's updated on the CPU each frame. Each point
    carries its plume's or its fire's foot, and its colour what the shader needs; its corner and its own seed are told
    by its place (`gl_VertexID`).
    - **its flames:** seven overlapping tongues (`FLAME_TONGUES`), each cut into five rungs so it can bend, licking
      side to side and flickering in height by waves a whole number of times round the cycle. Noise rising through
      each, warped by coarser noise, tears its top into wisps, and its colour runs, roughly as a blackbody's, from
      white-yellow at its core through orange to deep red, fading out at its edges rather than rimmed. It adds its light
      over what's behind it, so where tongues cross its core's brightest. Drawn before the cloud (`FIRE_ORDER`), then
      its solid cores into the depth alone (`FIRE_DEPTH_ORDER`), so the cloud and smoke behind a fire are hidden by
      it, and what's in front of it still veils it. It casts no shadow and takes no light.
    - **its smoke:** puffs rising up the plume's path, quickly at first and slowing, drifting further the higher they
      are, swelling, billowing by the same noise, and thinning as they rise; see-through, so a unit behind it shows
      (#1420). Drawn after the cloud (`SMOKE_ORDER`), as it rises well over the cloud's plane.
    - **its embers:** small sparks rising up the plume's lower half, five times round the cycle.
  - **Still:** where less motion's asked for, or the camera's drawn back past where plants sway, the phase stands at
    0, which is a whole plume, its puffs spread up all of it. A chunk with fire or smoke is drawn again each frame
    while any of it is in sight, as one with swaying plants is.
  - **Factories** (#1932's follow-up): each of a factory's chimneys smokes, a smaller plume (`FACTORY_SMOKE`, 0.3)
    from just over its top, without embers, laid only where all of it keeps clear of the city's landmarks
    (`plumeClearOf`). **Krakatoa**'s smoke is a plume too (a `plume` part of its look, or from a set's model's
    crater, where its fire burns: `VOLCANO_MODEL_CRATER`). **Old Faithful**'s is steam (`Plume#steam`, a `steam`
    part of its look, or from a set's model's vent: `GEYSER_MODEL_VENT`): moving as smoke does, leaning less with the
    wind (`STEAM_LEAN`), white with no glow at its foot and thinning away sooner, without embers. Its rate is laid
    below 0 to say so, which the shader takes the size of.
- **We Love the King Day:** banners.
  - **As built** (`packages/map-3d/overlay/celebration.ts`): flags on some of the city's roofs, laid with the land as
    its buildings are (`overlayMesh.ts`'s `city`), so each stays on its roof however the lots are laid out, and goes
    with its buildings when the towns are hidden (`t`). Its plan says how many (`CityPlan#celebration`): two for a
    city of size 1 or 2, one more every two sizes, up to eight, so its square's laid again as it starts celebrating
    and stops. Your own cities only, as the drawn city carries `celebrateLeader` for those; a rival's stand-in doesn't.
    Not while it's in the disorder it declared at the turn's start, though raising its luxuries could make it
    celebrate as things stand: its fires, not flags.
  - **Each flag:** a pole 0.16 tall rising from a roof's peak, and a pennant from its top, 0.085 long and 0.05 tall,
    in red, gold, blue, white or green, each seeded; all of a city's pennants point the way its wind blows, seeded
    within 50° of east or west, so at the classic view, looking north, they're mostly broadside on, never edge on.
  - **Where:** on roofs chosen by where each stands and the city's seed, as disorder's fires are, of those whose
    pennant is clear of every other roof, past its corners or over its peak, and of the room the buildings leave the
    city's units, and that keep 0.012 from the flags already chosen, each pennant from the others' poles and pennants.
    So they're spread over the city's houses, mostly behind its middle, as its units' room is in front: at the classic
    view, some fly behind its banner. In the suites, over 2,880 cities laid on the square grid (30 seeds at 8 sizes,
    streets out 4 sets of ways, the sea north or west or none), every city had as many roofs for flags as its size
    has.
  - **Still:** they don't flap, as smog doesn't drift.
- **Captured:** the city keeps its buildings and changes colours.
  - As built (#1430): a city's town, and the houses it spreads onto the squares beside it, are laid from its square
    (`townSeedOf`, `overlay/overlayFor.ts`), which a city never leaves, not its id. A rival's city reaches the page as a
    stand-in with an id of its own (`unknownCityOf`), so its id changes as it's taken from or by the player; its square
    doesn't. Its name, banner and units take the new owner's colours.
- **Destroyed:** the city is left as rubble, which breaks down over the turns after it, then it's gone (my
  choice on 2026-12-07: 10 to 20 turns, "the natural progression of things").
  - **Kept by the worker** (`packages/worker-client/lib/rubble.ts`): the engine keeps a destroyed city in its
    registry, but not the turn it went, so the worker records it when the city's destroyed (`city:destroyed`), by its
    square, and writes it into a save beside the game (`file.rubble`), restored when it's loaded and cleared for a new
    game. A save made before there was rubble has none. Each city's rubble lasts 10 to 20 turns, from a hash of its
    id, so a war's ruins don't all go at once. Once it's gone and sent as gone, its record's forgotten and
    isn't saved.
  - **Sent** as the tile's `rubble` (`AdditionalData/rubble.ts`): the city's founder (`City#originalPlayer`), and how
    far it's broken down, from 0 to 1; none once it's gone, or where a city stands on the square again. A tile the
    player knows with none is sent without the key (`fullTile`, `visibilityFilter.ts`), as nearly every one is. The squares
    whose rubble changes are sent again at each turn's start (`patchEvents.ts`). A square a player knew in a save made
    before there was rubble is given its key when it's loaded (`onHydrated`, `core-player-world`'s `PlayerTile`), so
    it's sent too.
  - **Drawn** (`overlayMesh.ts`'s `rubble`): laid out as a town of size 3 was (`RUBBLE_SIZE`, `overlayFor.ts`), its
    streets out to the roads coming in, in its founder's age and tradition. On each lot, the stubs of a house's walls
    in their own colours, some fallen, round a heap of what fell in: sooty while it's fresh, its roof's colour, then
    mossy. As it breaks down its walls stand lower, its heaps settle and more of its lots are bare. Nothing grows on
    the square, no fields are drawn and no city beside it spreads its houses onto it until it's gone. It's hidden with
    the towns (`t`), and not drawn at sea or where a Wonder stands. Its neighbours' fields and woods stop at its edge,
    as they do at a city's.

### 7.5 Names

City banners are drawn by the 2D code that draws them today (`cityLabels`), on a transparent 2D canvas over the 3D
canvas.

- **Position:** each frame, a banner is placed at the city's projected point.
- **Overlap:** banners are sorted by depth, and overlapping ones stack, as they do now: the one on top answers the
  pointer (`CityBanners.ts`).
- **Hidden cities:** a banner whose city is hidden behind a mountain still shows, faded.

**As built, first part (drawing):**

- **Painted by the page:** the interface's layer for the cities' labels (`cityLabels`) paints one city's banner alone,
  on a canvas of its own (`CityNames#paintBanner`), laid out as the 2D map lays it at the 2D art's scale. It's painted
  with as many of the screen's pixels to each of the 2D map's as the 2D map shows them: the pixel ratio times the zoom
  over the whole scale it draws at. So it's as big, and says as much (a compact banner where the 2D map's is), as on
  the 2D map, and as sharp as the screen. The 3D script imports none of it: the page's bundle hands it the painter
  (`MapView3DDeps['cityBanners']`), and gives none for an interface whose layer paints no banner.
- **When:** as a city's square is marked (a patch, `t`, an option), if what its banner says has changed, as the layer
  says it (`bannerKey`); and every city's again as the theme, the fonts loaded or the art change, or as the art's
  zoom or the screen's pixels do. A city kept as it was before a battle is painted as it's shown: what its banner
  shows of it is copied when it's kept, as the page fills its objects in place. One that can't be painted (a browser
  short of what the interface draws with) is named over its city instead, as before, and the map goes on.
- **Where:** on a canvas after the map's in the page, so it's drawn over the map and under whatever floats over it, and
  clicks go through it (`pointer-events: none`). Each banner hangs below its city's square as the camera sees it, from
  the lowest corner of the square's outline on the screen, under its middle, as the 2D map hangs one below its square,
  so the unit standing in front of the city and its flag stay clear of it. At every copy of the world the markers are
  drawn at (`markerSight`), short of where the haze hides the land, and faded as it thickens, as the land is; the
  lowest on the screen drawn last, over the rest, as the 2D map draws a lower row's over a higher one's
  (`banners.ts`).
- **The city's own name:** not drawn over a city with a banner. Where the interface paints none (the classic label,
  which hangs off the 2D map's city sprite), the city's name and size stand over it as before.
- **Hidden:** with the units (`t`), and with the yields (`y`) where the interface's banners give way to them, as on
  the 2D map.

**As built, second part (clicks and hovers):**

- **Clicks:** a click on a banner is for its city as well as the square under it, as on the 2D map
  (`mapSquares.ts`, `clickSquare`): its city opens, or the map centres on it, unless the square under the banner has a
  city, or units of the player's, which the click opens or offers as ever. A click on a banner past a pole the camera
  stops at, where there's no square under it, is still for its city.
- **Tooltips:** the mouse resting on a banner opens its city's tooltip over the banner, as on the 2D map: what your city's
  building, then what its tile is, or a rival's city's tile alone, where the interface has tile tooltips.
  Moving off it onto the land is a new hover, for the square under the mouse.
- **Which banner:** the banners as they were drawn the last frame, so what's on the screen is what's clicked. Of
  banners that overlap, the one drawn over the other (the lower on the screen) takes it. One more than half faded into
  the haze lets clicks and the mouse through to the land, as faded as it is. None with the units hidden (`t`), nor
  once its city has gone, nor while a square's being chosen for a long-range order, which takes the click as ever.

**As built, third part (hidden by the land):**

- **Faded:** a banner whose city the land hides from the camera, behind a hill or a mountain, is drawn at as little as
  0.35 of how clear of the haze it is (`BANNER_HIDDEN_SHOWS`), so it's still seen and still says where the city is.
- **Hidden:** the line from the camera to a point 0.08 over the city's square's middle, about its houses' roofs, is
  followed back towards the camera from 0.25 off the middle, as its own houses stand nearer, at half the land's points'
  spacing, as far as it's under the tallest land built (`Land#tallest`) as it rises to the camera, all the way where it
  falls to one lower than the city. How deep under the land it runs at its deepest fades it smoothly, all of it by 0.05
  deep (`BANNER_HIDDEN_DEPTH`), so it doesn't pop as the camera moves (`hiddenBy`, `banners.ts`). Looking down from over
  the city, the line clears the land in a square or two; tilted low across a range from the far side, the range hides
  it.
- **Read:** from the land as it's drawn (`Land#surface`), each of its points once, kept till the land under a square
  changes, or till 100,000 are kept (`BANNER_GROUND_MOST`, #1662), when they're forgotten and read again, so a long game
  with the whole world seen doesn't come to hold every point; and how far each city's hidden, at each copy of the
  world, kept till the camera moves, so a frame with nothing changed reads none of it again.
- **Clicks:** taken as ever, by how clear of the haze it is alone: a banner is the one way to reach a city the land
  hides.

### 7.6 Wonders

A Wonder stands on one of its city's squares, near the city, as Civ5 places them.

- **Which Wonders:** your own cities' Wonders first. Rivals' Wonders follow (D9).
- **Its site:** the model set says what each Wonder needs:
  - `land`: any land square;
  - `coast`: a land square beside the sea (the Lighthouse);
  - `harbour`: across the water's edge (the Colossus, Magellan's);
  - `hill` or `river`: preferred, not required;
  - `line`: a run of squares (the Great Wall, below).
- **Choosing the square:**
  - from the city's area (§7.2): its own square excluded, then its neighbours, then further out;
  - never a square another Wonder holds, or one whose ground a mine takes; fields give way to it (as built, below);
  - suitable squares ranked by how well they fit, ties broken by a seed from the city's square and the Wonder.
- **Staying put:** the city growing, its lots and its worked squares never move a Wonder, and a page loaded afresh has
  it where the page played on did. Its square becoming unsuitable, such as the land turning to sea or a mine dug
  there, chooses again (as built, below).
- **The Great Wall:** a wall along the outer edge of the city's area, along hills where it can, a few squares long. Its
  gate faces the city.
- **Lost Wonders:** a Wonder lost with its city leaves ruins for as long as the square is seen.
- **Clearing the ground:** the Wonder's square has no lots and no scatter (§5.1).
- **Models:** from the model set (D3: CC0 or CC BY), with a plain made-by-code placeholder for each until one is
  found.
- **As built (5.1;** `overlay/wonders.ts`, chosen by `Land#wonderSites`, laid by `overlayMesh.ts`):
  - **Which:** your own cities' Wonders: those of the improvements the page is sent for a city that are Wonders (to
    the engine a Wonder is a city improvement, and its type list names `Wonder`). A rival's buildings aren't sent.
  - **The site table** is the built-in set's (`packages/models-builtin/wonders.ts`): Civ1's and Civ2's 28, in Civ2's
    RULES.TXT order. One it doesn't know stands on any land, choosing after those it does.
    - `coast`: the Lighthouse and the Statue of Liberty.
    - `harbour`: the Colossus, Magellan's and Darwin's Voyage.
    - `line`: the Great Wall, a square on the outer edge of the city's area, its gate, and its run from it (below).
    - Hills preferred: the Oracle, King Richard's, Copernicus', SETI and the Great Wall. A river: the Hanging Gardens,
      Leonardo's and the Hoover Dam.
  - **The area:** the squares the city's sent with (`tiles`, the rules' area), but its own: under classic rules the 20
    round it, not the squares it works, which change as it grows. Those within two steps where none are sent.
  - **Worked out again** only where what a Wonder hangs on has changed, as reading the whole world takes
    milliseconds:
    - on a Wonder city's square, its area, the squares beside its area, and those beside a city beside its sea, whose
      quay hangs on all its own sea: the terrain and its features, the water, what takes the ground, a hut, and a city
      there with its Wonders and its area;
    - anywhere, a city's first Wonder;
    - always, where the world's replaced.
    - Not roads, fields or units, which move none.
  - **Choosing:** each city in turn by its seed, and each of its Wonders in the table's order, takes the best of the
    squares no Wonder has:
    - of its kind: a `harbour` on the sea beside the land, else on the coast, else on any land a town could build on
      (not mountains, nor a square never seen); a `coast` else on any such land;
    - the nearest ring first, a `line` the furthest;
    - then the ground it prefers, then one with no special of its land's own (a mark's may come later, and moves no
      Wonder, `ownSpecialsOn`), then a seed from the city, the Wonder and the tile.
    - A `harbour`'s sea is never the square a city's street runs down to its quay on, its own city's or another's.
    - A Wonder that finds no square isn't drawn: a city can have more Wonders than squares that suit them.
  - **Taken ground:** a mine, a fortress, an airbase, a hut or a city rules a square out. Fields don't: they give way
    to a Wonder, as to a city's houses. (Chosen on 2026-11-30: in one of my saves, the city with six Wonders had 13 land
    squares in its area, only two of them without fields.)
  - **Staying put, as built:** what's chosen hangs only on the world, never on what the page remembers, so a page
    loaded afresh places them where the page played on does. (Chosen on 2026-11-30: a choice the page remembered would
    be lost when the game's loaded again, and the map would then differ from the one played on.) What can move one:
    - a mine, a fortress, an airbase or a hut on its square, or a city founded there;
    - a square freed where it would fit better: such ground cleared, or another Wonder sold or lost;
    - the land or the sea changing, a special appearing or going, or a square newly seen;
    - a city founded, lost or captured beside its area's sea, whose quay a `harbour` Wonder keeps off;
    - a Wonder built that chooses before it: one earlier in the table in its own city, or any in a city with a lower
      seed whose area it shares.
  - **Clearing the ground:** no city's houses spread onto its square, and nothing grows there but the woods it stands
    in, if it does: they grow on round it, with a glade where it stands, `GLADE_ROUND` past its site. No farm's built
    there, and fields' rows stop short of it. It's hidden with the towns (`t`).
  - **Its look** (5.2, `packages/models-builtin/wonderLooks.ts`): each Wonder's own, made by code until a set has a
    model of it, a few plain shapes standing on the land, enough to tell one from another: the Pyramids two pyramids,
    the Hanging Gardens green terraces, the Lighthouse a white tower and its light, the Great Library a hall behind a
    row of columns, the Oracle a round temple, King Richard's a keep with towers at its corners, Marco Polo's a walled
    court of tents, Michelangelo's a domed chapel, Copernicus' a tower under an observatory's dome, Shakespeare's the
    Globe, Leonardo's a workshop with its wheel, J.S. Bach's a cathedral and its spire, Isaac Newton's a college round a
    court, the Statue of Liberty, the Eiffel Tower, Women's Suffrage a domed hall with its banner, the Hoover Dam across
    its lake, the Manhattan Project a reactor and its cooling tower, the United Nations a glass slab, Apollo a rocket on
    its pad, SETI a dish, the Cure for Cancer a hospital; and Civ2's Sun Tzu's a pagoda, Adam Smith's an exchange behind
    its portico. At sea, the Colossus a bronze giant astride a rock, holding up his fire, Magellan's a carrack under
    square sails with red crosses, Darwin's Voyage the Beagle, a low dark brig. The Great Wall is a stretch of wall on
    its square where its run is only that square (below).
    - Each part is laid in the site's own frame, its front facing the square's middle, and scaled with the site from
      the largest footing. None reaches past its footing, and none is taller than 0.3, as the plain one.
    - Each is measured up from the highest of the ground under the site, as a house's storeys are, and each part on
      the ground is carried down to the lowest of it, a skirt in its own colour, as a house's walls are: so on a slope
      none is sunk into the high side and none has a gap under it on the low. It has no plinth.
    - One the table doesn't know is the plain one: a platform of pale stone, a step at a time, with an obelisk on it.
  - **A set's model** (`names.wonder`, §10): where a set of models draws a Wonder, it's drawn with the earliest such
    set's model in place of its look: one copy, as a set's specials are (instanced, never thinned), on the same site,
    its box's middle on the site's, turned with it, as big as fits the site across and deep and no taller than 1.75 of
    its width (`WONDER_TALL`), so a slender tower isn't shrunk to its footprint's height. On land its box's foot stands
    halfway between the lowest of the ground under its site and the highest, so it's sunk no more into the high side
    than it stands over the low; at sea, its origin on the water's surface, its waterline. Every Wonder but the Great
    Wall, whose run the map lays (below): the Pyramids, the Statue of Liberty, Shakespeare's Theatre, Women's Suffrage,
    the Hoover Dam, King Richard's Crusade, Magellan's Expedition, Darwin's Voyage, the Eiffel Tower, Copernicus'
    Observatory and Religion's Stonehenge, from models-realistic-by; the Hanging Gardens, the Colossus, the
    Lighthouse, the Great Library, the Oracle and Sun Tzu's War Academy, from models-0ad; Michelangelo's Chapel, Marco
    Polo's Embassy, J.S. Bach's Cathedral, Leonardo's Workshop, Isaac Newton's College, Adam Smith's Trading Co., the
    United Nations, the Manhattan Project, the Apollo Program, SETI and the Cure for Cancer, from
    models-realistic-cc0.
  - **The Great Wall's run** (`wonders.ts`'s `wallRuns`, `walls.ts`): from its own square, its gate, along its city's
    edge each way, through the squares beside each across an edge, as far as two each way (`WALL_REACH`): each the next
    of its city's squares as far out as its own that a Wonder could stand on, with no special, and no Wonder's square;
    hills first. Chosen after every Wonder's square, so it never moves one; a Wonder on a square stops the run there.
    Where no square beside its own suits, it's the stretch of wall on its square, as any Wonder's look.
    - **Its wall** on each square of the run: from the edge with the next square to the edge with the one before, or
      at the run's end out from the middle between two of the ways off the square, bowed away from the city as far as
      keeps it, its towers and its gatehouse clear of a unit at the middle. Two squares' walls meet on the edge
      between them, 0.15 out from its middle away from the city (`wallJoint`), worked out the same from either side,
      so the ways units walk from one square of the run to the next don't cross it.
    - **Open** where a way a unit walks off the square to the land beside it, a road, a railroad or a river crosses it,
      a tower either side of each opening, one at the run's end and one at its middle; at its own square, its gate,
      the opening at its middle between its gatehouse's larger towers, or a gatehouse where nothing crosses there.
      (Chosen on 2026-11-30: openings, not arches, as a unit's taller than an arch the wall's height allows.)
    - What's laid after it keeps off it, as off a road; its own square clears its ground as any Wonder's, the others
      only under it. It's hidden with the towns (`t`), and laid again where its run changes.
  - **At sea** (`harbour`): it stands wholly in the water, from its surface, its hull or rock a little under it. A
    Wonder's ground is looked at over a grid of 25 points across its site (`siteGrid` in `overlay/wonders.ts`, #1483),
    all in the water at sea and all out of it on land, so no spit or inlet as wide as those points are apart (0.065 at
    most) lies under it. It's looked for from the way to the land beside its square (`shore`, the neighbours seen and on
    the land, their middles' mean way from its own; north where they cancel out), not north, so it's as near its shore
    as there's room. It keeps clear of a ship at its middle and its foam (`DOCKS.stand`, as at a city's docks), of the
    piers of the cities beside it with docks, of what swims there, and of the ways ships sail off it to the sea beside
    it (`walks`, at sea the neighbours of the sea).
  - **Where it stands:**
    - It's the largest of three sizes with room, and none is drawn where none has. It stands as near the unit's stand
      at its square's middle as there's room, and at that distance as near north of it as there's room, facing it.
      So it's behind the unit where it fits there, but beside or in front of it where roads leave it no room to the
      north.
    - **Off the walks** (#1471): it keeps 0.03 (`WALK_ROOM`, a unit's shoulders) either side of the way a unit walks
      from the square's middle to each neighbour seen and on the land, where no road takes it and no city stands (those
      have their own lane, below), wherever it has room to on the square; where it hasn't, it's laid as if they weren't
      there, and a unit walks through it. On the square and staggered-iso grids, with walks an eighth of a turn apart,
      that's the middle size, a sixteenth of a turn off north; on hex-odd-r, with no neighbour due north, the largest,
      due north. (Chosen on 2026-11-30: a smaller Wonder clear of the walks over a larger one a unit walks through;
      moving the unit's stand in front of it would touch every walk, fortified bank and battle on the square.)
    - It keeps the room a city's buildings do round a unit there (`UNIT_ROOM`), for its ring and a fortified unit's
      bank.
    - It's clear of the square's roads, the roads past its corners that are drawn (§5.4), its rivers, its specials and
      the water, and of the ways units walk from its middle into the cities beside it, and where they stand there.
  - **Not yet:**
    - models of the rest of the Wonders, as the sets add them (5.2: free CC0 and CC BY models first, then Meshy's for
      those whose look made by code isn't realistic enough, Dom's choice on 2026-11-30);
    - ruins: deferred (Dom's choice on 2026-11-30). A captured city's Wonders pass to its captor whole, and a
      destroyed city's are gone from the engine with no record of where they stood; ruins would need the engine to
      keep one, or the page to remember them, which a save loaded afresh wouldn't;
    - rivals' Wonders (D9).

### 7.7 Natural wonders

A game's plugin's natural wonder (Mount Fuji, Uluru, the Great Barrier Reef) is a terrain feature in the engine, as a
special is, named by its class name (`MountFuji`). The plugin gives it a look through `naturalWonderLooks`
(docs/plugin-design.md section 7), and a feature with a look is a natural wonder; one without is a special the map
doesn't know, a cairn.

- **Its look** (`NaturalWonderLook`, `packages/models-builtin/naturalWonders.ts`): a `shape` of the land, made by code
  as a Wonder's look is (`NATURAL_WONDER_PARTS`, in the same units, `WonderPart`), and a `scale` from 0.5 to 1.5, 1 where
  it's left out:

  - `peak`: a broad cone of rock with a shoulder and a snow cap (Mount Fuji, Kilimanjaro, Mount Sinai);
  - `volcano`: a dark cone glowing at its top, smoke rising (Krakatoa);
  - `rock`: a long red monolith, steep-sided, rounded on top (Uluru);
  - `geyser`: a pale terrace, its pool, and a plume of steam rising from its vent (Old Faithful);
  - `reef`: sand under the shallows and coral mounds and branches, their tops at the surface (on an Ocean square).

  A feature the map draws already (each special the built-in set knows, and River: `BUILT_IN_FEATURES`) can't be given
  one, nor a name that isn't letters only or that every object has.

- **Its square** (`overlayFor`, `SquareOverlay#naturalWonder`, `naturalWonderOf`): the first of its features with a
  look, by their names' order. It fills its square, as a Wonder does: it isn't among the square's specials, nothing
  grows there, no woods run onto it from beside it (`woodsOf`), no city's houses spread onto it and fields give way to
  it; a city's Wonder never stands there and a lone river there is a pool, not a pond (`Land`'s `taken` and
  `builtAt`). Its roads, railroad, mine, pollution, a plugin's improvement, its other specials and a hut are still
  drawn, as the engine says they're there.
- **Its land** is levelled (`ReliefSource#levelledAt`, `levelled` in `terrain/relief.ts`): its terrain's relief made
  gentle swells no higher nor rougher than a plain's (`LEVELLED`), so no mountain's peak, hill's knolls, dunes or pools
  rise through what stands there, and no range's ridge joins it to the mountains beside it. It's blended into its
  neighbours' land as any square's is, so it rises smoothly to their peaks at its edges, with no step, on every grid.
  An ice sheet's levelled too, so a natural wonder on Arctic or Glacier stands in a hollow in the ice. Only on land:
  at sea it's as it was. Its colour and surface are its terrain's; so is what's drawn there that's chosen by its
  terrain's name, as a mine on Mountains is (none's built there, as no unit can enter it).
- **Where it stands** (`naturalWonder` in `overlayMesh.ts`): laid after the roads, the roads past its corners, its mine,
  its piers and a plugin's improvements, before its specials and its hut, which keep clear of it. On the largest site
  there's room for, as a Wonder's (`wonderSiteOn`), clear of a unit at its middle and the ways units walk off it, but of
  larger footings (`naturalWonderFootings`: 0.36 across down to 0.15, each as deep as a Wonder's of its width, times its
  `scale`, and those of its own size after, where that's larger); on an Ocean square, in the water, as a `harbour`
  Wonder is. Where no site has room (it's wherever the engine put it, not where it suits), its smallest north of the
  square's middle, beyond a unit's stand (a ship's at sea: `crowdedNaturalWonder`). Its parts stand as a Wonder's do
  (`layParts`), but on sloping ground a cone's slope is carried down to the lowest of the land under it, wider, rather
  than standing on a skirt, so a peak rises out of the land: no wider than its site, so steeper where the land falls
  further (its snow cap and a volcano's glowing top keep their size, so they overhang a steeper cone a little). It's
  about a Wonder's size, behind a unit at its middle: the land round a unit's stand leaves no more room on any grid,
  as the stand isn't moved for it (as for a Wonder).
- **A set's model of it** (`names.naturalWonder`, §10): the earliest set's, in place of its shape. Its set makes it to
  fill the square, 100 metres to a square (`NATURAL_WONDER_MODEL_SCALE`), whatever the set's `scale`: so it's drawn that
  size, not fitted to a site, its box's middle on the square's, facing north (its front, +z, south), its foot (its
  height 0) on the lowest of the land under it (no lower than the water's surface, beside the sea), the rest of the land
  rising into it; at sea its origin, its waterline, at the water's surface (`layNaturalWonderModel`). It claims no room,
  so a unit at the middle stands in it, and the square's roads, specials and hut are drawn where they would be, under or
  on it; its fields give way to it. The land under it is levelled (above), so it's buried only at its rim, where the
  land rises to the peaks beside it. The look is still needed, as it's what says the feature's a natural wonder. Each
  set's laid again once it's loaded, as its Wonders are (`Land#growWith`). A volcano's model has a crater at its middle,
  its rim its highest point (`VOLCANO_MODEL_CRATER`: 11 m across and 3.5 m deep, as the realistic set makes Krakatoa's):
  the map lays a fire in it, its flames filling it and rising a little over its rim, and the volcano's smoke from it,
  so the model has neither. A geyser's model has its vent at its middle, `GEYSER_MODEL_VENT` up from its foot (4.7 m,
  as the realistic set makes Old Faithful's): the map lays its steam rising from it, so the model has none.
- **On the debug page** (`map3d-debug.html?naturalWonders=1`), each shape is laid out about the middle, as the specials
  are, with a unit on each: the volcano on land and at sea, and the peak smallest and largest too, each by the name the
  realistic set made for civ.one gives its model (`MountFuji`), so with that set loaded (`models=`, its manifest's
  address) its models are drawn instead.
- **Read as each square is laid,** as `improvementLooks` are: a plugin registers its looks as its page part starts,
  before the map is made, and the map isn't laid again when one is registered later.
- **On the 2D map,** it's drawn as a special is (`map/lib/tileArt.ts`), from its pack's sprite by the special
  family's name for it, `terrain/<name in lower case>` on Civ1's and Civ2's packs, which the plugin brings
  (`pluginArt`); nothing, and no missing sprite said, on a pack without one.

---

## 8. Map events and pacing

### 8.1 New events from the worker

Built in P2 (`packages/protocol/mapEvents.ts`, `packages/worker-client/Client/mapEvents.ts`):

```ts
// On the transport, beside `battle` (which stays, for the sound).
type MapEventUnit = { id: string; type: string; player: string; tile: { x: number; y: number } };

mapEvent:
  | { kind: 'moved'; unit: MapEventUnit; from: { x: number; y: number }; to: { x: number; y: number }; carried?: true }
  | { kind: 'battle'; attacker: MapEventUnit; defender: MapEventUnit; winner: 'attacker' | 'defender' };
```

- **Ids:** a unit and its player go as the page holds them, through the client's data filter. A rival's unit goes by
  the id of the stand-in the page has for it, and its player by its stand-in's, never by the engine's own ids.
- **Steps:** a `moved` is one step: a `Move` (capturing a city, embarking, disembarking and landing are `Move`s too) or
  a `SneakMove`, to another square, by a unit that's there at its end. The engine raises `unit:moved` after nearly
  every action, and the others took the unit nowhere. A step raised twice is sent once.
- **When:** as the engine raises `unit:moved` and `unit:defeated`, before that move's tile patches are flushed.
- **Who's told:** stricter than the patches, which go out when either square is known:
  - the player's own units' steps and battles, always;
  - anyone else's between two squares the player knows, one of them in sight of the player's units;
  - everything, to a watcher of the whole map.
- **Rounds:** a battle's rounds (Civ2's hit points) aren't sent yet. §6.4's beats can come when they are.
- **The 2D view:** it ignores them, and can use them later to slide units.

### 8.2 The two states: game and shown

- **Shown state:** the 3D view draws what's shown. The game's own state can be a little ahead of it.
- **Holding patches:** while an animation is queued for a unit, the patches for the squares it involves are held. This
  is the same idea as the tiles `TileQueue` holds till the world has them. They apply when the animation ends.
- **Squares no animation involves** apply at once.
- **One queue:** events play in the order they came. Moves by different units that don't touch the same squares can
  play at the same time.
- **GoTo:** moves of the same unit, one after another, join into one walk.
- **Rivals' turns:**
  - only moves on screen play, at a faster speed;
  - moves off screen apply at once;
  - if the queue falls more than two seconds behind, it skips to the end.
- **Options:**
  - animation speed: off, fast or normal;
  - whether to show rivals' moves.
- **Reduced motion:** every move is instant; battles show as a flash and the result
  [verified: `packages/map/lib/reducedMotion.ts` exists]. As built, the flash is a soft light on the square attacked,
  coming up and going once, with no blinking (below, "Lit with less motion").
- **The game waits** for the queue to empty before it asks you for the next unit, so the next unit isn't picked while
  the last one is still walking.

**As built (slice 2.3, first part: walks)** (`packages/map-3d/walks.ts`, `MapView3D`):

- **A walk** is a unit's steps, from where it stood (at its square's middle, or in front of its city's buildings, where
  cities are shown) through the middle of each square it steps onto, a city's too, to where it'll stand on the last. A
  unit's drawn walking as the latest patch has it, hurt in a battle say. Less motion asked for mid-walk ends every walk
  on the next frame. It's drawn as a marker of its own, its
  units alone, over the land at its feet, the short way round the world. Its figures face the way from one square's
  middle to the next, as a unit standing faces the way it last went, turning as it passes a square's middle, and from
  the way it faced when a step's joined. Its flag, ring and pointer go with it.
- **Along roads:** between two squares with a road drawn between them, a step follows it as it bends (§5.4,
  `Land#roadPath`): along the half the square it leaves draws, from its middle to the edge they share, and on along the
  half the square it comes to draws, to its middle. Where a railroad takes the way instead of the road, it follows the
  railroad's half as it bends. Where only one draws a half (the other a city, say), it goes straight to or
  from the edge on the other's side; with neither, straight, as before. Aircraft fly straight over roads.
  - The points it passes are kept from the middle of the square it's going to (`via`), so they go a copy of the world
    round with it, and a step joined mid-bend keeps them.
  - It goes along them by distance, and faces the way it goes, turning from each piece's way to the next's as it goes
    along one, so it turns with no jolt. At a square's middle it turns from the way it comes in to the way it goes out,
    the short way round, one turn shared by both sides of the middle, so doubling back it never snaps half way round.
- **Aircraft fly an arc** (aircraft, helicopters and missiles, as the built-in set draws them: `airborne`):
  - A walk whose units all fly climbs as it sets off, over a step's way, to 0.3 over where they'd stand (`CRUISE`,
    about an aircraft's own height), and comes down over its last step's way to land at its end. A hop of one square
    goes half as high.
  - A step joined as it comes down climbs on from where it is. One setting off again from elsewhere mid-air sets off as
    high as it is.
  - Its figures, hit points' bar, flag, label and pointer climb (`ALOFT_PART`); its stand and the ring at its feet stay
    on the ground, so whose it is, and that it's active, show where it is. Its shadow falls on the land below.
  - It flies over the land at its feet, as a unit walking does, so over hills and mountains it rises and falls with
    them.
  - Nothing on the ground rides along with a walk that flies: it walks on its own beneath. An aircraft a ship carries
    rides with the ship, on the water, and flying on alone from where the ship's bound, takes off. An aircraft rides
    along with another flying only at the same height; otherwise it flies on with a walk of its own.
- **Ships** (`packages/map-3d/wakes.ts`, and `RIPPLES` in `markers/figures.ts`):
  - Drawn shown on top, and not in front of a city's buildings, a ship sits in two rings of ripples, ovals of foam round
    its hull just over the water, part of its own mesh, so they cost nothing and turn with it. A ship walking into port
    or out of it carries them over the shore till it's there.
  - Sailing, a stack with a ship in it, shown on top or carrying the one that is, leaves a wake: a point laid behind it
    every 0.04 of a square along its way, however few the frames, the newest following it, drawn as two lines of foam,
    one each side of its path, spreading out in a V, wide open half a tile behind it however fast it goes, and
    spreading out and fading away over 1.2 s, to three times as wide (`FOAM_AGEING`, `agedFoam`), softly from each
    line's middle to its edges (`foamMaterial.ts`). A ship that's stopped, its walk over or no longer drawn (units
    hidden), lays no more, and its wake fades away, the frames going on till it's gone. Each wake's foam is made again every frame, and costs a
    draw call at every copy of the world in sight.
  - The foam's see-through, just over the sea, so it's drawn just after the sea (`FOAM_ORDER`), writing no depth. It
    lies at sea level wherever the ship is, so one coming into port doesn't lift its wake off the water behind it, and
    the land hides what lies over it. It's unlit, so where a line folds over itself on the inside of a turn, it's only
    a little whiter.
  - With less motion asked for, or units moved at once, there's no walk and no wake, and wakes under way are gone at
    once.
- **Left off, not held:** rather than holding patches, a unit walking is left off every square it's on until its walk's
  over, when those squares are marked again. Whatever else a patch changes (a city captured, the land) shows at once. A
  unit that joins a stack under a stronger one walks there and disappears into it.
- **Waiting for its patch:** a walk over before the patch for its unit's last step has come, as when meeting a leader
  holds the patches until it's answered, stands where it ended, its unit still left off the squares, until it comes.
  The worker sends both squares of every move the player's view knows, just after the step, so the first tile for
  either queued after the step is that step's patch, and the unit's then wherever it puts it, sent home by the talks,
  say. One queued before it, for the step before, say, isn't. A held action's patches, a GoTo's steps', come together.
  It needs no frames meanwhile, and is drawn
  again as its units are (hidden, ringed, their size). Stepping on meanwhile, the unit walks on from where it stands,
  where that move's walked at all.
- **Pace, by the clock:**
  - It gets up to pace from standing and stops at its end. A step joined mid-walk goes on at the pace it's going, so a
    GoTo's steps, which come all at once, and a unit moved again before it's arrived, are one walk.
  - The player's own units take a quarter of a second a step; other players' units take half that.
  - However many steps, what's left of a walk takes no more than 2 s, or 1 s for others' units: a railroad trip of a
    hundred squares hurries, rather than queueing. It doesn't skip.
  - By the clock, not by frames: with no frames for a while, as in a tab out of sight, the first frame drawn again ends
    the walks that are over. A walk lets go of the squares it's passed as it goes on.
  - The world's tiles replaced, as by a square newly seen, which happens on most steps into the unknown, ends none of
    them.
- **Together:** units making the same step within 50 ms of each other, drawn at the same place as it was made, walk as
  one, as a ship and what it carries do, shown as a stack of them.
  - One that doesn't step on stays bound where it was.
  - One that steps on from where the walk's bound, ashore say, goes on along the way it came, from where it is.
  - One that steps from elsewhere sets off from where it's drawn, and a walk it was alone in is taken away.
- **Not walked:**
  - other players' units off the screen, unless they're walking already;
  - a unit the page doesn't have where it set off from, as one stepping out of the dark;
  - any unit, with reduced motion asked for, or no frames to draw.
- **Every unit's walk plays at once,** not one queue: as each is left off the squares it's on, no two can disagree.
- **The game waits** (second part): when the game chooses the next unit while the one that was active is still walking,
  its moves spent, the ring and the minimap's mark stay on that unit, and the camera where it is, until it's there:
  then they go to the next.
  - Unlike the design above, the next unit is chosen as before, at once, and the unit panel shows it: only what the
    map shows waits, so a unit's orders are never held up.
  - The active unit's own walk holds nothing: moved on and on, the camera follows it at once.
  - A key pressed, or the map pressed, while they wait ends that walk at once, so what it's for is shown where it is.
    Pressed on the map, the camera stays where the player's looking; a minimap click goes where it's clicked. A key
    typed in a field, a modifier alone, or a shortcut with Ctrl, Cmd or Alt doesn't.
  - Another chosen while the game would still offer the unit walking (`w`, a click) ends its walk at once too: the
    player's moved on from it. One boarding a ship is asleep aboard, so isn't offered, and the ring waits for it.
  - While they wait, whether a square's in sight is as the camera will look once they've moved on. The unit walking
    made active again, the camera's errand is dropped.
  - Others' walks hold nothing, nor do the player's other units' walks, as GoTos at the turn's start.
- **Options** (third part), where the 3D map is chosen only, read at each move:
  - **Units moving on the 3D map:** walk, walk quickly (twice as fast), or move at once (no walks);
  - **Show other players' units moving:** off, their units are on their new squares at once, unless they're walking
    already.
  - Either chosen as walks go on: moving at once ends them all on the next frame, as less motion asked for does.
- **Battles** (2.4, first part: `packages/map-3d/battles.ts`, `MapView3D`), by the clock, as walks are:
  - **The fight:** the attacker sets off from where it stands towards the square it attacks, gathering pace, to the edge
    between the two (`REACH`, 0.45 of the way between their middles), facing it: that's the blow, a fifth of a second
    in. Won, it goes back to where it stood in under a third of a second; lost, it fades away at the edge. The loser
    that stood fades away where it stood over 0.6 s, from the blow, as what was drawn there: the stack's size with it,
    as a stack dies with its defender outside a city or fortress in Civ1; what's left there, as in a city, is shown at
    once. The defender turns to face its attacker as the battle comes, as it did before. Walking quickly halves it all.
  - **A puff of smoke** (third part; `packages/map-3d/billows.ts`) where the loser falls, from the blow, as it
    fades: where what fell stood, or at the edge, for an attacker that lost. Eighteen billows of the same smoke as
    rises from a burning city (`plume.ts`, §7.4), burst out once from there, rising, swelling and thinning away as the
    loser goes. They're see-through, and drawn as a city's smoke is (`SMOKE_ORDER`), so the sea and the cloud don't
    paint over them. Each puff has a material of its own, kept for the next once it's gone, so the shader isn't
    compiled again each battle. Not with nothing drawn falling (units hidden), and not for a battle shown at once; a
    battle ended at once, as one before its blow is by a step or a key, takes its puff with it.
  - **Guns, catapults, bows, muskets and aircraft** (fourth to seventh parts, and bombers since: `unitFire` in
    `packages/models-builtin/units.ts`, `Fires` and `FIRE_PACE` in `shots.ts`, `firePoints` in
    `markers/drawMarker.ts`, `muzzleOf` in `stage.ts`): an attacker with no clip to fight with whose look fires shoots
    from where it stands rather than lunging, as one that shoots in its clip does, but for an aircraft, which fires as
    it closes in, and a bomber, which flies over.
    - **Guns:** a cannon, artillery, a howitzer and a tank fire a shell (`SHOT_LOOKS.shell`). A warship fires one for
      each of its guns: a frigate's broadside, an ironclad's, a destroyer's and a missile cruiser's one, a cruiser's
      two and a battleship's three. Laid for a tenth of a second, then fired, a warship's 0.15 s apart, landing a
      little apart, with smoke and a flash at the muzzle and a burst with a flash where each lands. A shell leaves the
      front of the unit's figures, four tenths of the way up them, and a warship's leave along its hull from the bow
      back.
    - **Catapults:** an ancient or medieval siege engine, drawn as a catapult, lobs a stone (`SHOT_LOOKS.stone`, a
      rough grey stone, tumbling) from the top of its arm, wound for a fifth of a second, high over to the square
      attacked.
    - **Bows:** archers loose an arrow each, from in front of each figure at the shoulder, a quarter of a second in
      and 0.06 s apart, a ragged volley landing a little apart.
    - **Muskets and rifles** (seventh part): soldiers on foot with muskets or rifles (Musketmen, Riflemen, Alpine
      Troops, Partisans, Marines and Paratroopers) fire a bullet each, in front of each figure as archers loose theirs
      but from the tip of its gun, up by its head as it's held (`muskets`), a tenth of a second in and 0.03 s apart, a
      volley a little ragged, every shot leaving before the first lands, with a flash and smoke at each muzzle, rather
      than charging. With the realistic sets, each has a fight clip of its own, which it fights with instead (the
      Partisans throw a bottle). Those on horseback still charge as the built-in set draws them, its riders not where
      a squad's shots leave from, so its Dragoons charge where the realistic sets' fire from the saddle (#1453). A
      hosted set's still model fires the volley too while its rigged copy loads, or for good if that can't be loaded,
      from 0.9 up its own model, which for the realistic Paratroopers' is by their canopy (#1453).
    - **Aircraft** (sixth part): a fighter or a helicopter closes in as it would (`UnitFire#closes`), and
      fires a burst of three bullets (`UnitFire#burst`) from its nose as it does, 0.035 s apart, the first leaving a
      tenth of a second in and landing as it reaches the edge, the blow then, the last leaving just before; it pulls
      away as the rest land. Each has a flash and smoke at the nose, a helicopter's halfway from its middle to its front
      (`nose`), short of its rotor's tip (#1407). Shots at an aircraft are aimed at its body's middle, as high as it's
      drawn (`airborneMiddle`), not at the ground beneath it, and one downed falls in its puff there.
    - **Bombers** (ninth part: `flyOver.ts`, `UnitFire#overflies`, `BattlePace#flight`): a bomber or a stealth bomber, a
      large aircraft, flies over what it attacks and home again, its stand staying where it stood. It sets off facing as
      it stood, climbing off its stand over the first 0.24 s, quickest a little short of the square attacked and easing
      to its turn's pace over it, 0.6 s in; goes round a tight half circle past it, to its right, of 0.18 squares'
      radius, its heading the way it's going; and comes home, losing pace, coming down over the last 0.22 s and, all but
      stopped, turning to face as it set off over the last 0.07 s, the short way round: 1.5 s in all, against the 0.8 s
      of a battle fought at the edge. Its stick of three bombs (`SHOT_LOOKS.bomb`, a dark round-ended bomb falling nose
      first, no smoke where it leaves, a burst with a flash where it lands) leaves its belly 0.3 s in, 0.08 s apart, as
      it comes in, so the first lands, the blow, as it passes over, the three landing 0.08 squares apart along its way
      (`stickAt`). It flies at its cruise over where its stand is, and higher again over land higher than that, so it
      never flies into a hill or a mountain it passes over (`MapView3D#overheadAloft`). Lost, it's downed over the
      square attacked, in its puff there, its stand going with it. Its battle holds the ring, as any does, till it's
      home. Drawn with a fight clip of its own, as no set's bomber yet has, it fights as its clip has it.
    - **Missiles** (`spentStriking`, `BattleOf#spent`): a missile closes in as it would, firing nothing, and, spent
      as it strikes, stays at the edge and fades from the blow, though its loser falls first, rather than going
      back. The loser's puff is the only one: it's the missile's blast. Kept drawn, faded, till the battle's over, and
      gone then, not drawn back where it stood, though its battle's patch is late. One that loses is the loser, fading
      at the edge in its own puff, as any is.
    - **Out of the dark:** a shot due from an attacker the page doesn't have yet waits till it's drawn, then leaves as
      its clock has it, rather than being lost (#1403).
    - **Where from** (`FIRE_HEIGHTS`): worked out as the unit's drawn, from the box round its figures: a model's
      meshes, or the built-in set's figures alone, without their stand or a ship's ripples, which are one geometry
      with them. They're kept with the figures (`FIRES_FROM`), and the stage turns them to where the figures stand.
    - **The blow** falls as the first shot lands. Lost, the unit fades where it stands, or, an aircraft, at the edge
      it closed in to. It's the built-in look that says, whichever set draws the unit, as it is for whether a unit
      flies, so a hosted set's static cannon fires too; for one the page doesn't have yet, out of the dark, the type the
      battle names. A trireme, a sail, a submarine and a carrier still close in, as do missiles and soldiers without
      bows or guns, and those on horseback, and units drawn with a clip of their own fight as their clip has them.
  - **Fading:** a unit's figures, stand and ring fade by leaving out a share of their points (`alphaHash`), drawn with
    the solid models; see-through, they'd be drawn before the sea, and a ship's hull fading would cut a dark hole in it.
    Its flag and labels, drawn after the sea and the cloud, fade as see-through.
  - **Left off, as walks are:** the attacker's left off its square, drawn on its own (a walker with a battle's id), till
    it's back. The square attacked isn't held: it's drawn with what was on it as the battle came, till the blow, the
    battle's patch notwithstanding, its city too, and then as the patch has it. What's kept is copied, as the page fills
    the objects it holds in place as patches come; units that come to the square meanwhile, as one built there, are
    drawn with them.
  - **Waiting for its patch:** the battle's patch, both squares, comes just after the event, as a step's does. If it's
    held, as meeting a leader holds patches, the winner stands where it stood once the battle's over, and the loser's
    left off, till it comes.
  - **Moving on** (#1334, `Battles#moveOn`): a step, or a key while the ring waits, before the blow ends the battle at
    once, as it did. After it, the loser falls and fades as it would, its puff and any shots in flight with it:
    - an attacker that won steps on, or stands where it fought from, there or on its square; it's drawn no more in the
      battle, no battle of its waits for the fall, and the ring goes on;
    - an attacker that lost, hurried, frees the ring, though it's still falling;
    - a unit that won defending goes on as it is, as the battle draws nothing of it.
      So the attacker's part ends as it moves on (`#attackerDone`), and the loser's when the battle's over. A battle that
      no longer holds its attacker doesn't hold the ring (`Battles#holds`); one it's still drawn in, falling, keeps it
      off its square (`Battles#attacking`). Those waiting for one moved on from, as a counterattack on the winner, start
      as soon as they can; one moved on from isn't ended when its attacker's battles fall too far behind, nor by another
      at its square ending, only told its blow, in order; and shots in flight land, but with units hidden.
  - **Together, mostly:** one figure can't lunge twice at once, so a battle waits for those whose attacker is one of its
    units: a unit attacking again, or attacked as it lunges (a counterattack as the player ends the turn just after
    attacking), stands on its square till its last is over. Others are fought at once, several at a square together, as
    a rival's attacks on a city come: the square's shown as it was till the first blow, and what fell in each fades
    alone. None starts before one that came before it at its square, as when that one's attacker walks there first, so
    blows there fall in the order the battles came. A unit's battles more than two seconds behind are over at once, the
    last fought, as the queue skips to the end above. An attacker attacking again is drawn once, in the battle it's
    fighting.
  - **As a rival's turn sends them:** the page's world is rebuilt, and the tiles released, once a frame while waiting
    for the turn (`GameState`), so a rival's step and its attack, an attack and its step after, or two attacks, can come
    before the world has the first's patch.
    - The attacker walking there: the battle's fought once it's there, its walk not cut short. One standing where it
      walked to, waiting for its step's patch, fights from there. One the page doesn't have there yet, stepping out of
      the dark or with others' moves not shown, is drawn fighting once it has, a frame later.
    - Another player's unit stepping on from its battle, as one taking the square it emptied, is on its new square once
      the battle's over.
    - A second attack on a square whose first battle's patch the world hasn't taken is fought on what the first left,
      its loser gone; once it has, on the world, as in the player's own turn.
  - **Ended at once:** before its blow, the player's own unit stepping (attacking, then moving in), the defender
    stepping, or a key or a press while the ring waits for the battle; and, whenever, moving at once or less motion
    chosen mid-battle: the blow falls, and it's over, with nothing left to fade. After the blow, a step or a key moves
    on from it ("Moving on", above). Those before it at its square whose blow's still to fall go with it, their blows
    first, so blows there still fall in order; those waiting for it start as soon as they can. Blows at a square keep
    their order whatever their paces, as when walking quickly's chosen between two attacks.
  - **The game waits:** the active unit attacking with its last move holds the ring and the camera till its battle's
    over, as its walk does; lost, till it's faded away.
  - **Not fought:** as walks aren't walked: with no frames, less motion asked for, or moving at once; two other players'
    battle with their moves not shown; one with both squares off the screen; one whose defender the page doesn't have
    where it fought. How it went is shown at once.
  - **Lit with less motion** (`battleLights.ts`, `Stage#lightBattle`): a battle not fought only because less motion is
    asked for lights the square attacked once instead, with a band as the square under the pointer is (§4.6), but in two
    tones, apart from the pointer's warm white and the active unit's ring: a dark red from its outline to a third of its
    width in, then a light orange at two thirds, blended between, so it's a line narrower than the dark, both as solid
    as its outline, half as solid again as the pointer's, and fading over its inner third. The dark red stands out from
    light land (desert, plains, tundra, grassland, arctic) by how dark it is, and the light orange from dark land
    (forest, jungle, the sea) by how light it is, so on any land it's seen by its lightness, not only by its colour, for
    a player who sees colours less well (#1457), each about 3:1 or more against them, though a little short on
    grassland, hills and swamp, and fainter through trees (#1462). Where anything opaque nearer hides it, as trees, a
    city's buildings, units or the yields' icons do, on its square or in front of it, or a hill in front, it's drawn
    there too, 0.6 as solid, so a battle in a forest is seen, though it's drawn over those icons too. It comes up over
    0.15 s from the first frame drawn after the battle, stays 0.4 s and goes over 0.45 s, about a second in all, its
    brightness all that changes: nothing moves and it doesn't blink. It's the one thing timed with less motion asked
    for, as everything else is at once, but for a blink the player chose for the active unit. Another battle there while
    it's lit keeps it lit, at its brightest for as long after it as a light of its own would be, so a series of battles
    doesn't dim it away (#1458): coming up or held, it's held on, 0.55 s from the next frame drawn; going, it comes up
    again from as bright as it is, smoothly over 0.15 s from the next frame drawn, as a first light does, so it still
    comes up smoothly however long the page is busy first, and is then held; but not where that frame comes over two
    seconds after the battle, as a first light isn't. That's one brightening for each battle at most, and on each square
    under two a second, below the three a second at which WCAG 2.3.1 counts flashing as a risk; battles under 0.55 s
    apart hold it steady. Not for a square the player hasn't seen, nor for any battle not fought for another reason (no
    frames, moving at once, other players' moves not shown, both squares off the screen, a defender the page doesn't
    have there), nor for one whose square attacked is off the screen. The land under a band changed, by its square's
    patch or a neighbour's, or the world's tiles replaced (as a square newly seen or an observer's change of view does),
    lays it again on the land as it is then, lit on as it was, but for one on a square no longer seen, which goes. The
    pointer's band isn't drawn over a square lit for a battle, which marks it already, so the two never swap which is on
    top; it's back once the light's gone and the pointer moves, or the map moves another square under it, unless it was
    giving way to the squares a city works anyway (§4.6), so it doesn't come on for a moment between one battle's light
    and the next's. One whose first frame comes over two seconds after its battle, as with the page hidden, isn't lit at
    all, as a battle that far behind is over at once. It never holds the game: how it went is shown at once, as before,
    and the next unit's chosen as it would be.
  - **Fading:** a marker fading has materials of its own, made from the kit's, so no other unit in its colours fades
    with it; under half solid, it casts no shadow.
- **Arriving or leaving with no move** (2.4, second part: `packages/map-3d/fades.ts`, `MapView3D`), by the clock:
  - **Which:** as tiles are taken, told against each square as it was marked when its tiles were released (its units as
    they were drawn, the one shown on top, and whether it stood in front of a city), and every unit marked anywhere or
    drawn walking or fighting then, as the game marks the active unit's square again before the frame takes them.
    - The unit shown on a released square that isn't drawn anywhere now (marked on another square, walking, fighting,
      or waiting for its patch, as a battle's loser does) has left with no move, as one disbanded, lost, or gone out of
      sight. One beneath it going goes unseen, as it was.
    - On a square that showed no unit, the unit on top now, if it wasn't marked anywhere, has arrived, as one built, or
      come into sight. One shown over another, a stronger one built where one stands, is there at once.
    - What each square's marked with is what's drawn there, as it was before a battle's blow too; squares marked other
      than as tiles are taken (a battle's blow, a walk's end, `t`) don't count, so a battle's loser, a walker arriving
      and a unit hidden don't fade.
  - **How:** one that's left fades out where it stood, drawn as it was shown, ringed if it was, the units gone with it
    its stack, over half a second; marked again within it, come back from the fog say, its fade out's over, and it's
    there at once, as it was being drawn; units hidden (`t`) within it, it's over too. One that's
    arrived fades in where it's marked, its unit alone, the city there solid (`Stage#fadeMarker`, the kit's materials
    back once it's solid), and isn't left off its square: another on top there, or it walking away, ends its fade.
    Walking quickly halves it.
  - **Not:** till the view's drawn once; off the screen; with less motion asked for or units to move at once, which also
    end fades under way; with units hidden (`t`), the unit awaiting orders too (#1375); more than eight in one batch
    anywhere, as a turn handed over or a stretch of the map coming into sight sends, which come and go at once; or a
    world replaced with most of it released at once, as an observer's change of view sends it.
  - A stack killed in a battle whose patch was held past the blow fades as the patch comes, the rest of it gone then.
  - Two other players' battle with their moves not shown is shown at once, but its loser fades out: a fade isn't a move.
- **Still to come:**
  - battles' rest (2.4): a submarine's torpedo, Civ2's rounds once they're sent (§8.1), and another player's unit
    walking onto the square it emptied rather than being put there (#1255);
  - units that go while drawn elsewhere, walking or fighting, out of sight say, fade with neither (#1255).

---

## 9. Seeing it: camera, light, quality

### 9.1 Camera

- **What it's made of:** an orbit camera around a focus point on the ground. Its yaw is free, its pitch runs from 25°
  to 80°, and it has a distance (zoom).
- **Presets:**
  - **Above:** pitch 80°, north up.
  - **Classic strategy:** pitch 55°. This is the default.
  - **Isometric:** pitch 30°, turned 45° on the square grid (D4).
- **Mouse:**
  - drag to pan, with the glide the 2D map has [verified: `INERTIA_*` in `packages/game/GamePortal.ts`];
  - middle-drag, or drag with Alt held, to turn and tilt: the right button stays the modern interface's unit menu
    (#808);
  - the wheel zooms, by the same steps and pauses the 2D map uses (#1101, #1139).
- **Touch:**
  - pinch to zoom;
  - twist with two fingers to turn;
  - drag with two fingers to tilt.
- **Keys:**
  - two keys turn the view, and one returns it to north-up: `[`, `]` and `\`;
  - `g` shows or hides the grid's lines (§4.6);
  - the 2D map's keys keep working;
  - the keys that move a unit (the arrows, Home, End, Page Up and Page Down, and the number pad) turn with the view:
    each moves a unit to the neighbour nearest the way it points, turned on the ground as the camera's turned to, so
    up moves a unit the way the camera faces. Seen from above, that's the way the key points on the screen; seen at a
    slant, the ground ahead is foreshortened and a diagonal key can look a little off. Unturned, they're the 2D map's
    own. On the hex grid, where up and down move nothing unturned, they move a unit once the view is turned to put a
    neighbour within a sixteenth of a turn (22.5°) of straight ahead or behind.
- **Following:** centring on a unit glides the focus to it. It's instant under reduced motion. The wheel zooms a glide as it goes,
  which carries on to its tile; a drag, a pinch or a turn takes hold of the map, and the glide stops where it is.
- **The sidebar:** squares under the sidebar (`setCovered`) count as off screen, so the active unit is kept clear of it,
  as on the 2D map.

- **At an edge of the world** (#2483): where the world doesn't wrap over the poles, or the player stops the camera at
  them, the camera stops with no more than `BEYOND_EDGE`, a third, of the screen past the pole (`edgeInset`,
  `settled` in `camera/orbit.ts`), and what's past it is cloud (§4.5).

  - Keeping only the focus on the world, as before, left half the screen past the pole.
  - The pole's own row of tiles is then a sixth of the screen from its middle, to be seen and clicked, and a city on
    it is shown near the middle. Centring on a tile nearer the pole than the camera goes brings it as near as it goes.
  - It's measured where the ground lies under four points of the screen, each a third of the way from its middle to
    its top, its bottom and either side, so it holds however the camera's turned, tilted and drawn back: further from
    the pole ahead of the camera than from the one behind it, and further the further back it's drawn.
  - The ground it's measured on is the sea's level, which the edge and the cloud past it are drawn at, with the
    camera's focus as high over it as the land it looks at (`#lookHeight`): looking at hills close in and tilted low,
    more of the screen was past the pole than a third.
  - The page resized, the camera's settled again at once, as the limit goes by the screen's shape.
  - Drawn so far back that it can't keep that far from both poles, the camera's kept midway between where each would
    hold it, as the 2D map centres a world smaller than its view.
  - Across, a world with edges at its sides (#2451) is the same: `edgeInset` measures to the west or east edge with
    the camera turned a quarter of the way round, and `settled` holds the focus between the two. At a corner both
    limits hold. A world that goes round has no limit across.

- **As built (slice 1.2):** `packages/map-3d/camera/orbit.ts`, and `CameraInput.ts` for the mouse, the wheel and touch. The distance runs from 2 to 90 world units (5 at the nearest until #1573's buildings had detail to show close up),
  24 by default, and a step of zoom brings the camera 1.12 times nearer. The haze starts at 1.2 times the distance and
  hides everything by 3.5 times it. The keys are `[` and `]` to turn an eighth of a turn and `\` to face north: none is a
  unit's order or one the numeric keypad sends (`mappedKey`). Two fingers on a touch screen also tilt the view by
  moving up or down together. The distance is kept in the `map3dDistance` option.
- **As built (2026-11-23, #1316): drawn back, it looks down.** Drawn back from a world, the camera used to see the world
  repeat into the distance, the copies' banners piling up along the horizon. Now:
  - **The haze:** it hides everything deeper along the way the camera looks than half the world round past the focus,
    the narrower way where it wraps both ways (`sightFor`, given the world's period). The haze is by depth, as
    three.js's fog is, so on the ground, looking down, it reaches further than half the world. Drawn right back on a
    world that wraps both ways, part of the next copy ahead shows faintly at the top of the view, and a world narrower
    than the view shows a copy at either side. The haze starts at 1.2 times the distance, or halfway to where it ends
    where that's sooner. A world so small that half of it is nearer than `SMALL_WORLD` (5, the nearest the camera came
    when this was made) repeats wherever it looks, so it's seen as before.
  - **Over the land:** close in and tilted low, the camera's eye could be inside a hill or mountain behind its focus,
    so its pitch is raised as far as it must be for the eye to stand `CLEARANCE` (0.15) over the land under it
    (`clearOf`), as the view settles the camera.
  - **The lowest pitch:** 25° while the haze is as far off as close in, and higher as it's drawn in
    (`lowestPitch`), so the top of the view is as deep in it as close in: at the furthest, about 39° on a world 128
    round, or 52° on one 104 by 65 that wraps both ways. Drawn back, the camera looks down on the land rather than out
    to the horizon, as strategy games' cameras do. Brought in again, it looks down as it did until it's tilted.
    Stopping at the poles, or letting go of them, settles it again, as the world then repeats differently.
  - **The wheel** still zooms about the pointer where the camera looks down further as it draws back: the focus moves
    by as much as brings the ground back under the pointer (`CameraTarget#settle`).
  - What's drawn of a world drawn back is a fraction of what it was: on that world at the furthest and lowest, 4,488
    draw calls rather than 11,686.

### 9.2 Picking

- **A square:** a ray from the pointer meets what's shown there: the land, or the water's surface where the land is
  below it (the sea at height 0, a lake or swamp pool at its own). It's stepped against the land as it's drawn
  (`Land#surfaceAt`, since #1391), taken as no lower than the water, and refined. The point where it lands goes through `layout.tileAt`, then wraps.
- **A unit:** a ray that passes through a unit's bounding sphere picks the unit before the square.
  - As built (`markers/pickUnit.ts`, `Stage.unitAt`): the ray meets what's drawn of each square's unit (its figures,
    stand and ring, at every copy of the world drawn), and the nearest it meets picks that unit's square, before the
    ground. Units are drawn twice life size, and aircraft fly over their stands, so their figures stand over the ground
    of the square behind: a click, a GoTo's square or a tooltip there goes to the square whose unit it's on, as it's
    seen, even while the blink hides its figures (§6.3). A unit walking or fighting isn't picked. Nor is one further
    off than the land under the pointer (a hair past it, `LAND_SLACK`): one behind a hill or a mountain, which hides
    it, isn't picked through it.
- **A city:** a banner, or a city's lots, picks the city.
- **Uses:** clicks, long presses, hover tooltips and target picking (Paradrop, Airlift) all go through these, with the
  tooltip content the 2D map gives [verified: `HoverSubject` in `GamePortal.ts`].

### 9.3 Light and atmosphere

- **Sun:** one sun, high in the south-west of the default view, with a shadow map fitted to what the camera sees.
  - One map, not cascades: at the default tilt a texel is about as big on the screen at every zoom (below), and
    cascades would even it out only at the lowest tilt close in, for a shadow pass drawn two or three times, the one
    part of a frame that's slow. Decided against, 2026-12-08.
  - As built (#1424, `shadowFit.ts`): one shadow map, 2048 px a side. Its box's sides are fitted round
    what the camera sees of the land, from the sea's floor to the highest land laid, and what stands on it
    (`STANDS_OVER`), as far as the haze. It stays within the box it was before, `distance × 2.2` either way of the
    focus, but for the room steadying it takes, and as deep along the sun's light, so what's between the sun and what's
    seen still casts its shadow and the map's bias means what it did.
  - Its map covers far less of the land, so shadows are sharper at every zoom: a tree's or a waggon's has its outline.
  - The box is still a box, round a view that's wider far off than near, and far out it takes in several times the
    land that's on the screen. So the land's pieces and what's laid on them cast only where they could shade something
    seen (`shadeLand`): within `shadeReach` of what the camera sees, which is as far as the sun's light goes in coming
    down from the highest that stands on the land to its lowest. A copy of a chunk, or of what's laid on one, all
    further off than that isn't shown at all, so three.js skips it and everything on it, for the screen and for the
    shadows: a world's chunks are each copied at every copy of the world in sight, most of them nowhere near the view.
    A unit's or a city's copy likewise, by where it stands (`shadeMarker`), with room for what's over it, which is as
    big on the screen however far off (`MARKER_SHARE`).
  - When the copies of the world in sight change, as panning round its wrap does, each chunk's, overlay's and
    marker's copies are kept where they're still wanted and made only where they're new (`copiesKept`). The markers
    are put back in the order they'd be in made afresh, as that's the order they're drawn over each other in. Before,
    all of them were made again, which was most of a 200 ms frame far out.
    A copy's plants taken away are let go of on their own (`letGoOfPlantsAlone`): what three.js keeps for each mesh
    goes, and the buffer of matrices the copies kept still draw from doesn't.
  - A shadow a few pixels long isn't seen, and costs as much to draw as any other. So a chunk's plants, and a unit's or
    a city's models, cast only while something `SHADOW_TALL` high stands `SHADOW_PIXELS` of the page's pixels or more
    where they are (`shadowSeen`): a copy's plants by the nearest of them, a marker's meshes each by where it is
    (`castsNow`), those that don't drawn in a batch of their own. A mesh that can't be drawn in a batch, one playing a
    clip, casts as it did. What's laid as instances taller than that, a tall wood, a special's model or a Wonder's, is
    judged by how tall the tallest of it stands (`tallestOf`), so a Wonder casts from a little further. The land itself
    goes on casting, so hills and mountains shade as they did. It's by depth into the view, so it depends on the page's
    height and the tilt: in a view 800 px tall at the first zoom nothing changes, and tilted low the far distance has
    lost its small shadows already.
  - Further off still, where a figure would stand under `MODEL_PIXELS`, a marker's models aren't drawn at all
    (`modelSeen`, `modelsSeen`): a unit's told there by what stands over it, its flag and its label, which are as big
    on the screen however far off. A mesh playing a clip, drawn on its own, is drawn as it was.
    The models a set draws specials with likewise, its beasts and its fish, its rocks, its derricks and its crops,
    and a pond's ducks, by how tall the tallest stands, a figure's height at the least (`shadeOne`, `SPECK`): zoomed
    right out they were a few pixels each, and half the triangles drawn. So with a set that models them, a special
    square isn't marked on the land from far off, in a view 800 px tall from a distance of about 55 of the 90 it
    goes to; the built-in set's specials are part of what's laid on the land, and are drawn at any distance. A
    Wonder's model always is drawn (`stays`), as the city's buildings round it are, and a wood's plants, thinned, as
    they're the wood's colour.
  - Where everything stands is worked out once a frame (`placeAll`), but not for the units and cities standing still
    (`placeMarkers`): each copy of one is placed when it's made (`copiesOf`) and nothing moves it after. Only what does
    move is asked each frame, the units walking, the wakes, smoke and shots, and the units an idle clip is posing. Far
    out on a late game there are some 37,000 parts in 4,200 copies of markers, and asking each of them was 5 ms of a
    19 ms of script a frame: without it, the same view runs at 65 frames a second uncapped, from 49. Whatever comes to
    move a standing marker's copy after it's made, or the group they're all in, has to place it itself
    (`updateMatrixWorld`), or it's drawn, picked and labelled where it was.
  - What the markers draw together, their badges and their meshes, is gathered each frame from what each copy's
    remembered to be made of (`gatherCopies`), found the first time it's gathered, not by walking every part of every
    copy: that walk was a sixth of a frame's work far out. Whether each is shown is still asked every frame, so what
    blinks or fades is gathered as it was. And a copy none of whose models could be big enough to draw
    (`shadeMarker`, by the nearest any could be, `MARKER_REACH`) has only its badges gathered. So nothing's to be
    added to a marker's copy, or taken from it, after it's made: it's made again to change. The same far view runs at
    70 frames a second uncapped, from 65.
  - It's fitted again whenever the camera moves, turns or zooms, and when the page changes shape, and then steadied
    (`steadySides`), or every shadow's edge would crawl as the view moves, each texel covering other land than it did
    the frame before. Each way, the box is the next of a set of sizes up from what it's fitted round, each 9% bigger
    than the last (`SIZE_STEP`), and its sides are on whole texels of that size, counted from the world's origin. So
    panned, turned or tilted, a texel covers the same land until the view's changed enough for another size, when the
    map's sampled afresh once. It costs up to 9% of the shadows' sharpness each way, and 1% more triangles in the
    shadow pass on a late game; frames come as fast as they did.
  - At the default tilt, on a screen with two pixels to each of the page's, a texel of the 2048 map covers about two
    and a half of the screen's pixels each way, at every zoom: its size follows the camera's distance. At the lowest
    tilt, close in, it's seven at the bottom of the view and under one at the top, which is what cascades would even
    out.
  - On a late Civ2 game at the default view, the shadow pass draws 130 draw calls and 0.78M triangles a frame, from
    783 and 3.77M.
- **Sky:** one colour, which the haze fades into, and a light from it over the ground's (`HemisphereLight`). The
  camera never looks above the horizon (`lowestPitch`), so a sky made by code would only light the scene and be
  reflected, and every material would need balancing again for it. Decided against, 2026-12-08.
- **Haze:** by depth, into the sky's colour (§9.1). It starts past where the camera looks, so fog by height would
  show at low tilts and hardly at the default one. Decided against, 2026-12-08.
- **Tone:** Khronos's neutral tone mapping, in sRGB: the art's colours come out about as they were made, and only
  the brightest are drawn in. ACES, which it was first, darkened and deepened them, the sea most, and AgX washed them
  out. Options has the three, as "Colours on the 3D map": Neutral, Filmic (ACES) or Soft (AgX), kept as `map3dColours`
  (`gameOptions`, `coloursFor`; `TONES` in `stage.ts`), and changing it redraws the map at once. Antialiasing by MSAA,
  the canvas's own.
- **Ambient occlusion:** none. Tried in screen space on High (three's GTAO, from the frame's own depth), on a late
  game: it halved the frames a second (112 to 55 at the first zoom, 70 to 41 zoomed right out), hardly showed at its
  usual strength, and at three times that dirtied units, cities and their badges. Drawing through a target for it
  would also have High's colours differ from Medium's. Decided against, 2026-12-08.

### 9.4 Quality presets

|                           | Low          | Medium        | High                      |
| ------------------------- | ------------ | ------------- | ------------------------- |
| Render scale              | 0.75         | 1             | 1 (device pixels up to 2) |
| Shadows                   | none         | one map, 1024 | one map, 2048             |
| Vegetation                | 25%, no wind | 60%           | 100%                      |
| Terrain points per square | 4            | 8             | 8, finer up close         |
| Post                      | MSAA         | MSAA          | MSAA                      |

- **The first game** times how fast the map draws, and draws less where that's slow (`MapView3D#measured`, decided by
  `nextTrial` in `quality.ts`). High, which is all the map drew before there were any, is what it comes with.
  - It's timed once, and never where the player has chosen a quality (`measuringWanted`: `map3dQualityMeasured`, and
    whether `map3dQuality` is kept in storage, `GameOptionsRegistry#chosen`).
  - It begins once the map's all there: nothing being built, no cloud clearing, every set of models in or given up on,
    the camera still, the page in sight. Each trial is drawn every frame for half a second, then timed for a second and
    a half by how far apart the browser's frames begin, which shows a slow graphics card as the script's own time
    doesn't. The middle frame counts. A frame that leaves something to build, or has the camera moving, has it timed
    again from there, so each trial draws the same view.
  - A frame over a second late has it timed again too, as the page was probably out of sight; but the third such in a
    trial is taken as how slow it is, or a map drawing a frame every few seconds would be timed for ever.
  - Under 45 frames a second at High, Low is timed next, not Medium. Where Low is no faster by 15%, High is kept and
    nothing's said: a browser holding its frames to 30 a second (a phone saving its battery, a 30 Hz screen) draws no
    faster for drawing less, and neither does a machine slow at something else.
  - Otherwise High is timed a second time, as its first was while the game was starting, when the page is busiest: at 45
    now, or no slower than Low after all, it's kept and nothing's said. Still slow, Medium is timed, and kept where it
    reaches 45, and Low where it doesn't.
  - While it's timed, what's drawn is the map's alone (`#trial`): nothing's kept and Options isn't told. Done, the
    page keeps it (`keepMeasuredQuality`), and where that's less than High the player's told once, with where to
    change it, in a window that waits its turn among the game's notices as the help does (`sayLater`), so it never
    takes the keys from a choice or a question. A map taken down first is timed again in the next game.
  - It times what the first game opens on, which is a small part of a late game: a machine can pass and still be slow
    later, when the option is the player's to change.
  - Where the browser keeps nothing (storage blocked), it's timed in each page's first game.
  - `tools/map-bench.js` says it's been timed before it loads a save, so nothing it times has it in.
- **The option** stays the player's after that: "Detail on the 3D map" in Options (`gameOptions`, kept as
  `map3dQuality`), where the 3D map is chosen only. The map follows it as it's changed, with no new page.
- **Built so far** (`quality.ts`, `QUALITY_LEVELS`), of the table's rows:
  - Render scale, as the table has it (`pixelRatioFor`, in `MapView3D#resize`). High draws the screen's own pixels, two
    to each of the page's at the most (`MOST_PIXELS`), so a phone with three draws two, where it drew three before.
    None draws more than the screen has, as a page zoomed out has under one.
    The cities' banners are painted at the screen's pixels whatever the quality: words stay sharp.
  - Shadows: none, or one map 1024 or 2048 texels across (`Stage#quality`). No cascades (§9.3). With none, nothing
    out of sight is kept drawn to shade what's in it, no marker's drawn into a shadow map, and the map's let go of.
  - Vegetation: the share is of the plants a set's models draw, on top of the thinning by distance (`thinCopy`). The
    built-in set's plants are part of what's laid on the land, and are all drawn at every quality. Far off, where
    they're thinned to their fewest already (`PLANTS_THIN_LEAST`), every quality draws that many: they're the wood's
    colour there. No wind on Low (`blow`'s `windy`): the plants alone are still, and no frames are drawn for them
    (`swaysInSight`). A ruin's glow and a rioting city's flames go on, and frames are drawn for those as before.
  - Terrain points aren't built: every quality has the same land. Post is the same at each, the canvas's own
    antialiasing, which is fixed when the canvas is first drawn to.
- **What each is worth** (2026-12-08, the same late game as below, an M2 Pro, 1880 by 800 at 2 device pixels, the
  production build, uncapped), panning at the first zoom and zoomed right out:

  |        | First zoom | Right out | Draw calls (first zoom, right out) | Triangles (first zoom, right out) |
  | ------ | ---------- | --------- | ---------------------------------- | --------------------------------- |
  | High   | 113 fps    | 72 fps    | 517, 1,253                         | 5.2M, 7.7M                        |
  | Medium | 120 fps    | 74 fps    | 518, 1,253                         | 5.0M, 7.7M                        |
  | Low    | 134 fps    | 84 fps    | 258, 1,051                         | 2.3M, 4.2M                        |

  On that machine the shadows are nearly all of it: it isn't short of pixels, and each knob alone but the shadows
  changed nothing measurable. A machine with a weaker GPU is where the render scale is for, and hasn't been measured.

**Budget at Medium:** 300 draw calls, 2 million triangles and 512 MB of GPU memory, measured by a stats overlay in
debug mode.

- **Measured:** `tools/map-bench.js` times the built game's map in Chrome with its GPU, on a saved game: frames a
  second, script time a frame, draw calls and triangles, standing still, panning, zoomed out and turning, and the
  triangles by shader and by what they're drawn into. `--reveal` shows the whole world first, by the cheat menu's
  Reveal Map, as a late game's usually all explored. `tools/cpu-profile-summary.js` reads the profiles it takes.
  `--quality` has it draw as Options' Low, Medium or High would.
- **Memory:** the browser doesn't say what the graphics card holds, so the map reckons it from its scene (`memoryOf`
  in `memory.ts`): each mesh's points and indices once, with where each copy of one drawn many times over stands;
  each picture once, four bytes a texel and a third again for its smaller copies, or what it was given where it's
  packed or made of numbers; and what's drawn into, the canvas with its samples and depth, and the sun's shadow map.
  It's the most the scene could ask of the card, not what the driver takes: the card's given a mesh or a picture
  when it's first drawn, and all in the scene is counted, drawn yet or not, so a game's figure is only reached once
  the whole world's been looked over. A picture handed to a shader only as it's compiled isn't among its material's
  own, so what hands it over says so (`holds`: the land's detail and the fields' grain). The overlay shows it with
  the three apart, reckoned again a second on at the soonest, as the whole scene is walked for it, so it's as old as
  the last frame drawn, as the overlay's other figures are; `tools/map-bench.js` reads it from the overlay under
  `--query debug=1`, in a run of its own, as that walk is in the frames it would time.
  - On the same late game, revealed (2026-12-08), it was about 580 MB at Low, 610 at Medium and 800 at High, over the
    budget's 512 at each. At Medium the meshes were 368 MB, the pictures 181 and what's drawn into 62. The meshes and
    pictures are the same at every quality. What's drawn into is all of what High has over Medium, some 190 MB more
    for the screen's own pixels, each with four samples: on a card short of memory, Medium is worth that.
  - Of the meshes' 368 MB, 311 was what's laid on the land: 3.9 million points at 84 bytes each, 48 of them for a
    field's rows, a plant's sway and a building's walls, of which a point has one at the most. Given to the card in
    38 bytes each (`overlay/packed.ts`: those in one four numbers with which it is, which way a point faces in a byte
    each way, its colour in two bytes a part), the meshes measure about 190 MB. With the pictures, which came to
    between 165 and 200 MB from one run to the next as the models came in, that's 415 to 450 MB at Medium, within
    the budget, and about 645 at High. It's drawn as it was.
  - What's made for the card is let go of once the card has it (`onCard`), which is when it's first drawn, and made
    again from the mesh's own numbers where the mesh is given again (`Land` keeps those, as it did): so, of what's
    been in sight, the page holds no more than it did. Where the card loses what it had and is given its context
    again (`webglcontextrestored`), three.js gives it everything again from what's kept, so what's laid on the land
    is made again for it first (`giveOverlay`).
  - The pictures were next: 148 MB of the 181 was 63 of the hosted sets' models' own, 1,024 or 512 texels square.
    The map draws a person under 200 device pixels tall, so the realistic sets' textures were halved in the sets
    themselves (2026-12-09, `tools/halve.py` in each, run once: 512 and 256 texels, the owner's colours' masks with
    them), and the models look the same at that size and at twice it. The pictures are 70 to 76 MB now, and the
    whole is about 315 MB at Medium and 507 at High: within the budget at each. KTX2 (§10) would save more, with a
    decoder in the bundle and the loader taking a glTF extension it refuses now; it isn't needed for the budget.
- **Where it stands** (2026-12-08, a hex world at turn 225, an M2 Pro, 1880 by 800 at 2 device pixels, the
  production build), panning:

  |                              | Draw calls | Triangles | Script a frame |
  | ---------------------------- | ---------- | --------- | -------------- |
  | As played, at the first zoom | 266        | 2.0M      | 3 ms           |
  | As played, zoomed right out  | 1,224      | 11.3M     | 8 ms           |
  | Revealed, at the first zoom  | 585        | 5.9M      | 8 ms           |
  | Revealed, zoomed right out   | 4,441      | 47M       | 41 ms          |

  - Revealed and zoomed right out it's well over budget, at about 23 frames a second. Over half its triangles are
    the sun's shadow pass (27M): the plants' (16.5M in 1,003 draw calls) and the land's and what's laid on it (9.6M
    in 332, where 102 chunks are on the screen). Its script time is three.js's own, walking a scene of thousands of
    objects each frame.
  - With the land's pieces casting only where they could shade something seen (§9.3), copies out of reach of the view
    not shown, and copies kept as the world's copies in sight change, revealed and zoomed right out is 3,408 draw
    calls and 37M triangles at about 29 frames a second, its worst frame 114 ms where it was 211; at the first zoom,
    519 and 5.2M, at 6 ms of script a frame. As played and zoomed right out it's 925 and 8.6M. Far out it's the GPU
    that's short, not script: at one device pixel it's 43 frames a second. Most of what's left there is units and
    cities, a few pixels tall, and their shadows.
  - With no shadows cast by plants and models too small on the screen for theirs to be seen (§9.3), revealed and
    zoomed right out goes from those 3,408 draw calls and 37M triangles to 2,024 and 23M, at about 34 frames
    a second where it was 29. The first zoom is as it was.
  - With markers' models not drawn where they'd be a few pixels tall, it's 1,899 and 20M, at about 36: what's left
    zoomed right out is the land and its shadows (9M), specials' models (8M) and cities' buildings (3M). It's
    the triangles that cost there: at one device pixel it's 41 frames a second, and with half of each frame's
    script taken away, the same.
  - With the land drawn coarse from far off (§4), it's 15M triangles at about 43 frames a second, 47 turning where
    it was 33. The first zoom is as it was. That's in a view 800 px tall: it's by the page's pixels, so in a view
    over about 1,180 tall the land is never drawn coarse, even zoomed right out. Looking straight down from there,
    rivers and roads between hills are drawn as they were: the coarse land doesn't cover them.
  - With specials' models not drawn where they'd be a few pixels tall, it's 1,264 draw calls and 7.8M triangles at
    about 53 frames a second, 59 turning. What's left is the sun's shadows of the land and what's laid on it (3.5M),
    cities' buildings and fields (2.7M), the land (0.8M) and the plants (0.6M, in 684 draw calls).
  - Held to the display's 60 frames a second (2026-12-09, after the memory's packing above, the machine quiet),
    revealed: it's 60 panning at the first zoom, at 5 ms of script a frame, and zoomed right out 59 panning and 60
    turning, at 11 or 12 ms, with a frame in a hundred late. The packing cost nothing that shows.
  - **While it's built** is where frames were missed (`building`, timed by `tools/map-bench.js --reveal` from Reveal
    Map being pressed until the map's been quiet a second, so with that second in it): the whole world made in about
    4 seconds at 45 frames a second, one frame in six late, the script 15 ms in the middle frame and 50 in one in
    twenty, against the 10 ms a frame it's given to build in (`BUILD_BUDGET`). A chunk of the land was the work of a
    frame or two by itself, and made whole. Now it's made a row of its points at a time (`chunkSteps`), over as many
    frames as it takes, and one part-made when the land changes under it is begun again: the same world is 55 frames
    a second, the script 18 ms in one frame in twenty, and one frame late, for under half a second longer in all.
  - That one frame is the world arriving: about 320 ms of the map's own script, reading thousands of squares changed
    at once (`Land#changed`). Only Reveal Map does that, so it's left. Of the script's time building, a third is
    under where the ground is at a point (`landAt` in `relief.ts`, a sixth in it alone), and as much again under
    what's laid on the land: were more wanted, that's where it is, before a worker.

---

## 10. Model sets in the library

A model set is a set in the #1063 library, like a tileset [verified: `docs/asset-library.md`], with its own `kind`:

```json
{
  "schema": 1,
  "kind": "models",
  "id": "example-cc0",
  "name": "An example hosted set",
  "source": "hosted",
  "licence": { "name": "CC0", "url": "…" },
  "grids": ["square", "staggered-iso", "hex-odd-r"],
  "terrain": { "Grassland": { "relief": { "base": 0.02, "roughness": 0.01, "shape": "rolling" }, "material": "grass", "scatter": [ … ] } },
  "names": { "unit": { … }, "improvement": { … }, "special": { … }, "wonder": { … }, "building": { … } },
  "models": { "infantry/hoplite": { "file": "models/hoplite.glb" } }
}
```

- **A model** is a file (`{ "file": … }`), or, in the built-in set alone, one made by code: `{ "generate": "foot-figure",
"params": { … } }`, naming one of the built-in set's generators (a figure, a ship, a vehicle, an aircraft, a
  building, a Wonder's placeholder). The validator refuses `generate` in any other set.

- **Files:** glTF binary (`.glb`), its textures as JPEG and PNG, no bigger than the map needs: the realistic sets' at
  512 texels square, 256 for a person (§9.4), and 0 A.D.'s in atlases of up to 1,024. KTX2 (Basis) and mesh
  compression would make them smaller still, but aren't needed yet.
- **Hosted sets:** built into `dist/sets/<id>/`, hashed by content, fetched when a 3D game starts.
- **The built-in set** (MIT) holds only what's made by code: the land, the cities, and plain placeholders for units
  and Wonders (D3). Third-party models come as hosted sets of their own, each under its own licence, and are chosen
  over the built-in set's placeholders.
- **Lookups:**
  - names fall back from the chosen set to the built-in set, then to a marker;
  - the built-in set has an entry for every type Civ1 and Civ2 name;
  - a test checks this against the civilopedia's lists.
- **Licences:** each set's licence and attribution show on its library entry, as tilesets' do. A CC BY set also shows
  them wherever it's chosen.
- **Not in saves:** which set draws the map isn't kept in a save, the same as map art (#1063's decision).

**As built, first part (drawing units with a set's models):**

- **The manifest** (`packages/map-3d/models/modelSet.ts`): as above, and checked as it's read:

  - its licence, with the credit it asks for where it asks for one (`licence.attribution`, as a tileset's);
  - its credits, each naming the work, its author, a link and the licence;
  - its scale, the 3D map's squares to each of its models' units, which a model may set for itself;
  - each model's file, a glTF binary (`.glb`) beside the manifest: not the site's root, above the set, nor another
    site, nor with anything a URL reads as other than it says (`%`, `?`, `#`, a space or a control character);
  - each unit type it draws, by the engine's name for it, drawn by one of its models;
  - each plant it draws, where it draws any (`names.plant`, #1335): by the 3D map's kind (`PLANT_KINDS`: `conifer`,
    `broadleaf`, `palm`, `deadTree` and the rest, and the crops a field's sown with, `wheat`, `rice` and the rest,
    §5.4), or a kind on a terrain of its own (`Jungle:broadleaf`, the terrain
    letters only), drawn by one of its models;
  - each special it draws, where it draws any (`names.special`, §5.2): by the engine's name for the feature (`Horse`),
    or the feature on a terrain of its own (`Tundra:Game`), letters only and never a river, drawn by one of its models,
    or by a list of them a herd's beasts take in turn; never by a model that draws a plant;
  - each Wonder it draws, where it draws any (`names.wonder`, §7.6): by the engine's name for it (`Pyramids`), letters
    only, drawn by one of its models, never one that draws a unit, a plant or a special. Static: its front +z, laid by its box
    (its origin used only at sea, as its waterline);
  - what lives on a pond, where it draws any (`names.pond`, §5.3): by its kind (`POND_KINDS`, a `duck`), drawn by one of
    its models, never one that draws anything else. Static: its front +z, its origin on its waterline at the middle of
    its length, as it's laid as long as the built-in set's by the further of its ends (an origin off the middle would
    lay it shorter, and off its place);
  - each of a game's plugin's tile improvements it draws, where it draws any (`names.improvement`, §7.3): by the
    engine's name for it (`HolySite`), letters only, never one the map draws by code of its own (Road, Railroad,
    Irrigation, Farmland, Mine, Fortress, Airbase, Pollution), drawn by one of its models, never one that draws
    anything else. Static: its front +z, laid by its box as a Wonder's is. It's drawn only where the plugin gives the
    improvement a look (`improvementLooks`), which says how much room it takes and whether it clears and takes its
    ground; the model takes the look's place. So `"names": { "improvement": { "HolySite": "holy-site" } }`;
  - each of a game's plugin's natural wonders it draws, where it draws any (`names.naturalWonder`, §7.7): by the
    engine's name for its feature (`MountFuji`), letters only, never a feature the map draws already (a special the
    built-in set knows, or River), drawn by one of its models, never one that draws anything else. Static: its front
    +z, made 100 metres (100 of its units) to a square, whatever the set's `scale`, centred on its box, its foot at
    height 0, with no base under it, on an Ocean square its origin at the water's surface, its waterline. It's
    drawn only where the plugin gives the feature a look (`naturalWonderLooks`), which says it's a natural wonder; the
    model takes the look's place. So `"names": { "naturalWonder": { "MountFuji": "mount-fuji" } }`;
  - each of a game's plugin's city buildings it draws, where it draws any (`names.building`, §7.3): by the engine's
    name for the city improvement (`BeaconTower`), letters only, never one the map draws as a landmark by code of its
    own (Palace, Temple, Marketplace, Factory, Library, Colosseum, Cathedral, Granary, University, Barracks,
    Courthouse, Bank), drawn by one of its models, never one that draws anything else. Static: +y up, its front +z,
    its origin at the middle of its footprint, on the ground. It's laid by its box, whatever the set's `scale`: as big
    as fits the building's site across and deep and no taller than 1.75 of the site's width, so it's best made to the
    shape of the footing of the landmark the plugin draws it like (a Temple's is 1.25 to 1 across to deep, Barracks'
    about 1.55 to 1, a Cathedral's 1 to 1.5, deeper than it's wide). A city may have one and many cities are in view
    at once, each a copy of it, far smaller than a Wonder: so at most 4,000 triangles, 1 MB and one 512 pixel texture
    is asked of a set, which the map doesn't check. Its owner's colour isn't drawn on it, as on no model laid by its
    box: a part marked for it (`extras.playerColour`) is drawn in its texture's own colours, so a set leaves the mark
    out. It's
    drawn only where the plugin gives the building a look (`landmarkLooks`), which says how much room it takes and
    where; the model takes the look's place. So `"names": { "building": { "BeaconTower": "beacon-tower" } }`. No two
    of the sets that ship draw the same building, as with unit types (`drawnByTwo`).

  A manifest that isn't one is refused, saying why, and the map draws the built-in set's figures.

- **Loading** (`loadModels.ts`): the stage fetches the manifest, then each model that draws a unit type, a plant, a
  special, a Wonder, pond life, or a plugin's tile improvement, natural wonder or city building, glTF binaries read with
  three.js's `GLTFLoader`. Only from this site:

  - each address is checked before it's fetched (`onSite`), a redirect is refused, and each model must be beside the
    manifest;
  - a model must be whole in itself (`selfContained`: its chunks read as three.js reads them, one JSON chunk and a
    binary one, as long as it says; no `uri` anywhere in it, its buffers and images as lists, and no extensions), and
    it's parsed from its bytes;
  - what it's loaded with refuses any address but what's in the file itself (`modelManager`: this site's `blob:`
    addresses and `data:` ones), so nothing else is fetched for it, whatever it says. Nothing's sent with what's
    fetched (no cookies).

  A model's parts are its meshes, each a geometry and a texture:

  - in its owner's colour where its material says (`extras.playerColour`), its texture's alpha the mask, as `rgb ×
mix(owner, white, alpha)`. An owner's colour darker than `TINT_FLOOR` (a luminance of 0.08, in linear light) is
    mixed with white just enough to reach it (`ownerTint`), so black doesn't leave the model a flat silhouette. That
    lightens dark colours, not black alone: of the civilizations' own colours, the Zulus' near-black, the Americans'
    navy, the Carthaginians' and Romans' purples, the Malians' brown, the Celts' green and the Russians' dark red, and
    any saturated blue. The unit's flag keeps the colour as it is;
  - or cut out where its alpha is under a half (`alphaMode` `MASK`), both sides drawn;
  - from both sides where its material says (glTF's `doubleSided`), as a model made in Blender, which draws both, may
    need: a coat's single sheet, seen from inside.

  As each arrives, every unit of a type it draws is marked again with it (`UnitMarker.model`). Units of other types,
  and all of them till then, are the built-in set's figures. A set that can't be loaded is said once, and each model
  that can't be is said, its types left as they were.

- **Several sets:** the page gives the map its sets in order (`MapView3DDeps.models`), and each is loaded at once. A
  unit type is drawn by the first set's model for it: a later set's draws it till the first's arrives, or if the
  first's can't be had. Two sets may name a model the same, so each set's are kept apart by a key of their own
  (`modelKey`: the manifest's address and the model's name).
- **Drawn** (`MarkerKit.modelFigures`):
  - **Figures:** as many as stand for one unit of the type's look (D6), in its formation, merged in a mesh for each of
    the model's parts: mostly one or two, and eight for the realistic Fighter and Helicopter. Each part is drawn as
    an instance with every other unit's of the same type and owner's colour (§6.3, #1204), but while it plays a clip.
  - **Size:** the set's size, or the model's own, times twice life size and the player's choice (§6.2).
  - **Where:** on the built-in set's stand, and behind its wall when fortified. A ship sits on the water in its
    ripples, with no stand.
  - **Colour:** `TintedMaterial` (`markers/tinted.ts`) mixes the owner's colour in. It's a class of its own, so a
    unit faded as it arrives or falls keeps its colour.
  - **Flags:** a unit's flag and labels stand over what the model reaches.
- **Asking for one:** `?models=` with a manifest's path on the site draws with that set instead of the ones that ship,
  for trying one out (`map3dModelsAsked`). It's read as the browser reads it, and taken only if it's a path on this
  site, however it's spelled.

**As built, second part (the sets that ship):**

- **0 A.D.'s ancient units** ([civ-clone/models-0ad](https://github.com/civ-clone/models-0ad), CC BY-SA 3.0, adapted
  from Wildfire Games' art):

  - 29 models, each drawing a unit type: Spearman, Archer, Swordman, Pikeman, Horseman, Chariot, Elephant, Catapult,
    Caravan and Trireme, and the Three Kingdoms scenario's Migrants, Halberdier, Crossbowman, Lancer and Tower Ship
    from 0 A.D.'s Han, each posed as it stands still, from one atlas (and a second for what's see-through); and the
    Norman Conquest campaign's fourteen, 0 A.D.'s bodies and horses in helms, mail, shields and banners made for them
    there (`tools/norman.py`);
  - 18 drawing trees and plants (§5.2), 6 drawing Wonders (§7.6) and 2 drawing that scenario's buildings (§7.3),
    the Beacon Tower and the Ancestral Shrine;
  - about 18 MB in all.

- **Realistic units made for civ.one**
  ([civ-clone/models-realistic-cc0](https://github.com/civ-clone/models-realistic-cc0), CC0 1.0: generated with Meshy
  (but for the Frigate and the Settlers' shovel, from Meshy's community), with Lucian Pavel's Lowpoly Molotov and Poly
  Haven's Wooden Handle Saber, by Ulan Cabanilla):

  - 20 models, each drawing a unit type: Settlers, Warrior, Knight, Explorer, Sail, Crusader, Musketman, Rifleman,
    Cavalry, Dragoon, Alpine Troops, Partisan, Spy, Marine, Engineer, Bomber, Stealth Bomber, Frigate, Ironclad and
    Transport;
  - 12 drawing specials: three horses, a bison, a caribou, a fox, a tuna, gold quartz, ironstone, a mulberry for silk,
    a grapevine for wine and a derrick for a swamp's oil;
  - 11 drawing Wonders (§7.6);
  - about 15.5 MB in all, and 9.3 MB more for the rigged copies of those that have clips (2026-12-09, textures halved).

- **Realistic units adapted from their authors'**
  ([civ-clone/models-realistic-by](https://github.com/civ-clone/models-realistic-by), CC BY 4.0, from Sketchfab, but
  for the Paratrooper, generated for civ.one under the canopy from Sketchfab):

  - 29 models, each drawing a unit type: Diplomat, Paratrooper, Fanatic, Mech. Inf., Cannon, Artillery, Howitzer,
    Tank, Freight, Nuclear, Cruise Missile, Fighter, Helicopter, Stealth Fighter, Galleon, Destroyer, Cruiser, AEGIS
    Cruiser, Battleship, Submarine and Carrier; Religion's Missionary, Great Prophet and Inquisitor; and the Great
    people add-on's Great Scientist, Great Engineer, Great Merchant, Great Artist and Great General;
  - 13 drawing specials: an elephant, an elk, a seal, a pheasant, a blue whale, wheat, canna lilies for spice, a log
    pile for a grassland's shield, crystals for gems, a banana for fruit, coal, a date palm for an oasis and a pumpjack
    for oil;
  - 11 drawing Wonders (§7.6);
  - about 16.7 MB in all, and 5.3 MB more for the rigged copies of those that have clips (2026-12-27).

  The realistic ones are reduced from far finer models, each to a few thousand triangles, with its colours baked into
  one texture (JPEG, 256 px for people and 512 px for the rest), and a second, of up to 256 px, where a prop was put
  in (such as the Partisan's molotov, the Diplomat's hat, the Paratrooper's canopy, the Fanatic's and the Inquisitor's
  torch, the Riflemen's, Marines' and Alpine Troops' rifles, the Musketmen's musket, the Cavalry's sabre, the
  Dragoon's carbine). Each ship floats with its waterline at its origin, and each but the people has a scale of its
  own, so all sit beside each other and 0 A.D.'s units. Each takes its owner's colour on one part, such as a coat, a
  sail, a band along a hull or the wingtips (the Great General on two, his uniform and his lance's pennant): a
  material of its own says so (`extras.playerColour`) over the faces that take it, with a PNG at half the texture's
  size, grey where the colour goes, whose alpha is the mask. The map tints each such material, however many a model
  has. The Paratrooper, canopy and all, is as tall as the Knight.

  Each is a dependency of the renderer, pinned by its commit in the lockfile. One package here
  (`packages/models-hosted`) declares the three (`civ-clone.hostedModels`), and gives the page them in order, 0 A.D.'s
  first (`hostedModelSets`). No unit type is drawn by two.

- **The build** (`tools/lib/hostedSets.js`) copies each set's models beside the page as
  `dist/sets/<id>.<hash>.<name>.glb`, each as its manifest's SHA-256 says it is, and its manifest, naming them so, as
  `<id>.<hash>.json`. The hash is the manifest's, so the browser keeps them until the set changes. The set's files from
  before are removed by name, and the package is told where each manifest is (`modelSets.js`).
- **The page** draws with them on the 3D map, unless `?models=` asks for another.
- **The library** lists each, where the 3D map is chosen, under Units on the 3D map. It says it comes with
  civ.one, its licence, linked, and the credit it gives (`licence.attribution`). Under it, a list the player opens
  names every work the set's made from (`credits`): each work linked, its author, and its licence, linked.

**As built, third part (clips, 2026-11-23): units walking.** A model may have a rigged copy that plays clips, beside it
in its set (plan 2.2). It's in the model's entry:

```json
"partisan": {
  "file": "models/partisan.glb",
  "rigged": {
    "file": "models/rigged/partisan.glb",
    "sha256": "…",
    "clips": { "idle": "idle", "move": "move", "fight": "fight", "die": "die" },
    "shots": { "fight": [{ "at": 0.5, "joint": "prop" }] }
  }
}
```

- **The rigged copy** is posed as the model stands (its bind pose), so the two can be swapped without a jump, but for
  the Settlers' shovel, which their rigged copy shows only in `work`, so it's gone while they're drawn with it
  (civ-clone/models-realistic-cc0#54). Each person or animal in it is a skin with a skeleton of its own, and a part
  with none, such as a cart's wheel, is moved as a node is. It has at most four joints to a point, and no clip moves
  it off where it stands.
- **The roles** are `idle`, `move`, `fight`, `die`, `work` and `settle`. `clips` names the clip in the file that each
  role plays. `idle`, `move` and `work` loop; the rest play once, and `die` holds its last frame (`clips.ts`).
- **`shots`** say when, in seconds into a role's clip, a shot leaves, from which joint, and what it is (`kind`, since
  the sixth part: `bottle`, `arrow`, `bullet`, `shell` or, since plan 2.4's fifth part, `stone`, or, since its ninth,
  `bomb`, a bottle where it doesn't say). The map draws it flying
  from that joint to its target, as its kind flies. A shot may be given only in a role that has a clip. The set says
  what flies, as its model knows what it holds, not the unit's type.
- **`strikes`** say when, in seconds into a role's clip, its blow lands, hand to hand, where it lets nothing fly: the
  Fanatic's torch thrust, `"strikes": { "fight": 0.5 }`, or the Cavalry's sabre slash, the Knights' lance thrust and
  the Crusaders' sword cut, 0.55. Without one, the blow falls a fifth of a second in, which only a quick jab fits.
  Given only in a role that has a clip, after its start and no later than its clip's end, to a thousandth of a second,
  as a file keeps clip times in 32 bits.
- **Checked as it's read** (`modelSet.ts`): its file as a model's is, a name for each clip, each shot's time, joint
  and kind, of those the map draws, and each strike's time, over 0, in a role with a clip. A clip for a role the map
  doesn't play, as a later one may, is left out. One the map can't play is dropped, and its model's drawn as it
  stands, the rest of the set as it is.
- **Built** (`tools/lib/hostedSets.js`): copied beside the page with its model, as `<id>.<hash>.<name>.rigged.glb`,
  as its SHA-256 says it is, the manifest naming it so. The deploy keeps it for one more deploy, as it keeps the
  model (`setsAskedFor`).
- **Loaded** (`loadModels.ts`) once its model's drawing, with every check the model has. One that can't be had, names
  a clip its file hasn't, has a clip moving a node it can't find by name (as each figure's copy finds it), or a blow
  landing after its clip's over, is said, and the model's drawn as before.
- **Drawn:** a unit at rest is drawn with its model's parts, merged, as before, but for one idling near the camera
  (the fifth part, below). A walker, or a unit fighting or
  fading out, which the stage draws as one, is drawn with the rigged copy (`MarkerKit#rigFigures`): each figure a copy
  of its own, its skeletons its own, in its owner's colour as the model's are. Each skinned part's bounds cover every
  pose its clips take it to (`boundClips`, since the fifth part), so it's drawn, and casts a shadow, only where it's
  seen, and a part moved as a node is culled by its own bounds wherever it's moved. Each
  copy of the world's has a copy of its own (`copyOf`, with `SkeletonUtils.clone`), and
  its skeletons' textures are let go of as it's taken away (`letGoOfSkeletons`). Copies made afresh, as the copies of
  the world in sight change, are posed as the others were.
- **Walking:** as it goes, its figures play `move`, their legs keeping up with how far it's gone: a second of the clip
  for every two squares (`STRIDE`), so twice as quick as it's made at a player's quarter of a second a square, quicker
  for a rival's or a quick walk, slower as it gets going and stops. Each walk starts the clip from its start, and a
  squad's figures are 0.13 s apart. Waiting where it's come, or fighting, it stands as its model does, till `fight` and
  `die` are played. The Partisans' was the first; the Riflemen's, Musketmen's and Marines' followed, then the
  Explorers', the Spies', the Fanatics', the Warriors', the Engineers', the Alpine Troops', who glide on skis, and the
  Paratroopers', who swing with their canopies about their planted feet. Their swing takes a second, since
  models-realistic-by 8634a6cf (it took 2.4): half a swing for each square's width they go, so a walk from square to
  square across their sides ends upright, on squares, diamonds and hexes alike. A step to a corner, √2 as far, or one to
  or from a city, which units stand in front of, still ends part-way through it, as other units' walks do, and eases
  from there into how they idle (below). The Cavalry's followed, since models-realistic-cc0 9b87297e, who trot: horse
  and rider are one figure, one skin, its root joint the horse's (`mount_hips`), which needed nothing here, as nothing
  looks for a joint of its own by name, only a shot's, as its manifest names it. The Dragoons' followed, since
  models-realistic-cc0 97fec702, who trot as the Cavalry do, with the same keys, and the Knights', since its b0d0b355,
  who trot under their horses' caparisons, which drape as they fall, and the Crusaders', since its feea69af, who trot
  and drape as the Knights do. The Settlers' followed, since its b3cbd69a: a man, a woman and a boy, each a skin of
  their own, pulling a handcart whose wheels turn as it goes, the cart and wheels moved as nodes. That needed nothing
  here. Their `work` and `settle` clips are in the set, but the map doesn't play them yet (#1447, #1448).
- **Setting off and stopping** (#1410): short of its stride, as it gets going and as it stops, its figures play
  `move` over `idle`, as far as it's short (`Walker#stride`, its speed over its full pace unhurried; `ClipUnder`).
  So they ease from how they idled on the square they left into their walk, and from their walk into how they'll idle
  on the square they come to, rather than snapping. Their idle is by the clock and the way into it that square idles
  by (`idlePhase` of the walker's `stance`), so the square, marked again once it's there, idles on from where the
  walker left off. Where that square doesn't idle (`#idlesAt`, as `idleSquares` has it: too far from the camera, as
  at the default zoom), they ease from and to standing as the model does, as the square's drawn; so does a unit
  with no `idle`. Which it is is decided once, as each ease begins (`#eases`): a square idling only as it was, a
  little further out than one may start to, or a camera moved meanwhile, doesn't switch it mid-way. It eases as the
  walk gets up to full pace and slows from it, over its ramp: a tenth of a second for the player's own units, a
  twentieth for others', and half that at the quicker pace. A hurried walk, a long GoTo or a railroad trip, gets up
  to full pace quicker, so eases quicker: within a frame for the longest. Waiting for its patch, it stands as
  before.
  - **Steps joined:** its stride is its speed over its full pace unhurried, so a long walk joined, hurried, stays in
    its stride, as does one joined in its stride at a quicker or slower pace, as the player changes it (its full pace
    is the slowest of its steps'). One joined as it stops eases on into the square it was easing into, with no
    jump, till it's back in its stride, and only then into where it's bound now: a walk's `stance` moves on only at
    its stride's fullest. A step joined at a slower pace as it eases, though, puts it further into its stride at
    once, and its stop at a quicker pace after that eases over only half its ramp: rare, as the player changes pace
    mid-walk.
  - **Why:** between the end of a walk and the square's idle, most units' legs jumped 20° to 80°. The Riflemen's and
    Musketmen's rifles, carried turned right round as they walk (162° and 171° from how they hold them idling), now
    swing round rather than flip.
- **Since:** `fight` with its shots, and `die`, on the battles' own frames (the fourth part, below); and `idle`,
  with frames drawn for it (the fifth).

**As built, fourth part (clips, 2026-11-23): fighting and falling.** A battle whose fighters are drawn with rigged
copies is paced for their clips (`clipPace` in `battles.ts`), as the stage says what each plays (`Stage#rigFacts`): how
long each role's clip is, its shots, how many figures, and how far apart in a clip. A battle neither of whose fighters
has a clip to play is paced as before.

- **The attacker** plays `fight` from the start. Where its clip has shots, it stands where it is to shoot rather than
  lunging (`lunge` 0), and the blow falls as its first figure's first shot lands, the shot's time in the clip and its
  flight after (a bottle's 350 ms; each kind's since the sixth part). Where it has none, it lunges, and the blow falls
  when its clip says it lands (`strikes`), arriving at the edge of the square it attacks then, or a fifth of a second
  in, as before. In a battle twice as quick, the blow's half as far in, as its clip plays twice as quick. It's drawn
  till its last figure's clip is over, or the battle is.
- **The loser** plays `die` from the blow: the defender where it stood, or the attacker where it is, lost. It stays
  solid till its last figure has fallen (`falls`), then fades in its puff of smoke as before.
- **A squad's figures** are 0.13 s apart in a clip that loops, as walking, and each 0.13 s behind the one before in a
  clip played once (`poseFigures`), so none is ahead of the blow, and the battle waits for the last.
- **The Partisans' battle,** a throw half a second in and a fall of 1.5 s, takes 3.2 s won, against 0.8 s for a battle
  without clips; twice as quick, as the player can choose, its clips play twice as quick and it takes half as long.
  An attacker's drawn till its last shot has landed and burst, won or lost: lost with no `die` clip, it fades as it
  would, then is drawn as nothing till then. A unit's battles too far behind (§8.2) are over at once when they're more
  than two seconds behind, or two of the longest battle, the new one or one its units are in, where that's longer, so
  an attacker attacking again waits rather than cutting a long battle short.
- **Shots** (`shots.ts`): each figure's leaves the node its clip names (found as three.js names it, and checked as the
  clip's tracks are), as that figure's clip comes to it (by the battle's clock since the sixth part), from where the
  node is as the figure's posed then
  (`Stage#jointAt`, `jointOf`). It flies the short way to the square attacked, over the world's seam or not, in an arc
  (`SHOT_ARC`), landing by the loser's feet, a squad's a little apart (`SHOT_SPREAD`), each on the side its figure
  stands across the squad (`acrossSquad`), so none cross (#1405). Where it lands, it bursts in a puff of smoke of its
  own (`HIT_PUFF`, half a second). The Partisans' is a bottle, alight at its neck, tumbling end over end
  (`Stage#shot`). A battle ended at once takes its shots and their puffs with it. An attacker not drawn, as with units
  hidden (`t`), throws nothing that's drawn: its shots wait till it is (#1403).

**As built, fifth part (clips, 2026-11-24): idling.** Units near the camera, with it close in, play `idle` where they
stand. The map used to draw a frame only when something changed; while units idle, it draws frames for them.

- **Which** (`idling.ts`): those on squares within 1.6 of the camera's distances of its focus, the short way round the
  world, on the screen or within half a square of it, with the camera 12 or closer. Those idling go on to twice its
  distance, a square and a half off the screen, and 14, so one at an edge doesn't swap back and forth; with none
  idling, none go on further. Further off, the
  motion's too small to see, and they stand as their models do.
- **None idle** with motion reduced, with units' moves not shown (Options), or without frames to play them in. Turned
  back on in Options, or motion no longer reduced, the map's drawn again at once, so they idle from then rather than
  from the next thing to draw a frame (#1340: `walks.onChange`, and the media query's `change`).
- **Drawn** (`Stage#idle`): a stack starts idling drawn afresh with its model's rigged copy, as a walker is, four at
  most a frame (`idleChanges`), the rest the next. Each is posed by the clock, each stack its own way into its clip
  (`idlePhase`), a squad's figures 0.13 s apart. One no longer near stands again, drawn with its model's parts, merged.
  One fading is left as it is till it's solid. Marked again while idling (its unit hurt, say, or the ring moving), it
  idles on, as far into its clip as it was. A rigged copy that arrives once its model's drawing tells the view again
  (`Stage#loadModels`), so units near the camera start idling then.
- **Beasts on specials** drawn by sets' models (§5.2) idle too, and the frames go on for them as for units. Whatever a
  special's drawn with whose rigged copy has an idle clip is a beast here: oil's pumpjack nods as one, since
  models-realistic-by eac56e37.
  - **Which** (`idlePoints`): as a stack on its square would, the nearest the camera's focus first, 24 at most
    (`SPECIAL_IDLERS`), those idling before those just come as near; each a rig of its own (a skeleton, or, as the
    pumpjack's, parts moved as nodes), and a herd's several.
  - **Drawn** (`Stage#idleSpecials`): its copy in its chunk's instanced draw hidden (its matrix, which every copy of
    the chunk shares, emptied), and its model's rigged copy drawn in its place at every copy of the chunk, from the
    start of its idle clip, which stands as its model does: each of the eleven shipped rigs, posed there, takes the same
    box as its model, in the same units and on the same origin, so it's drawn with its model's own matrix. Four start
    a frame at most. One no longer near stands again, its matrix put back.
  - **Kept** by where it stands (`beastsLaid`: the model's id and its place on the land), so one idling idles on, as
    far into its clip as it was, however often its chunk's laid again (a road built on the square beside it, say); one
    moved (a road on its own square takes room from it) or gone stops. A rigged copy's loaded for each model that
    draws a special, once the model's drawing.
  - **Not in step:** each stands as its model does a while of its own, up to 2 s (`BEAST_STAGGER`, by its key), before
    its clip plays, so a herd that begins together doesn't graze as one.
  - **Bounds:** its rigged copy's are worked out as it's loaded, as far as its clips take it (`boundClips`), as a
    unit's are, so none's measured afresh as it's first drawn.
- **Frames:** while any idles, frames are drawn for them about 30 a second (`IDLE_FRAME`, timed by when the
  browser's frames begin), the screen's others passed over. Such a frame only poses them and draws the scene: the camera, the land, the banners, the minimap and the rest
  are as they were. One asked for meanwhile, by anything that's changed, is drawn whole at once. Once none idle, the
  frames stop. The blink's tick (§6.3) asks for one such frame too, as only its unit's figures have changed.
- **Bounds** (`markers/rigBounds.ts`): a skinned mesh's own are its bind pose's, worked out once, so rigged copies
  weren't culled at all: each was drawn wherever it was. A rig's are now worked out as it's loaded, from the model's
  stance and every tenth of a second of each clip, and a tenth more, and taken by its copies, so one off the screen
  isn't drawn, nor its shadow unless that falls on the screen, and a click tests a box before its points. They're worked out by its bones,
  not its points: each point a bone moves lies within a reach of it, as far as the furthest it moves lay from it as
  the model stands. That takes a few milliseconds a rig, where every point at every pose took a twentieth of a
  second.
- **What it costs** (an M2 Pro, a late-game save with every land unit drawn as the Partisans, 1,440 × 900): before
  bounds, every land stack drawn with its rigged copy took 20 ms of the main thread a frame, in sight or not. Now an
  idle frame takes 1.5 to 2.3 ms, with the camera at its closest and at 12, round the busiest stretch of units: about
  7% of the main thread at 30 a second, nearly all of it drawing the scene again. A whole frame there, the camera
  moving, takes 2 to 5.6 ms.

**As built, sixth part (clips, 2026-11-24): what flies.** A shot says what it is (`kind` in the manifest, above), and
each kind goes as it would (`SHOT_LOOKS` in `shots.ts`):

| Kind     | Flies  | Arc, each square | Drawn                                                 | Leaving                           | Landing                                       |
| -------- | ------ | ---------------- | ----------------------------------------------------- | --------------------------------- | --------------------------------------------- |
| `bottle` | 350 ms | 0.25             | a bottle, alight at its neck, tumbling                |                                   | a puff, as a fallen unit's                    |
| `arrow`  | 450 ms | 0.2              | a shaft and its head, pointing the way it goes        |                                   | a puff a third as big                         |
| `bullet` | 80 ms  | none, straight   | a bright streak trailing it, pointing the way it goes | a flash, and smoke a third as big | a puff a third as big                         |
| `shell`  | 700 ms | 0.35             | a dark ball                                           | a flash, and smoke most as big    | a burst: a flash, and a puff 1.6 times as big |
| `stone`  | 650 ms | 0.5              | a rough grey stone, tumbling                          |                                   | a puff a little bigger than a fallen unit's   |
| `bomb`   | 300 ms | none, straight   | a dark round-ended bomb, pointing the way it goes     |                                   | a burst: a flash, and a puff 1.4 times as big |

- **Pacing** (`clipPace`): the blow falls as the first shot to land lands, each as long after it leaves as its kind
  flies, so a bullet that leaves after a bottle can land first. The battle's drawn till the last shot's puff is over
  (`shotOver`); the smoke where each left, 400 ms (`MUZZLE_PUFF`), is over before it.
- **A squad that loses,** with a `die` clip, falls at the blow, which a bullet can bring before its last figures have
  fired. Shots leave by the battle's clock (`Fighter.fought`), not the clip a figure plays, and each figure fights on
  till its own fall begins, a little behind the one before (`poseFigures`' `before`): so each fires what its clip has
  before the blow, from where it aims, and none what its clip has after (`shotsFired`). With no `die` clip, it fades
  as before, firing every shot.
- **Drawn** (`#placeShots`, `Stage#shot`, `Stage#puff`): each points the way it's going (`shotHeading`), the arc's
  tangent, but for a bottle and a stone, which tumble, and a shell, a ball. The smoke where it leaves a muzzle is
  timed from when it left, so a bullet that leaves and lands between one frame and the next still shows it. A flash is
  the young smoke alight, gone a third of the way through its puff. A puff takes a size, and whether it flashes.
- **The Partisans' bottle** goes as it did: none of its numbers changed.
- **Rifles:** the Riflemen, Musketmen and Marines have rigged copies since models-realistic-cc0 d1851f9d, and the Alpine
  Troops since its 9ce1b464, and the Dragoons, from the saddle, since its 97fec702, which needed nothing here. Each
  fires a bullet from its rifle's or carbine's muzzle (`muzzle`, a node under its weapon) about half a second into its
  `fight`, the Marines three a sixth of a second apart, though Marines that attack and lose fire only the first, as the
  blow comes as it lands (`shotsFired`). Cannons fire once their models have rigged copies whose `fight` clips say so.
- **The Paratroopers' gun:** their rigged copies, since models-realistic-by 7fd50670, fire three bullets a sixth of a
  second apart from the hip, from 0.5 s into their `fight`, though, as the Marines, one that attacks and loses fires
  only the first. Their `muzzle` hangs from the chest joint, with no `prop`, which needed nothing here either: a
  shot's joint is found by its name (`jointOf`).

---

## 11. Everything the 2D map shows today (parity)

The 3D view must show all of this before it stops being experimental:

| 2D today                                                   | In 3D                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Terrain, coast, rivers, specials, huts                     | §4, §5                                                                                                                                                                                                                                                                                                                                 |
| Never-seen squares and the edge of what's been seen        | §4.5                                                                                                                                                                                                                                                                                                                                   |
| Roads, railroads, irrigation, mines, fortresses, pollution | §5.4                                                                                                                                                                                                                                                                                                                                   |
| Units, stacks, statuses, the owner's colours               | §6                                                                                                                                                                                                                                                                                                                                     |
| The active unit's marker and blink                         | §6.3                                                                                                                                                                                                                                                                                                                                   |
| Cities, sizes, disorder, the owner's colours               | §7                                                                                                                                                                                                                                                                                                                                     |
| City names and banners, with their tooltips                | §7.5, §9.2                                                                                                                                                                                                                                                                                                                             |
| Yields (`y`)                                               | a token for each kind a square yields, with how many where there's more than one, standing in the world over each square, facing the camera, shrinking with distance (as strategy maps show them): the map's own drawings for food, production and trade, and for others the 2D map's icons (the map's pack's own, or the interface's) |
| Hiding units and cities (`t`)                              | §6.3                                                                                                                                                                                                                                                                                                                                   |
| Target picking and long press                              | §9.2                                                                                                                                                                                                                                                                                                                                   |
| The unit menu on right-click (modern interface, #808)      | the same menu, for the unit or square picked (§9.2)                                                                                                                                                                                                                                                                                    |
| Zoom, and its option                                       | the camera's distance, kept per view                                                                                                                                                                                                                                                                                                   |
| Changing the art mid-game                                  | changing the model set hands the game over to a new page with it, as an art change that can't be made in place does (#1118)                                                                                                                                                                                                            |
| Waiting for the next turn (`setWaiting`)                   | tooltips stay shut, as on the 2D map, which has no cursor or dimming of its own for it; the page's banner shows over either map                                                                                                                                                                                                        |

---

## 12. Testing

CI has no GPU, so the logic is kept apart from the drawing and tested headless:

- **Layouts:**
  - a square's middle round-trips;
  - neighbours share edges;
  - copies of the world line up;
  - each layout agrees with the 2D projection's outline where it has one (isometric, hexagonal), and with its
    footprint's box on the square grid.
- **Relief:**
  - it's deterministic;
  - it's continuous across square edges and across the world's seam, checked by sampling both sides;
  - an `Unknown` square is flat whatever its neighbours are.
- **Scatter, sprawl and Wonder sites:**
  - they're deterministic;
  - a city keeps its lots as it grows;
  - nothing is built on water, but a Harbour's docks and a `harbour` Wonder, or on a Wonder's site;
  - a Wonder doesn't move when the city grows.
- **Pacing:** in scripted event and patch sequences:
  - a patch is held until its animation ends, and no longer;
  - GoTo steps join;
  - reduced motion applies everything at once.
- **Camera and picking:**
  - over a known height function, the sea at 0 and a lake at its own height, a ray picks the right square at every
    yaw and pitch, the water's surface where the land is below it;
  - the minimap's four-sided view outline is right.
- **Map events:** a worker-client suite, like the battle sound's. A move the player can't see sends nothing.
- **What's drawn:** a debug page (`dist/map3d-debug.html`, plan 1.1b) that draws a seeded, made-up world on any grid,
  for screenshots in a browser at each slice, with the place it looks at kept in its address. With `?gallery=1` it lays
  out every unit type the built-in set names, rather than its seeded cities and units, and with `?yields=1` it shows
  what each square yields, made up. Under `?debug=1`, a game on the 3D map and the debug page have a stats overlay
  (frame time, draw calls, triangles, GPU memory, chunks waiting). Pixel comparisons can come later, if CI gets a
  software GPU.

---

## 13. Not in this design

- a 3D minimap;
- day and night, seasons, weather;
- WebGPU, which three.js can target later behind the same view;
- importing Civ5's own models (#101);
- terraforming and building animations, beyond fading in and out;
- one unit per square (1UPT) rules. Those are the engine's; the view would draw them as it is.

---

## 14. What a player will see

Options has **Map: 2D or 3D**, 2D as it comes (plan M7). The 3D map:

- shows the same game, with land you can turn around and tilt;
- shows units walking, sailing and fighting;
- shows cities that grow from huts to towers, with Wonders on the land around them;
- carries the same windows and keys.

A machine without WebGL2 isn't offered it, unless it's chosen already, so it can be chosen back.

**As built** (M7):

- **The option** (`map`, `MAP_OPTION` in `packages/client/lib/map3dOptions.ts`), Options' Map, first on its Map tab
  (`mapRows`). Read once a page, as it first asks (`map3dHere`), as what's drawn keeps its picture (`useDrawnArt`):
  - **from the main menu,** choosing the other map loads the page again at once, as a theme with other art does;
  - **during a game,** the game is handed over to a new page (`handOverGame`, #1118), saved and loaded again on the
    other map. Where it can't be now (waiting for the turn, or a game being watched), a hint says the map changes the
    next time the page loads, or the game is left for the menu, which then takes a new page (`map3dChoiceWaits`).
- **The 3D map's own options** (unit size, how units move, detail, colours, grid lines) are on Options' 3D map tab,
  shown where the page draws on it, or at the menu where it's chosen (`map3dOptionsApply`); its sets in the library
  where it's chosen. Options' other tabs are Game, Map, Interface and Sound (`packages/menus/lib/optionTabs.ts`).
- **`?3d=1` is gone.** `tools/map-bench.js` chooses the map in the options it sets before loading its save; `--2d`
  chooses the 2D map.
