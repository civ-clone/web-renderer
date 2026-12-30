# Frontend UI

## Purpose

The frontend is responsible for rendering, input capture, and player interaction windows while backend remains authoritative for game logic.

Primary files:

- `src/js/frontend.ts`
- `src/js/interfaces.ts` (the interfaces civ.one offers)
- `packages/*`, one workspace package per part of the frontend (see Packages below)
- `packages/game/bootstrap.ts` (page start-up), and the rest of `packages/game/` (one game)
- `packages/menus/components/*` (the menus, options and saves), `packages/hud/components/*` (the actions, notices, top bar, sidebar lists, unit and map tooltips around the map), `packages/reports/components/*` (the reports, the Civilopedia, the Hall of Fame and the game's end) and `packages/map/components/Map/*` (the map's layers)
- `src/css/app.scss`, civ.one's stylesheet: the themes, and each package's own partials (`packages/<name>/styles/`)
  in cascade order

## UI composition model

- Mixed rendering approach:
  - Canvas for world/map layers and minimap.
  - HTML/dialog-based windows for reports, menus, prompts, and forms.
- `GameSession` (`game/GameSession.ts`) coordinates both modes for a game.

## Lifecycle (high level)

`bootstrap.ts` runs the page-scope steps (1–5, the `chooseFromList`,
notification and `saveGame` receivers, and 9); `game/GameSession.ts` runs the
rest for each game.

1. Read query parameters (`?debug=1` turns on local-player automation and the UI
   stress runner, see [`ui-stress-harness.md`](ui-stress-harness.md); `?cheat=1`
   shows the cheat menu items). Which map a game is drawn on is Options' Map,
   2D or 3D, read once a page (`map3dHere`), see
   [`3d-renderer.md`](3d-renderer.md) §2.4 and §14.
2. Decode the tileset's sprites (`assetStore.load()`, #730), so nothing is drawn
   before they are there, then verify assets via `assetStore.hasAllAssets()` and
   configure cursor.
3. Initialize i18n (`i18next` + browser language detector).
4. Bind global key handlers: Ctrl/Cmd+R asks before reloading, and so does F5
   until a game starts (in a game F5 is the Trade report).
