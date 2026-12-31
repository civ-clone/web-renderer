# Module Inventory

Quick reference map of key code areas.

## Top-level

- `index.html`: static shell with map/sidebar/menu containers.
- `esbuild.js`: bundling config and watch/dev flags.
- `buildPluginList.js`: works out the plugin sets (#668, `tools/lib/pluginSets.js`) and generates `src/js/pluginSets.ts` (a loader per plugin) and `src/js/plugins.ts` (the default set's import list).
- `buildTranslationList.js`: generates `src/js/translations.ts` import list.
- `build.json`: generated version metadata used by UI.
- `generate-changelog.mjs`: builds the release notes in `changelog/` from commit messages.
- `tests/engine/*`, `tests/ui/*`: test suites, each run by a matching script in `tools/` (`npm test` runs them all).

## Engine side (`packages/worker-client` (`@civ-clone/ui-worker-client`))

- `Game.ts`: startup, options, save/load handling, player/client setup.
- `loadGame.ts`: restores a save into `defaultGame` and resumes the turn in progress.
- `diplomacy.ts`: registers the diplomacy classes a save can name, and cleans older saves' diplomacy data before hydrating.
- `DataTransferClient.ts`: the human player's client, the backend-to-frontend state/action bridge. It is the composition root over `Client/*`: it builds the shared context, registers each module's listeners and receivers in order, delegates `takeTurn`, `chooseFromList` and `handleAction`, keeps the one-line delegations tests use (`flush()`, `initialData()`, the serialisers, `topCities`), and undoes it all with `dispose()` (#449).
- `Client/*`: the client's concerns, one module each (#449, `docs/state-rewrite/13-data-transfer-client-split.md`):
  - `ClientContext.ts`: what the modules share, one object the constructor makes once (types only); each module declares what it reads as a `Pick` of it.
  - `registries.ts`: the engine registries the context holds, the singletons in one place.
  - `refs.ts`: pure helpers for how payloads refer to the game's objects (`referenceObject`, `filterToReference*`, `standalone`, `actionKey`).
  - `standIns.ts`: what is sent in place of the game's own objects (the `Unknown*` stand-ins, `withoutAvailable`), with module-level caches every client shares.
  - `registerAdditionalData.ts`: the AdditionalData providers the payloads carry, registered once on import.
  - `visibilityFilter.ts`: the visibility filter every payload goes through, and the serialisers for the player's tiles, units, cities and parts of the player.
  - `ActionsState.ts`: the action lists the UI was last sent (#411) and the one unit it has the actions of (#323).
  - `PlayerPatches.ts`: the patch queue (a `DataQueue`), the helpers that queue each part of the game once per flush, the player's actions, and the flush itself, held while an action is handled (#321).
  - `Notifier.ts`: notifications, each serialised as it is given and sent at once or held until the turn is handed over (#130).
  - `cityNews.ts`: what happened to each city during one engine call (captured, destroyed, famine), told once the call is over.
  - `notifications/*`: pure handler tables (`city`, `unit`, `diplomat`, `player`, `barbarians`) that turn an engine event into a notice; `registerNotifications.ts` registers them after the patch listeners, and `NotificationContext.ts` is what the handlers read.
  - `events/patchEvents.ts`: the engine events that queue patches for what they changed; every `unit:moved` flushes, which is how the AI's moves reach the UI.
  - `Talks.ts`: talks with other players (those met on the way, a Diplomat's Meet with Leader, each negotiation step), one promise chain the action that started them waits for.
  - `ChoicePrompt.ts`: sends a choice to the UI and listens once for the answer; one prompt pending per client (#491).
  - `diplomatEvents.ts`: the intelligence report for an embassy established, and the city a Diplomat investigated.
  - `handleAction.ts`: acts on each `action`: Reassign Workers and End Turn, then the named player action through the `actionHandlers` table. The handlers are in `actions/unit.ts`, `actions/city.ts` and `actions/player.ts`, and `actions/ActionContext.ts` is what they read.
  - `TurnHandover.ts`: hands the turn to the UI and back: the first `gameData`, the hand-over patch, `turnStarted`, the held notices and halts, each action's patch and `actionHandled`, and `turnEnded`; an automated turn instead.
  - `Automation.ts`: whether the player's turns are automated, and the computer player that plays them; read live, as it is toggled mid-game.
  - `cheats.ts`: the `cheat` receiver and the cheat menu's lists, with the plain-data checks for `CreateUnit` and `ModifyUnit`.
  - `requests.ts`: what the UI asks for: Top Cities, the Wonders of the World, intelligence, the Civilization Score, a city's build list and a unit's actions.
  - `gameEnd.ts`: how the game ends for the player: Retire, keep playing, the ending window, and our own destruction.
- The worker's end of the messaging, `ParentTransport`, is in `@civ-clone/worker-transport` with the page's end; what the two
  say is in the protocol package, and the transport itself and the patch queue (`DataQueue`, owned by
  `Client/PlayerPatches.ts`) are `@civ-clone/core-data-client`'s (below).
- `TransferObject.ts`: the root of the initial snapshot (player, turn, year).
- `AdditionalData/*`: extra fields added to engine objects for the UI (`actionResult`, `anarchyTurns`, `civilDisorderDeclared`, `researchCosts`, `terrainRules`, `tradeRoutes`), registered by `Client/registerAdditionalData.ts`.
- `lib/*`: worker-side helpers (their row and entry types are the protocol's): report rows for Top Cities, the Wonders of the World (`wonders.ts`, #992) and the intelligence report, the Civilization Score, the ending window's details (`gameOver.ts`), whether we have met a player (`hasMet.ts`), and the stand-ins that send a unit or the player without its actions (`unitWithoutActions.ts`, `playerWithoutActions.ts`).
- `UnknownObjects/*`: wrappers for partially-known entities.
- `Error/*`: `Timeout`, the error a computer player's answer in a meeting times out with.

## `@civ-clone/core-data-client` (its own repository)

How a game talks to a client that isn't in the same process, knowing nothing about civ.one's channels (#825):
`Transport` (the contract), `Request`, `AbstractTransport` (request ids, replies, failures, a silent other side
reported), `DataQueue` (data object patches) and `reconstituteData` (rebuilding them).

## `@civ-clone/worker-transport` (its own repository)

- `ParentTransport` / `WorkerTransport`: the worker's and the page's ends of an `AbstractTransport` over the worker's
  messages. `WorkerTransport` rebuilds what arrives, but for the raw channels it is given (civ.one's `gameData`), and
  passes the worker's own errors on to its error channel (`workerError`).

## Protocol (`packages/protocol`, `@civ-clone/ui-protocol`)

What the page and the worker say to each other (#825): civ.one's channels and what crosses them. The worker imports no
package but this, and no package imports the worker.

- `Transport.ts`: civ.one's channels and their payloads (`TransportDataMap`).
- `Notification.ts`: the `gameNotification` payload (key, data, and whether it is a bubble notice).
- `Requests/*`: the requests the page asks (`Request`s from `core-data-client`) (`Options`, `Difficulties`, `CityBuildAvailable`, `TopCities`, `Wonders`, `Intelligence`, `CivilizationScore`, `CheatAdvances`, `CheatPlayers`, `CheatUnitTypes`).
- `types.d.ts`: the game's data as the page gets it.
- `reports.ts`, `civilopedia.ts`, `requirements.ts`, `observer.ts`, `battles.ts`, `topology.ts`: the rows, entries and
  states the worker sends.
- `lib/seats.ts`, `lib/savedSeats.ts`: who plays each civilization, as setup and saves record it.

## UI side (`packages/*`)

Each path below is inside one of the workspace packages under `packages/` (see `docs/frontend-ui.md`, Packages).

- `bootstrap.ts`: page start-up, the `Renderer` class `frontend.ts` starts; hands each game to `game/GameSession`.
- `game/*` (in `client`): one game with no page (#2176): `GameCore`, and the parts it puts together, `GameState` (patches and rebuilds), `RenderPump`, `EndTurnFlow`, `GameWaiting`, `GameUpdates` and `GameFeed`; `ActiveUnitController`, the unit awaiting orders and its keys (#2178); `GameKeyboard`, what each key does (#2183); `GameSaves`, the saves it asks for (#2184), with what the Game menu offers in `lib/gameMenu`; and `Notices` and `NotificationQueue`, what the game tells the player (#2179).
- `game/*`: one game on the page: `GameSession`, `MapView2D` (the 2D map, behind `MapRenderer`), `InputController`, and `GamePortal`, the map's input (click, drag, tooltips).
- `app/*`: the page's elements, i18n, assets, options, reload guard, notification bar and the windows that say what went wrong in the worker (`WorkerFailures`, #470).
- `debug/*`: the `?debug=1` flags and panel, and the Game menu's cheat items and their windows (`cheats.ts`).
- `Transport.ts`: UI-oriented transport type mapping.
- `AssetStore.ts`: IndexedDB + image caches.
- `lib/tilesets.ts`, `lib/packImports.ts` (in `assets`): the tilesets and their imports, as each art pack's package registers them (#97).
- `index.ts`, `civ1.json`, `lib/civ1Import.ts` (in `tileset-civ1`): Civ1's art pack, its descriptor and its import from Civilization's own files.
- `index.ts`, `civ2.json`, `lib/civ2Import.ts` (in `tileset-civ2`): Civ2's art pack, its descriptor and its import from Civilization II's sheets.
- `index.ts`, `civ3.json`, `lib/civ3Import.ts`, `lib/names.ts` (in `tileset-civ3`): Civ3's art pack, its descriptor and its import from Civilization III's folder.
- `index.ts`, `sheets.d.ts` (in `tileset-pixelart`): the pixel art that ships with civ.one (#1063), registered hosted, and the names of its sheet and index, which `tools/lib/hostedSets.js` writes beside them (`sheets.js`).
- `Store.ts`: generic IndexedDB wrapper.
- `GameOptionsRegistry.ts`: the client's options, kept in browser storage. `lib/gameOptions.ts` (in `client`, #2183) declares those a player can choose.
- `LocaleProvider.ts`: locale-aware number, percentage, list and relative-time formatting.
- `components/*`: windows, panels, menus, reports, details.
- `components/Map/*`: map canvas layers, sized to the portal rather than the world.
- `components/Portal.ts`, `lib/World.ts` (in `client`) and `Minimap.ts` (in `map-square`, `map-isometric` and `map-hex`, one per grid; the isometric and hexagonal ones on `map`'s `StaggeredMinimap` and `StaggeredOverview`): compositing the layers, the minimap, and the tile lookup (with stand-ins for tiles the player has not seen).
- `lib/*`: utility helpers (reconstitution, object-map pruning, key mapping, image scaling/recolouring, viewport geometry, saved games, etc.).
- `lib/IncrementalReconstituter.ts`: rebuilds the game data from the object map, touching only the ids a patch changed.
- `lib/DataChanges.ts`: tells the open windows watching ids that one of them changed, once per render (#344); `watchCity.ts` and `watchPlayer.ts` (in `packages/client/lib`) do it for the city screen and the reports.
- `lib/pruneObjectMap.ts`: drops object-map entries nothing reachable refers to.
- `lib/unitActions.ts`: asks the worker for the active unit's actions (`unitActions`).
- `lib/names.ts`: what units, Wonders, civilizations, leaders and a report's cities are called, as text.
- `lib/buildOptions.ts`: what a city can build, as its list offers it; `components/lib/cityBuild.ts` sends what's chosen.
- `lib/tradeFigures.ts`, `lib/happinessCauses.ts`: the cities' gold and upkeep, and why their citizens are as they are.
- `lib/unitCard.ts`: what the active unit's card and its buttons say, as plain data (`movePips`, `unitButtons`).
- `lib/savedGame.ts`: downloading saves, and handing a save to the next page load.
- `lib/memoryTestbed.ts`: opt-in heap/object-count sampler (debug mode).
- `lib/UIStressRunner.ts`: opt-in automated UI stress harness (debug mode).

## Styling and assets

- `src/css/app.scss`: entry style file: the themes, and each package's partials in cascade order.
- `packages/*/styles/*`: each package's own SCSS partials (#825).
- `src/img/main-menu-bg.jpg`: main menu background image.

## Localization

- `packages/*/translations/*`: each package's own text (#825). What `client`, `platform` and `protocol` name is theirs, or
  a package's they depend on, so an interface without the others has every word it needs (#2248, held by `test:packages`).
- `src/js/translations.ts`: generated import fan-in file.

## Changelog and release notes

- `changelog/*.json`: release snapshots.
- `changelog/releases.json`: aggregate release feed.
- `packages/menus/components/ReleaseWindow.ts`: in-app release viewer.