5. Set the default client options (see below), read any save waiting to be
   loaded (`readPendingSave`, forgotten once its load is sent), and build `TitleMenu`, or `MainMenu` under the
   classic interface (#749).
6. Receive initial `gameData`: show the welcome window (new games only), turn on
   the leave guard, and build `World`, `GamePortal` with its layers, `Minimap`,
   the action panels, `GameMenu` and the details panels.
7. Handle the patch stream (`gameDataPatch`), turn hand-over (`turnEnded` shows
   a "waiting" banner until `turnStarted`), `chooseFromList`, notifications and
   `saveGame`.
8. Convert keyboard/mouse interactions into backend `action`/`cheat` messages.
   A unit's actions are only requested (`unitActions`) when it becomes active
   (#323).
9. Last, if a save was waiting, send it to the worker with `load`. Every
   handler has to be listening first, because `gameData` follows at once.

Patches are applied to the object map and rebuilt by `IncrementalReconstituter`,
which refills only the objects whose ids a patch changed rather than the whole
game (#322). Input-critical state is updated on every patch; rendering is
coalesced to one run per animation frame.

## Interfaces and themes

Each interface is a package of its own (#825): `packages/interface-modern/` and `packages/interface-classic/`. Each holds its
manifest (#824) and an `index.ts` that provides the pieces it uses to the slots and registers the manifest. A theme
(#167) carries no layout. An interface carries the layout and names the theme it comes with, which the player's own
choice of theme outranks.

An interface also brings its theme (#861): its `index.ts` registers it with `registerTheme` (`widgets/lib/theme.ts`),
and its tokens are in its own `styles/` (`interface-modern/styles/_slate.scss`,
`interface-classic/styles/_civ1-classic.scss`), which `src/css/app.scss` puts on `:root`. Options lists the themes registered, in order. The one registered as the
default (Slate and brass) is the one `app.scss` draws on `:root` with no `data-ui-theme`; the others are named by it.

- **Slots** are parts of the interface with more than one implementation. Shared code calls `defineSlot` where the part
  is put together, such as `reports.ts` (in `packages/client/lib`), and uses whatever the interface in use provided. A manifest's `slots` says
  which implementation to use.
- **Features** are behaviours inside a shared component that an interface has or doesn't, read with `hasFeature`.
- **What's its own:** a window or map piece that only one interface uses lives in that interface's package
  (`components/`): the modern report tables, title menu, setup form, city layout, choice windows, notification rows and
  Next Turn button, and the classic
  reports, main menu, setup window and build list. The `packages` test holds it. The building blocks (`platform`,
  `client`, `assets`, `widgets` and the `component-*` packages) stay shared, as any interface can build on them, and a piece a second interface wants moves to
  a shared package. Each slot is typed by what its callers need (`Opened`, `CityScreen`, `TitleScreen`), so shared
  code names no interface's pieces. What a slot opens comes back as an `Opened` (`platform/lib/opened.ts`, #2184), which
  can be closed and says when it has been, whatever it's made of.
- **Boundaries:** nothing depends on an interface, an interface doesn't depend on `game`, and only
  `src/js/interfaces.ts`, which `frontend.ts` loads and which lists what civ.one offers, imports one. The first it
  lists is the default (`defaultInterface()`).
- Only Options asks which interface is in use. `interfaceManifests` holds that, and `packages` the boundaries.
- An interface that's renamed lists its old ids in its manifest's `formerly`, so stored choices and old links still
  find it: `new` is now `modern`.

A new interface is a package beside these two, with its manifest and an `index.ts` providing what it fills its slots
with, a line in `src/js/interfaces.ts` and one in the root `package.json`. Test suites import `tests/ui/lib/interfaces.ts` straight after `./lib/dom`
to register them as the page does.

## Packages

The frontend is a set of pnpm workspace packages (#825), each in `packages/<name>/` and named `@civ-clone/ui-<name>`.
They are built and released together with civ.one, and none is published on its own yet. Inside a package, files use
relative paths. A file reaches another package only by its name (`@civ-clone/ui-client/game/ActiveUnitController`), and only one
its own `package.json` depends on (`"workspace:*"`). The `packages` test holds all of this: every dependency a package
declares is one it uses, no two depend on each other however far round, and nothing depends on an interface.

They share the engine's `@civ-clone` scope, and the `ui-` prefix keeps them apart: the plugin list and the `civ` tools
that list what is installed in the scope (`scan`, `collisions`, `duplicates`) skip every `@civ-clone/ui-*`
(`isUiPackage` in `tools/lib/paths.js`). An engine package must never be named `ui-…`.

A package's `package.json` says what it needs and what it offers (#862). Its `dependencies` are the sibling packages
it uses (`workspace:*`). Its `peerDependencies` are the engine and npm packages its files import (i18next, the
engine's `@civ-clone/*` packages), each at the range the root `package.json` installs them at, or `*` for one the
root takes from GitHub (pnpm accepts only a range as a peer's value). The root's install is
the one they get, where `civ sync` links engine checkouts: `autoInstallPeers: false` in `pnpm-workspace.yaml` keeps a
second copy out of `packages/*/node_modules`. Its `exports` are the modules other packages and civ.one's own code
import from it, and no others, so a module newly imported from another package is added there on purpose; the builds
find the packages by path, so only `tests/ui/packages.ts` holds a package to them, and the suites may reach into any
package.

One thing the packages still reach for by path isn't a package yet: the generated `src/js/translations.ts`. The
build's version and the URLs of its files are the entry's (`src/js/frontend.ts`), which passes them to the packages
through `@civ-clone/ui-client/lib/build`. The generated `src/js/pluginSets.ts` is civ.one's choice of rules, its plugin
sets (#668), which `backend.ts` hands the worker client. The test lists what's left, and the list only shrinks.

The worker (`worker-client`, which `backend.ts` starts) shares only `protocol` with the page: it imports no other
package, and no package imports from it but a rule set's worker rules (`rules-civ1`, #865, and `rules-civ2`), which
the plugin list imports. Under them are two packages in repositories of their own, with nothing of
civ.one's in them: `@civ-clone/core-data-client` (the transport contract, requests and their replies, and data
patches and rebuilding them) and `@civ-clone/worker-transport` (both ends of a transport over a web worker's
messages, which `frontend.ts` and `backend.ts` start, telling the page's end that `gameData` arrives raw).

| Package             | Holds                                                                                                                                                                                       | Depends on                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `protocol`          | What the page and the worker say to each other: requests, messages, the game's data                                                                                                         | nothing else                                                          |
| `platform`          | What the interface stands on, knowing nothing of the game: options, storage, the locale's formatting, the interfaces and their slots, the glyphs                                            | nothing else                                                          |
| `worker-client`     | The game as the worker runs it for the page, which `backend.ts` starts                                                                                                                      | protocol                                                              |
| `rules-civ1`        | What the worker client needs that only Civ1's rules have, which the plugin list hands it                                                                                                    | worker-client                                                         |
| `rules-civ2`        | What the worker client needs that only Civ2's rules have, which the plugin list hands it                                                                                                    | worker-client                                                         |
| `client`            | The game as the page holds it, drawing nothing: transport, state, saves, what the player's actions do, and the slots an interface fills                                                     | protocol, platform                                                    |
| `assets`            | Sprites, tilesets and sounds, and drawing a sprite; the registries the art packs register their tilesets and imports with                                                                   | protocol, platform                                                    |
| `tileset-civ1`      | Civ1's art pack: its tileset, the square map's and the interface's, and importing it from the player's copy                                                                                 | assets                                                                |
| `tileset-civ2`      | Civ2's art pack: its tileset, the staggered isometric map's, and importing it from the player's copy of Civilization II                                                                     | assets                                                                |
| `tileset-pixelart`  | The pixel art that ships with civ.one: its square tileset, served as a sheet beside the game, the map's and the interface's where Civ1's isn't imported                                     | assets                                                                |
| `component-*`       | One token-driven component each, with its styles: `button`, `controls`, `window`, `choice-window`, `selection-window`, `report-table`, `tooltip`, `popup-menu`, `progress-bar`, `stat-pill`, `story` | each other, `widgets`, platform                                       |
| `widgets`           | The small helpers the components share (markup, filtering, contrast, dragging), the sliders and the sidebar section                                                                         | platform                                                              |
| `map`               | Drawing the world on any grid, through a `Projection`, and the overview and minimap the staggered grids share                                                                               | protocol, platform, client, assets                                    |
| `map-square`        | The square grid: its projection and minimap                                                                                                                                                 | protocol, client, assets, map                                         |
| `map-isometric`     | The staggered isometric grid: its projection (diamond hit test, tall sprites' reach) and minimap; drawn with civ.one's pixel art, or Civ2's once imported                                   | assets, map                                                           |
| `map-hex`           | The hexagonal grid (pointy tops, odd rows shifted): its projection (hex hit test) and minimap; offered once a hex tileset is installed                                                      | assets, map                                                           |
| `audio`             | Civ1's music and sounds: the AdLib driver, the OPL2 synth, the worklet, and which tune each moment gets                                                                                     | protocol, client                                                      |
| `city`              | The city screen and its parts (the squares, the yields, the citizens), renaming a city and Find City                                                                                        | protocol, platform, client, assets, widgets, map                      |
| `reports`           | The reports, the Civilopedia (and why a city can't build something), the Hall of Fame and the game's end                                                                                    | protocol, platform, client, assets, widgets, city                     |
| `hud`               | The screen a game is played on, and what's around its map: the actions and notices, the top bar's year and empire, the sidebar's lists, the observer's bar, the unit and its prompts, and the map's tooltips            | protocol, platform, client, assets, widgets, map, city                |
| `menus`             | The game's menus, options and saves: the Game menu, the options, a new game, loading, resuming and importing, the release notes and the title screen                                        | protocol, platform, client, assets, widgets, map, audio, hud          |
| `game`              | The page itself: starting up, a game in play, the keys, the debug tools                                                                                                                     | everything above it but the worker's and `reports`                    |
| `interface-modern`  | The modern interface, with Slate and brass, see above                                                                                                                                       | the page's packages but `game`                                        |
| `interface-classic` | The classic interface, with Civ1 classic, see above                                                                                                                                         | the page's packages but `game`                                        |

The components (#825) are packages of their own so any interface can build on any of them, each bringing its styles:
`@civ-clone/ui-component-window` is the window every interface builds on, `ui-component-button` the button system, and
so on. `src/css/app.scss` still imports their partials in the order the cascade has always had. Ordering them by
dependency instead, so the list could be generated, would change which of two equally specific rules wins in a few
places (a base `.window .body` and a window's own `.city .body`, say), so each of those has to be settled first.

Inside each package the folders are as they were before the split (`components/`, `lib/`), but for the folder a
package is named after (`game/`, `map-square/`, `map-isometric/`), whose files are at the package's root. So `client` still has a
`game/GameState.ts` and `menus` a `components/` folder. Tidying those is for later.

**The map and its grids.** In the code and the game's own text, a _square_ on its own is a map square, Civ1's word
for a tile, on whatever grid. The grid is always named in full: the square grid. `map` draws every grid through a
`Projection`, and anything true of the square grid alone lives in `map-square`, of the staggered isometric grid alone
in `map-isometric` (#97), and of the hexagonal grid alone in `map-hex` (#94). What the two staggered grids share, an
overview of flat bricks in staggered rows and the minimap over it, is in `map` (`StaggeredOverview`, `StaggeredMinimap`),
each grid saying only how big its bricks are and where they sit in its tiles. `map` names no grid:
each grid registers its projection with `registerGrid` (`@civ-clone/ui-map/lib/projectionFor`) and its minimap with
`registerOverview` (`lib/overviewFor`), and the page loads the
grids it draws, as `frontend.ts` loads `map-square`, `map-isometric` and `map-hex`. The art packs are loaded the same way (#97):
`assets` and `menus` name no pack, and each pack's package registers its tileset (`registerTileset`) and its import
(`registerPackImport`) as it is loaded, as `frontend.ts` loads `tileset-civ1` first, the interface's pack, which every
part that draws takes its icons from through `interfaceTileset()`, then `tileset-civ2`, the isometric map's, then `tileset-pixelart`, the art that ships with civ.one (#1063). Suites that draw anything, or ask the asset store
anything, import `tests/ui/lib/artPacks.ts`. A grid is offered for a new game only once an
installed tileset is drawn on it (`supportedTopologies`). Every grid has pixel art that ships with civ.one, so all
three are offered without an import (`installPacks`, see `asset-system.md`), and the map of a game is drawn with the pack for its world's grid
(`mapTileset`). Each grid brings
its own minimap: the square grid's draws the world as squares in storage order, the isometric grid's as bricks in the
map's staggered rows, so it has the map's shape. Suites that draw the map, or ask which grids it can, import
`tests/ui/lib/grids.ts`. The portal centres, drags and culls by asking the projection too (the tile under a pixel, and
`tileStep` to count columns and rows), never by stepping a square, so a new grid's projection keeps to the rules
`lib/projection.ts` sets out and `Portal` needs nothing. `tests/ui/staggeredPortal.ts` drives the portal on a staggered
isometric stand-in, `tests/ui/lib/staggered.ts`, and with `--iso` on the real `IsoProjection`.

## Major UI modules

### Menu and setup

- `MainMenu`: entry to new game, Earth world, custom world, load game, Options
  (whose Art and sound tab opens the library), and the release notes
  (`ReleaseWindow`, from the version link). The game items are hidden when
  there's no art to draw a game with.
- `TitleMenu` (#749), the modern interface's main menu: a list with each item's
  key (C, N, E, L, H, P, O). Continue loads the newest save in the browser,
  named from the `details` a save has kept since (`SaveDetails`: civilization,
  turn, year), or its name for an older one. New Game passes `askNewGame` a
  `customise` callback, which puts Customise… (the game setup) after the games; Options opens with no portal; its Art and sound tab
  holds the Assets row, which opens the library (#1063), the only way to it.
- `newGame.ts`: New Game (#1247), through `openChoice`: one window with each
  game, saying what it starts with, and Customise…. A game chosen asks only the
  difficulty (`askDifficulty`), then starts on its own grid or the one it last
  had, at the size and with as many civilizations as last time
  (`lastNewGame.ts`, kept per game in `localStorage`), or Normal and its
  civilizations. `askEarth` asks the game, world size (`askWorldSize`),
  difficulty, then the number of civilizations (`askPlayerCount`), offering the
  sizes there is an Earth map for. `askMapGrid` is the grid question, which New
  Game no longer asks.
- `GameSetupWindow`: the game setup, opened by Customise world. It asks for the
  map, the difficulty, the Advanced world options (exact size and land) and the
  seat table.
- `LibraryWindow` and `ImportAssetsWindow`: see [`asset-system.md`](asset-system.md).

### Saving and loading

`GameMenu` has Save Game and Load Game. A save is downloaded as a file, gzipped
where the browser has `CompressionStream`. Loading reloads the page: the save is
handed over in IndexedDB (`civ-clone-saved-game`) with a marker in
`sessionStorage`, so a fresh worker loads it with nothing else in it
(`packages/menus/lib/savedGame.ts`). `leaveGuard` (`packages/component-window/leaveGuard.ts`) makes Back, and closing the tab,
ask before leaving a game in progress.

### Gameplay overlays/windows

What surrounds the map in play (the actions, notices, details, sidebar lists, unit prompts and map tooltips) is in
`packages/hud` (#863); the menus, options and saves are in `packages/menus`.

- Action panels: `Actions` (buttons from `components/Actions/*`: `EndTurn`,
  `CityBuild`, `ChooseResearch`, `ChooseGovernment`, `Revolution`,
  `CivilDisorder`, `AdjustTradeRates`, `Spaceship`, and `Notice` for held
  notices), which fill the end-turn area under classic and the secondary panel under both (the end-turn area is
  each interface's part of the layout, #2184: classic's orbs, or modern's `NotificationRows` over `NextTurn`), `ActionWindow`, and the
  unit's menu (a long press on the map), which
  each interface fills through the `mapMenus` slot (#860): classic's
  `UnitActionMenu` popup, or modern's `UiUnitMenu`, which a right-click opens too.
- `Notices` (`packages/client/game`, #2179): `bubble` notifications (such as an obsolete Wonder) wait as buttons
  beside End Turn until opened or the turn ends.
- `Notifications`: the rest, a window each, one at a time. Their order is `NotificationQueue`'s (`packages/client/game`,
  #2179); `hud` says when there's no room for the next, and opens its window.
- `GameMenu`: save, load, `GameOptions`, the reports, and the cheat items
  (shown with `?cheat=1`, or Shift+5 then Shift+6; `GameSession` hands them in
  from `packages/game/debug/cheats.ts`, #863), as rows for the interface's own
  button and menu, its part of the layout (#2184): a popup, or modern's `UiMenu`.
- `GameOptions`: the options in tabs (`menus/lib/optionTabs.ts`): Game, Map,
  3D map (only where the page draws on it), Interface, Sound and Art and
  sound. A tab with no
  rows isn't shown, and Options opens on the tab last chosen.
- City screen: `City`, with its own small `Portal` (`Landscape`, `Fog`,
  `Cities`, `Units`, `Yields`, `Unworkable`). Clicking a tile changes which
  tiles the city works; keys 1–8 change specialists, `c` changes production and
  `b` buys. `CityBuildSelectionWindow` chooses production. Every way in goes
  through `openCity` (`packages/client/lib/openCity.ts`), which opens the
  interface's `cityScreen` slot. What the screen does is `CityScreenModel`'s
  (`packages/client/game`, #2184), with no page in it: following the city,
  stepping to the next, and sending what the player chooses, asking first where
  it has to; `cityKeyCommand` (`packages/client/lib/cityKeys.ts`) says what each
  key means. Both interfaces show it in the `City` window, each with its own
  layout (`cityWindow`): interface-modern's `CityLayout.ts` (#746), and
  interface-classic's `classicCityLayout.ts`, a page. Another can do the same, or
  draw one of its own over the model, giving a plugin's sections the
  `CityScreenContext` they're drawn with; the parts both draw are in `packages/city/components/lib`: the yield bars
  (`cityYieldRows.ts`), the tiles' buttons, for any map (`cityTileButtons.ts`), and
  the 2D map they go over (`cityMapDrawing.ts`). The map is a small world of the
  city's squares (`cityMapLayout`), bordered by their neighbours and, on a staggered
  isometric grid, on a row of the city's own parity; each square's button is clipped
  to the projection's `outline()` where it has one (a diamond), and the arrow keys
  step by the grid's edge directions (#97). The new layout's production card lists the
  city's build queue (core-city-build's `CityBuild#queue`, #774), each with
  Up, Down and Remove; the build list's Add to queue lines up the chosen item.
  Both send a `queue` edit on the city's `CityBuild`/`ChangeProduction` action
  (`editQueue` in `components/lib/cityBuild.ts`, handled by `editQueue` in
  `packages/worker-client/Client/actions/city.ts`).
- Reports, by key: `CityStatus` (F1), `IntelligenceReport` (F3),
  `HappinessReport` (F4), `TradeReport` (F5), `ScienceReport` (F6),
  `WondersReport` (F7, #992), `TopCitiesReport` (F8).
- Details: `PlayerDetails`, `GameDetails`, and the active unit's panel, which
  is each interface's part of the layout (#2184): classic's
  `UnitDetails` and strip, or modern's `UnitCard`. `UnitDetails` is the
  active unit's card (#699): its icon, name and state (`packages/client/lib/unitLabel.ts`, as
  the stack window's rows say it, #694), its moves as pips, attack, defence and
  visibility, its home city (a button that opens it), the square, and the other
  units there as a strip that opens `UnitSelectionWindow`. It is kept for the
  game and redraws only when something it shows changes.
- Sidebar lists: `CitiesList` (#700), the player's cities by build and turns
  left, soonest first, with nothing to build first and disorder (the player's
  `CivilDisorder` actions) and starving flagged, following them through
  `DataChanges`; `PowerList` (#701, #708), every civilization's ranking score
  (gold, citizens, advances and units, not the Civilization Score, whose
  pollution term leaves most rivals at 0) from the worker's
  `civilizationPower` rows, asked for once a turn while its section is open,
  five around your own in a game of more than six.
- The screen itself is each interface's to lay out (#2184), through the
  `gameScreen` slot (`packages/hud/components/gameScreen.ts`): `index.html` has
  an empty `#game`, and as a game starts `GameSession` has the interface lay its
  screen out there. The screen says where the map goes, is started once there is
  a map, and from then on is told what to show: `ScreenModel`
  (`packages/client/game`) works that out from the game's data, with no
  interface in it. Both interfaces use the shared `gameLayout`, which the next
  point describes, and give it their turn controls, their unit panel and their
  Game menu's button. Another can do the same, or draw a screen of its own.
- Layout (#697): `#game` is a grid. `#top-bar` runs across the full width
  and holds `GameDetails`, `PlayerDetails` (the empire block, #698), the
  secondary actions and the game menu, in its flow. The map fills the rest,
  and the sidebar's `SidebarSection`s (the minimap, the active unit, the
  cities and the power list) float over its top left; the sidebar itself has
  no panel, and is only as tall as its sections so it can take the pointer
  for its scrollbar. `MapView2D` measures the sections and tells the portal
  (`Portal.setCovered`), so `isVisible` counts a tile under one (or within
  the edge margin of one) as out of view and the active unit is recentred out
  from under them, as from an edge. `#actions` fills the map's height at its
  right and classic's `#unit-actions` sits at its bottom left; like the sidebar they are
  positioned and after the map in the document, so they paint over it without
  a `z-index`. Each section collapses from its heading button, with the
  collapsed keys kept in the `sidebarCollapsed` client option. The cities and
  power start collapsed (`collapsedByDefault`), and the keys of those opened
  are kept in `sidebarExpanded` instead. Below 48em wide,
  the bar, the sections and the map stack instead, and the map keeps the whole
  width. Their colours are the `--panel-*` tokens on `:root`, with a dark set
  under `prefers-color-scheme: dark` (#706 adds a choice in the options).
- Generic window primitives: `Window`, `SelectionWindow`, `MandatorySelection`,
  `ConfirmationWindow`, `NotificationWindow`, `PopupMenu`. A list with one
  option is chosen for the player rather than shown (`lib/singleChoice.ts`).
  What a `Window` looks like around its body is the `windowChrome` slot (#860),
  which `ui-component-window` defines: classic's plain title bar
  (`plainChrome`), or modern's eyebrow, footer of actions and focus return
  (`framedChrome`, #738).
- Questions and notices: shared code makes none of those windows for words and
  buttons. It says what to ask (`ask`, or `askText` for a name) or tell (`tell`)
  as text and answers,
  from `@civ-clone/ui-client/lib/messages`, and the interface's `messages` slot
  draws it (#2236). Both interfaces use `messageWindows` in `ui-hud`.
- A game's own windows, the trade rates, the spaceship, Find City and the
  game's end, are the `gameWindows` slot's (#2237), given a model or data from
  `ui-client` to draw. What must happen whatever draws them is done there too:
  the game's end enters the Hall of Fame in `openGameOver`, say. The Civilopedia
  and the Science Report are the `reports` slot's.
- What the Game menu opens that isn't of the game itself, the options, the saves
  and How to play, is the `menuWindows` slot's, in `ui-menus` (#2237). A title
  screen opens its own.

### Map rendering

`GamePortal` composes layer renderers from `packages/map/components/Map/*`, in
compositing order:

- Scenery: `Landscape` (land and coast, irrigation, terrain, improvements,
  terrain features and goody huts on one canvas), `Fog`
- Overlays: `Yields`
- Entities: `Units`, `Cities`, `CityNames`, `ActiveUnit`
- `Overview` rides in the same list but is never composited onto the map: it is
  the whole world at a few pixels a tile, one flat colour per terrain, for
  `Minimap`. It is the only layer that is the size of the world, and it draws
  the whole world as soon as it is built, so a loaded game's minimap is not
  blank (#270).

Under the modern interface, `MapView2D` mounts `CityBanners`
(`packages/interface-modern/components/CityBanners.ts`) in place of
`CityNames` (#747), as the `cityLabels` slot names it: the slot gives the
layer, and whether it follows the theme and gives way to the yields overlay,
so `MapView2D` names neither (#861). It extends `CityNames`, and the theme's
`--ui-city-banner` token picks what it draws: `label` gives the classic size
and name, and `full` gives a banner below the city's square (size badge, name,
production turns, food bar, disorder and celebration flags). The banner's
colours and font come from tokens read off the page's root, and `MapView2D`
redraws the layer when the theme or light/dark changes. A layer can claim a
click past a city's square through `Map.cityAt()`, which `GamePortal` asks
through `Portal.cityAt()` before it looks up the tile under the pointer.
`Map.bannerAt()` gives the banner's box as well: a mouse resting on one of
your cities' banners opens the shared tooltip over that box
(`showTooltipOver`), with what the city is building and how it grows
(`Map/cityBannerTooltip`). Under the modern interface, a mouse resting on any
tile opens it over the tile's box (`Portal.squareAt()`), with what the tile is,
yields and has on it (`Map/squareTooltip`, #748). Your own city's says both,
whether the mouse is on its banner or its tile: the city, then the tile under a
title of its own (`cityTileTooltip`). With the `squareTooltips` option off,
tiles say nothing, and your city only what it's building and how it grows. A
rival's banner is about its city's tile. The terrain's defence multiplier and move cost come with it from the engine
(`AdditionalData/terrainRules`). Leaving the banner or square, a press, a key,
the map moving or the other players' turn starting (`GamePortal.setWaiting()`)
closes it.

`Unworkable` is a further layer used only by the city screen.

Each layer's canvas is a window on the world the size of the portal, not the
whole world, and the layer knows which world pixel sits at its top left. So a
tile has no fixed place on a canvas, and because the world wraps it can have
several places or none. Layers therefore implement
`drawTile(tile, offsetX, offsetY)` and are handed the places to draw in;
`Map.renderTile()` works those out and calls it once per place. A layer that
draws past a tile's box (the copy behind a stack of units, the city glyph,
yield icons, city names) says how far in `reach()` and is redrawn by region
instead: the changed tile's box and reach are cleared once and every tile that
reaches them is drawn again, back to front (#486), as on a projection whose
tiles overlap (#91).

Moving the view blits the overlap across and draws only the strips it uncovers.
Layers record which parts of themselves changed, and `Portal.render()`
composites those regions rather than the whole canvas, so a blinking unit or a
moved one costs a tile rather than a viewport. Past half the canvas, or more
than eight regions, it composites the lot. The wrapping and rectangle maths is in
`packages/map/lib/viewport.ts`.

Moving around the map:

- Dragging the map scrolls it (`GamePortal`), and a flick glides on with
  inertia. Only the primary pointer drives it, so a second finger does not
  interrupt a drag.
- A click on one of your cities opens it, on your units opens
  `UnitSelectionWindow`, and anywhere else centres the map there.
- Clicking the minimap centres the map on that tile. The minimap marks the
  active unit and its viewport box wraps.
- The view recentres on the active unit once it comes within `unitEdgeMargin`
  tiles of the edge.
- The map scale (1× to 4×) and whether the view stops at the poles
  (`lockVerticalEdges`) are set in `GameOptions` and take effect at once
  (`Portal.setScale`, `Portal.setLockVerticalEdges`). With the poles locked,
  nothing past them is drawn or clickable.

## Input model

- Keyboard shortcuts drive many actions (unit commands, map toggles, end turn, screens).
  Unit commands are `keyToActionsMap` in `lib/unitActionKeys.ts`: each key names the
  actions it tries in turn, and the first the active unit has is sent. `e` is
  Explore and `a` Automate (#198, #200): standing orders the engine carries on
  at the start of each turn until it hands the unit back. Civ2's orders (M2b)
  take Civ2's keys, after what those keys already did: `o` Transform, `f` Build
  Fortress (after Fortify) and `e` Build Airbase (after Explore), as Civ2's
  Settlers and Engineers neither fortify nor explore, `p` Paradrop (after Clean
  Up Pollution) and `l` Airlift.
- Long-range orders (Paradrop, Airlift) come with the squares they reach, as
  the unit's `actionTargets`. Their key or button asks where: a list of cities
  when every square is a city's, and otherwise the next click on the map, which
  takes only a square in the list. The long press menu offers them on those
  squares too. The engine also offers them for the unit's neighbours, which
  the arrow keys leave out (`withoutDistantOrders`).
- An action that offers a choice lists it as its `targets` (Civ2's Pillage,
  what to pillage). With more than one, the player chooses, and the choice
  goes with the order as `choice`.
- `mappedKeyFromEvent` normalizes key handling.
- Some UX paths depend on modal dialog focus forwarding.
- Pointer events drive the map, so mouse and touch share one path; a press held
  for 350ms opens the unit's menu for the active unit.

## Accessibility

- Citizens are drawn as faces with `alt=""`, and each group has a text summary
  for screen readers ("3 happy, 2 content, …"), on the city screen and in the
  reports (#272).
- Clickable specialists have an `aria-label`, and can be changed from the
  keyboard.
- The "waiting for other civilizations" banner is a `role="status"` live
  region, so a screen reader announces why the controls stopped responding.

## Local client state helpers

- `GameOptionsRegistry`: the client options, declared in `client/lib/gameOptions.ts` (what each
  can be, starts as, and where Options shows it, #2183), with the rest of their defaults in `app/options.ts`; the
  values a player changes are kept in `localStorage` (#343): `autoEndOfTurn`, `autoEndOfTurnExceptions`,
  `unitEdgeMargin`, `mapScale`, `lockVerticalEdges`, `autosave`,
  `sidebarCollapsed`, `sidebarExpanded`.
- `lib/DataChanges.ts`: watchers by object id, run once per render when an id
  they watch changed (#344).
- `Store` wrapper around IndexedDB via `idb` (used by `AssetStore` and the
  pending-save hand-over).

## Known frontend pain points

- `Renderer.ts` was one long `init()` closure holding most of the client's
  state. It is split into `bootstrap.ts` and the `game/`, `app/`, `debug/` and
  `lib/` modules (#344); `bootstrap.ts` keeps the TODO asking whether to adopt
  a framework.
- Late-game slowdown documented around reconstitution and cleanup logic.
  Largely addressed: incremental reconstitution (#322), unit actions on demand
  (#323) and the viewport-sized layers.
- Terrain colours on the minimap are hardcoded. Map scale is now an option, and
  the tile size comes from the tileset descriptor (`packages/assets/tilesets/`, #56).

## Rewrite opportunities (reactive store direction)

- Separate orchestration from rendering via feature modules.
- Move from mutable object map + custom events to a reactive store and selectors.
- Keep map canvas layers, but feed them from derived state snapshots.
- Convert keyboard bindings into a command map with explicit action resolution rules.
