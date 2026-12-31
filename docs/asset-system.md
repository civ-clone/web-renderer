# Asset System

## Why this matters

Game rendering depends on an imported asset set derived from original Civilization files (`TER257.PIC`, `SP257.PIC`).
`SP299.PIC` is optional (#64): the city screen's improvement and Wonder icons (`city-improvements/*`, `wonders/*`), which
the extractor lists under `optional` and the Civ1 tileset under `assets.optional`. Without it the import still goes
ahead, and `components/lib/buildingIcon.ts` draws nothing where an icon is missing.
Since #1063 none of it is needed to play: civ.one's own pixel art (Hosted sets) draws the map and the interface, and an
import is an upgrade.

## Main components

- `packages/menus/components/LibraryWindow.ts` (#1063)
  - _Art and sound_, the library: the map's art by grid (`bundledTilesets()`), the themes (`uiThemes()`, with _Use_,
    as Options' Theme), and the sound (`soundSets()`). Each set says what it gives, where it comes from (the player's
    copy of a game, or civ.one with its licence), and whether it is _Ready_, _Needs_ which files (required, then
    optional) or _Not imported_, from its import's `ready` and `filesWanted`. It names no set: it asks each registered
    set's import (`packages/assets/lib/packImports.ts`, #97). Each imported set has _Import…_ (_Import again_ once
    ready), which opens its own import window, in any order; with site data blocked (#850), every one is disabled.
    Each installed map set has _Use for square maps_ (or its grid), which keeps it as `tileset.<grid>`
    (`chooseMapTileset`), the one `mapTileset` draws with marked in use, and each theme says whose interface art it
    draws with now (`themeArtLine`). A hosted set says it couldn't be loaded once fetching its sheet has failed, at
    start-up or as a game on its grid started (`loadFailed`), and is ready until then, as it's fetched only once it's
    drawn from. Use leads to the chosen set's sheet being fetched before a game on that grid (`ensureMapArt` follows
    `mapTileset`). It opens only before a game.
- `packages/menus/components/ImportAssetsWindow.ts`
  - One set's import: its own instructions, a file picker offering its files' extensions, and only its files read
    (another's are left out with a console warning).
- `packages/menus/lib/civ1Sound.ts` (#126, #1063)
  - Civilization's music as a set: its manifest (`packages/assets/sounds/civ1-adlib.json`, a sound set's, read by
    `packages/assets/sounds/SoundDescriptor.ts` against `sound.schema.json`) and its import, which checks `ASOUND.CVL`
    with the `audio` package's `CvlImage` and keeps it under `SOUND_DRIVER`, as before, which the store takes from the
    manifest's `storage` (#1106). Registered beside the library,
    which loads it, as the menus package has both the store and the audio package to hand.
- `packages/tileset-civ1` (`@civ-clone/ui-tileset-civ1`, #97)
  - Civ1's art pack: its descriptor (`civ1.json`) and its import (`lib/civ1Import.ts`), which loading the package
    registers (`registerTileset`, as the interface's, and `registerPackImport`). `src/js/frontend.ts` loads it before
    anything else.
- `packages/tileset-civ2` (`@civ-clone/ui-tileset-civ2`, #97)
  - Civ2's art pack: its descriptor (`civ2.json`), on the staggered isometric grid, and its import
    (`lib/civ2Import.ts`), which loading the package registers (`registerTileset`, with `metadata: true`, and
    `registerPackImport`). `src/js/frontend.ts` loads it after `tileset-civ1`. Its text is its own
    (`translations/en.ts`, `TilesetCiv2.*`).
- `packages/tileset-civ3` (`@civ-clone/ui-tileset-civ3`, #2548)
  - Civ3's art pack: its descriptor (`civ3.json`), on the staggered isometric grid with its ground drawn by corners, and
    its import (`lib/civ3Import.ts`), which reads the folder the game is installed in. Loading the package registers
    both, only where the page's address asks for Civ3 (`?civ3=1`) while it isn't offered yet. Its text is its own
    (`translations/en.ts`, `TilesetCiv3.*`).
- `packages/tileset-pixelart` (`@civ-clone/ui-tileset-pixelart`, #1063)
  - The pixel art that ships with civ.one (`civ-clone/civ1-tileset-pixelart`, MIT, a GitHub dependency excluded from
    the plugins like the extractors): its square descriptor and its hexagonal one (`hex-pixelart`), each registered
    with `source: "hosted"` and its licence, and the sheets they are served as (see Hosted sets). `src/js/frontend.ts`
    loads it after `tileset-civ2`.
- `packages/assets/AssetStore.ts`
  - IndexedDB-backed storage of extracted assets, and the loader that decodes the tileset in use (#730), and the hosted
    sets' sprites, cut from their sheets (#1063).
- `packages/assets/lib/getPreloadedImage.ts`
  - The decoded sprites the map layers look up, by key, as `AssetStore.load` leaves them.
- `@civ-clone/civ1-asset-extractor`
  - External package that performs sprite extraction from source files, for `tileset-civ1`.
  - A GitHub dependency (`github:civ-clone/civ1-asset-extractor`), listed in `package.json["civ-clone"].excludes` so
    it is not imported as an engine plugin.
  - `extract-data.json` holds the sprite definitions: per source file, per asset path, rows of sprites with their
    rectangles, over `defaults` of 16×16 and a transparent colour of `rgb(0, 170, 170)`.
- `@civ-clone/civ2-asset-extractor` (#97)
  - Cuts the map's sprites from a player's own Civilization II sheets (`TERRAIN1.GIF`, `TERRAIN2.GIF`, `UNITS.GIF`,
    `CITIES.GIF`), with each unit's and city's anchors and the flags' colours, and the yield icons from `ICONS.GIF`,
    a sheet its `extract-data.json` marks `optional` (#999). A GitHub dependency excluded from the plugins like
    Civ1's. `tileset-civ2/lib/civ2Import.ts` drives it for the import window.

## Asset import flow

1. User opens **Options** from the main menu, its **Art and sound** tab and **Import and choose…** in the Assets row
   (#749), then a set's **Import…** in the library (#1063).
2. For Civ1's set, the window checks that every file it needs (its `requiredFiles`: those in the extractor definitions,
   `extract-data.json`, but its optional ones) is among the selected files, matching names case-insensitively. Any
   other set's import takes some of its files at a time, whether or not Civ1's are in (#1063).
3. The set's import reads the files it `accepts`, side by side. A file it doesn't read is left out, with a console
   warning, and none of its files chosen is said so. For each of Civ1's files (`tileset-civ1/lib/civ1Import.ts`):
   - Picks the definitions for that file. A group of sprites (an asset path such as `city/people`) whose every sprite
     is already stored is skipped, unless "replace existing" is set. So a re-import picks up sprites added to the
     extractor since the last one without re-extracting the rest.
   - Reads binary string via `FileReader`.
   - Runs `extractSprites(...)` with matching definitions.
   - Receives records `{ name, uri }`: `name` is the asset path (`./assets/<path><name>.png`), `uri` a PNG data URL.
4. Each is turned into `{ name, blob }`, the PNG as a `Blob` (`assetFromURI`), and the set's records are persisted via
   `assetStore.setAll(records)`, in a single transaction, into IndexedDB database `civ-clone-assets` (object store
   `assets`).
5. For Civ1's set, `assetStore.hasAllAssets()` validates required set. If anything is missing, the window lists
   `assetStore.missingAssets()` and the file input is enabled again. Another set says what it still needs through its
   `status`.
6. On success, page reloads to reinitialize UI with assets present (`allowLeaving()` first, so the leave guard does
   not ask).

### Civilization II's sheets (#97)

Civ2's own import window takes its sheets, recognised by name whatever its case, as the music's takes `ASOUND.CVL`: its import (`civ2Import` in `packages/tileset-civ2/lib/civ2Import.ts`) lists the map's four
(`civ2MapFiles`) as its `requiredFiles`, the ones it is ready with, but takes some of them at a time. The instructions
name them, for the isometric map, and, in a sentence of their own (`TilesetCiv2.import-icons`), the
sheets the extractor marks `optional` (`civ2OptionalFiles`: `ICONS.GIF`, Civ2's own yield icons for that map, #999). Once
any are imported, the window says whether Civ2's art is complete or which sheets are still to import
(`civ2FilesToImport`: those of the map's holding a sprite `civ2.json` requires that isn't stored, or whose anchors or
flag colours the stored record lacks, flag colours that aren't a flag's being lacking). `ICONS.GIF` is never among them:
its icons are under `assets.optional`, so the pack is complete, and installed, without it. Options' Assets row says the
same: it asks each pack's import for its `status`, as the window does.
Flag colours are held to one rule wherever they're read (`isFlagRow` in `packages/assets/lib/packs.ts`): the import
cuts the flags again for a record that fails it, the window lists CITIES.GIF for it, and the installer leaves the pack
out.

- Each sheet's bytes go to the Civ2 extractor's `extractSprites`, by its definition in that extractor's
  `extract-data.json`; without "replace existing", a grid whose every sprite is stored is left out, unless it has
  markers and the stored record lacks the anchors of any of its sprites (or can't be read at all), and a sheet with
  nothing left isn't read. The flags' colours are read again only when the record lacks them, after checking that
  the sheet has 256 colours and every flag inside it, and refused unless every flag's colours come out.
- A sheet that can't be read stops the import, naming it.
- Each sprite's RGBA is put on a canvas and stored as its PNG (`toBlob`) under Civ2's pack's key, `spriteKey(civ2Pack,
name)`: `./assets/civ2/units/settlers.png`. `civ2Pack` (`tileset-civ2/lib/civ2Import.ts`) is the pack's id, `civ2`,
  and its storage, as its descriptor gives them.
- The anchors and the flags' colours go in one record beside the sprites, `./assets/civ2/metadata.json`
  (`metadataKey`), as a JSON `blob` shaped as the extractor's `metadata.json`: `{ anchors: SpriteAnchors, colours }`.
  An import of some of the sheets is put over what the record held, so the others' anchors are kept; a record that
  can't be read is replaced by what this import cut. An import that cut nothing from the map's sheets (`ICONS.GIF`
  alone) leaves the record as it is: it has nothing to add to it.
- `RULES.TXT` is taken and left alone: units keep the extractor's default names for now.
- When Civ2's art is still incomplete, the page is not reloaded, so the window's message can be read, and files can be chosen again; the
  player reloads. The library says the set's status again once the window is closed.

## Installed packs (#97)

Both tilesets are bundled (`bundledTilesets()` in `packages/assets/lib/tilesets.ts`, the interface's first): Civ1's
`civ1.json` on the square grid, which `tileset-civ1` registers as the interface's, and Civ2's `civ2.json` on the
staggered isometric grid, which `tileset-civ2` registers (`registerTileset(tileset, { metadata: true })`). A pack is _installed_ once its sprites are imported:

- At start-up `installPacks()` (`packages/assets/lib/installPacks.ts`) adds every bundled pack to the asset store
  (`packFor`: Civ2's with `metadata: true`, as it was registered), loads them, sets each pack's sprite anchors from its import's record
  (`setSpriteAnchors`), and installs (`installTilesets`) Civ1's unless its sprites are missing, each hosted set unless
  its sheet failed to load (#1063), and each pack that has every required sprite and a readable record whose flags'
  colours pass `isFlagRow`. A pack that fails any of that, or a store that fails, is
  left uninstalled, and the game still starts with Civ1's. The import reloads the page, which runs it again.
- `installedTilesets()` is then synchronous, so `supportedTopologies()` is `['square', 'staggered-iso']` with Civ2's art
  imported and `['square']` without. New Game's grid question and the setup forms' grid select appear only with more
  than one grid.
- An installed Civ2 pack's flag keys are the import's own red flag's colours (`colours.flag[0]`, primary then
  secondary), put over the descriptor's `#f30000` and `#a70000` (Civ2's as shipped) by `withImportedKeys`: the flag is
  recoloured by swapping exactly those colours, and a copy might differ. The unit shield's key is its pure red,
  `#ff0000`.
- The map is drawn with `mapTileset(topologyId)`, the installed pack for the world's grid (or the bundled one, sprites
  missing, if none is installed, which loading refuses before then): `Map.tileset()`, `Portal`'s projection and default
  tile size and scale, `MapView2D` and the minimap all take the world's `topologyId()`. `setMapGrid` (from `MapView2D`)
  makes it the default for the windows' units (`hud/Unit`, the unit card), which follow the map's pack, at no more than
  its own default scale for a tile wider than the 16 px windows are laid out for (`shownScale`,
  `REFERENCE_TILE_WIDTH`), and for Options' zoom. A sprite looked up (`getPreloadedImage`) or a unit drawn
  (`renderUnit`) without a tileset is the map's (`mapTileset()`, #1063). Each pack keeps its own zoom (#1063, `zoomOption`:
  Civ1's `zoom.civ1`, Civ2's `zoom.civ2`), from the smallest of its `scales` to the largest in tenths, starting at its
  `defaultZoom` (or `defaultScale`). Between whole zooms the map is drawn at the whole scale above and shown smaller.
- The interface's art comes from `interfaceArt()` (`packages/assets/lib/interfaceArt.ts`, #1063): the first set in the
  theme's `art` list (`registerTheme`) that is installed and has interface art (`assets.ui`), then the first installed
  set that has some (for a theme with no list, or naming none there is), and otherwise `interfaceTileset()`, Civ1's,
  the pack registered with `interface: true`. Both themes list Civ1's, then the pixel art's. The page tells it the theme's list as it starts
  (`provideInterfaceArt`, in `bootstrap.ts`). The screens ask for its sprites by civ.one's names
  (`interfaceNames.ts`, Civ1's so far), through `interfaceSpriteKey`, which a set maps to its own in `names.ui`.
  `readDescriptor` refuses a `names.ui` that maps a name that isn't the interface's or to a sprite the set doesn't
  list, and a set with interface art that doesn't require every required interface name, by its own name for it.
  The page keeps the list it started with, and settles the set once the packs are installed (`installPacks`), so the
  sizes, the cursor and every icon come from it; it is settled again only when the list or the installed sets change. Choosing a theme in Options whose art differs reloads the page from the
  main menu, and during a game takes effect at the next load, with a hint saying so. `currentTileset()` is still Civ1's
  tileset, which nothing draws with by that name: the asset store's own pack (`interfaceTileset`), and Options' Assets
  row's. Until a package registers one, both throw, naming what to load;
  the asset store made as the page loads (`assetStore`) asks for its tileset only when it is first used.
- A save on a grid whose bundled pack isn't installed is refused naming the pack to import (`SavedGame.needs-import`,
  `tilesetToImport`), one imported rather than one that ships. Every grid has pixel art that ships, so a save loads
  without Civ1's or Civ2's art. A Civ2 game is drawn with Civ2's art where it's imported, and otherwise with the
  isometric pixel art (`followSavedRuleSet`); it's refused, naming Civ2's art (`SavedGame.needs-rules-art`), only when
  neither is installed, as when the pixel art's sheet couldn't be loaded.

### Civ2's descriptor

`civ2.json` names only sprites the Civ2 extractor cuts, under its names, and requires every one the map can ask it for
(`npm run test:tilesets` checks both). Its choices:

- Terrains by their own name lower-cased, with Arctic as `glacier`; Civ1's River is drawn on grassland's base with the
  river overlay; Forest, Hills and Mountains on their own `base-0` with their 16-way overlays; Glacier (Civ2's own) is
  its base alone. No `base-1`, no dither, no fog (Civ2 has none). Irrigation is drawn over the terrain.
- Civ2's River is a terrain feature on any land, not a terrain (M2a, #1008): `families.terrain.features` has the terrain
  family draw it over the square's own terrain, after its forest, hills or mountains and before irrigation, as Civ2
  does, joined to a river beside it of either kind and to water. It has river mouths as Civ1's River has, and is never
  drawn as a special.
- Specials: as each terrain's Civ2 resource, by `Terrain:Feature`. Civ2's two a terrain as its rules place them (Oil is
  `desert/desert-oil` on Desert and `glacier/glacier-oil` on Glacier, and Grassland's Shield `grassland/resources`), and
  Civ1's by the nearest, with `Swamp:Oil` as `swamp/peat` (Civ2's swamp has no oil).
- Units by the MGE default names (RULES.TXT is ignored): Horseman `horsemen`, Knight `knights`, MechanizedInfantry
  `mech-inf`, Musketman `musketeers`, Nuclear `nuclear-msl`, Rifleman `riflemen`, Sail `caravel`, Spearman `phalanx`,
  Swordman `legion`, Tank `armor`, Warrior `warriors`; of Civ2's own, AlpineTrooper `alpine-troops`, CruiseMissile
  `cruise-msl`, MissileCruiser `aegis-cruiser`, StealthBomber `stlth-bmbr`, StealthFighter `stlth-ftr` and the plural
  for Archer, Crusader, Dragoon, Engineer, Fanatic, Marine, Paratrooper, Partisan and Pikeman; the rest their own name.
- No improvements or Wonders: the Civ2 extractor cuts none, so the city screen names them without a picture.
- Cities by style per civilization, fixed for the game: Civ2's own style for the civilizations it has (`@LEADERS`),
  and one by region for the rest, `ancient-classical` for any other. Sizes 1–3, 4–7, 8–11 and 12 and over; walls
  from `walled-`.
- Coast quarters are named for their three neighbours last-clockwise first: the top quarter `n` for `ne`, `n`, `nw`,
  so `n-001` has land along its NW edge (`tests/ui/tilesetDrawing.ts` pins one case per quarter against `civ2.json`).
- Units and cities are 64 × 48, drawn 16 px above the tile. The map draws its units over its cities for a `styles`
  pack (`MapView2D`), so a tall unit on the tile in front stands in front of a city; Civ1's box cities stay over their
  units. A `styles` city's own units aren't drawn over it (`Units`), all but the active one: `Cities` marks it occupied
  (#1122) with a box in its player's colours, the first edged with the second, 6 native px square on the tile's left
  halfway down, where every grid's tile is its full width.
- The active unit's ring is the tile's diamond (`Projection.outline`), drawn on the map under the unit
  (`ActiveUnit.setRing`), in the theme's ring colours over its halo, its line as wide as the map's scale makes it:
  steady with the ring alone, blinking with the unit with both. Over the map it would cut through the tall sprite. The
  square grid keeps its pulsing ring over the map.
- A choice list fits a tall unit's icon in its square (`object-fit: contain`). A stack shows `units/shield-back` 4 px
  up and left of the shield.
- Yield icons (#999): `yields` names the small 10 × 10 icons, `icons/small/{yield}`, Food `food`, Production `shield`,
  Trade `trade` (and Luxuries, Gold and Research, which no square yields yet), all under `assets.optional`, so the map
  needs no `ICONS.GIF`. Its `area` is the diamond's middle half across and five eighths down (32 × 20 of the 64 × 32
  tile): a square's usual two-by-two of icons sits inside the diamond, two rows of 10 px don't overlap, and five or
  more icons reach no more than a pixel or two past its slanted edges at the corners.

## Hosted sets (#1063)

A set that ships with civ.one is served beside the game rather than imported. The pixel art's square set
(`civ1-pixelart`) is the first, and its hexagonal one (`hex-pixelart`) the second; [asset-library.md](asset-library.md)
has the design.

- **Hex.** The hexagonal set is installed as it ships, so every new game offers the hex grid (#1122), and a save on
  hex loads and is drawn with it (`supportedTopologies`, `drawnTopologies`, and the menus' `canLoad`).

- **The build.** `tools/lib/hostedSets.js` finds the sets the workspace packages declare (`civ-clone.hostedSets` in
  their `package.json`, each a descriptor whose sprites are the PNGs beside it), and packs each one's sprites, those its
  descriptor lists, into one sheet and an index of each sprite's rectangle: `dist/sets/<id>.<hash>.png` and `.json`,
  the hash of the sheet's pixels and the index. It fails when a sprite the descriptor requires has no PNG. It tells
  the declaring package the names in `sheets.js` beside it (git-ignored, typed by the package's `sheets.d.ts`), which
  it passes to `registerTileset` (`hosted`). `npm run build:generate-hosted-sets` runs it, and so do `esbuild.js`
  before every build (`build`, `build:dev`, `watch`), the suites' runner for a ui suite (`tools/lib/suite.js`) and
  `npm test`.
- **Loading, when it's needed.** `installPacks` adds the hosted sets to the store like any other pack (`packFor`,
  with its `hosted` sheet), but `AssetStore.load` reads only the imported packs. A hosted set's sheet is fetched once
  something is to draw from it (`ensureTilesetLoaded`, `AssetStore.loadHostedPack`): at start-up only when the
  interface's art is that set, as the theme's sets before it aren't there, or a grid's chosen art is; otherwise as a
  game on its grid starts (`prepareStart`, which `GameSetup.start` and New Game wait for, and `bootstrap.ts` provides
  as `prepareMapArt`) or loads (`ensureMapArt` in `bootstrap.ts`). So a player who has imported Civ1's art and chosen
  nothing else fetches nothing. The sheet and index are fetched, the sheet decoded (`decodeSprite`) and each sprite
  the descriptor lists cut out of it (`cutSprite`), under its usual key (`spriteKey`), into the lookup the imported
  sprites are in, all within 15 seconds (`loadHosted`). Nothing of a hosted set is read from or written to the
  browser's storage, so it loads with storage blocked (#850).
- **When it can't be loaded.** One the page draws from as it starts is logged and left uninstalled, and what's drawn
  is settled again without it. One a game needs stops that game starting, saying why (`gameFailed`), with the menus
  still there; a loaded game's stops the start (`showStartFailure`).
- **Installed by declaration.** `installTilesets` installs a hosted set before its sheet is fetched, with its
  descriptor's own colours (only an imported set goes through `withImportedKeys`), unless its state says it isn't
  complete: `installPacks` says so of one whose sheet didn't load. Civ1's, the interface's pack, is installed unless
  its sprites are found missing; a store that opens but can't be read to say (`AssetStore.isComplete` is null)
  leaves it installed, as before, when its sprites were read all the same, and otherwise uninstalls it, so the pixel
  art stands in rather than a game drawn blank; one the browser won't open (#850) has nothing imported, so the pixel
  art stands in.
- **The interface's art.** Both themes list Civ1's art, then the pixel art's (`interfaceArt`). A player who has
  imported Civ1's sees what they saw before, and one who hasn't sees the pixel art's interface art. The menus offer a
  game whenever the interface's art is installed (`hasInstalledInterfaceArt`) and a grid has art
  (`supportedTopologies`), and say why not otherwise (`packages/menus/lib/playable.ts`): a first visit offline with
  nothing imported.
- **The map's art per grid.** `mapTileset(grid)` draws a grid's maps with the art the game's rule set names, as New
  Game learns it (`setRuleSetTileset`, from `playGame`: Civ2's, or the isometric pixel art without it), then the
  installed set the player chose for the grid (the option `tileset.<grid>`, `chooseMapTileset`), or, unchosen, the one
  imported for it, or the one that ships; settled once per grid until the installed sets, the options
  (`GameOptionsRegistry.onChange`) or the rule set's art change. Each hosted set has its zoom (`zoom.<id>`) like the others.
- **Which games there are.** New Game asks the worker for other games once any set beyond the interface's is
  installed, hosted ones included (`mayOfferOtherGames`, `presentTilesets`): Civ2's rules are drawn with Civ2's art
  where it's imported, and otherwise with the isometric pixel art, so they're offered with nothing imported.

## Icons drawn in code (#1463)

While a game is on the 3D map, every yield's icon, in every screen, is one drawn in code for that map, not a sprite cut
from a set's sheet: food, production, trade, gold, research, luxuries, pollution, unhappiness and corruption
(`packages/client/lib/drawnIcons.ts`). Each is a shape of its own with a dark edge, so it's told apart by its outline
before its colour and reads on light and dark alike, on the land and in a table. In a game on the 2D map the icons are
the art's own, as before.

- **Chosen as a game starts** (`GameSession#followMapArt`, `useDrawnArt` in `packages/game/lib/drawnArt.ts`), by
  whether games are drawn on the 3D map (`map3dReady`), before anything of the game is drawn. What's drawn keeps its
  picture, so nothing is drawn again mid-game: a page draws on the map chosen in Options when it first asked
  (`map3dHere`), the other map takes a new page, and a game that falls back to the 2D map as it starts draws the art's
  own icons from then on.
- **The asset store keeps each drawing** by a key of its own (`AssetStore#setDrawn`, `drawn/<which drawings>/<name>`),
  beside the sets' sprites: there at once at 64 px, for what draws a sprite on a canvas, and made again at the size
  it's shown at, three px to each CSS px, for an `<img>` (`shownAtURL`).
- **The interface asks as it always has,** by civ.one's name for a sprite (`interfaceSprite`, `interfaceSpriteKey`),
  and gets the drawing while there is one (`useDrawnSprites`), whatever the theme's art or the game's own. Corruption
  has a drawing of its own (`city/corruption`), where the art's is its Trade icon with an arrow darkened.
- **Shown smoothed, at an icon's width.** A drawing's URL ends `#drawn`, and `packages/assets/styles/_icons.scss`
  shows any such image smoothed, wherever a sheet's sprite is shown as its pixels, and an icon's width
  (`--tileset-icon`) wherever a place has no width of its own for it: a sheet's sprite is made the size it's shown, so
  some places set none. The city banners, the order buttons and a 2D map's yields (the classic city screen's squares),
  drawn on a canvas, fit the drawing to the place its sprite would take and smooth it (`drawnSpriteImage`). On such
  a 2D map a drawing is used whatever icons the map's pack has of its own, at the size of the pack's.
- **Not yet:** the people, the buildings' pictures and the status meters are the art's own (#1703, #1704).

## Sprite overlays

A sprite in `extract-data.json` can have an `overlay`: rows of palette indices, two hex digits per pixel, with `..`
keeping the original pixel. `extractSprites` writes it over the sprite once it is cut out, using the colours of the
player's own file's palette, and then knocks out the transparent colour. New sprites can be made from the originals
this way while the extractor holds only the changed pixels.

The women specialists are made like this: `city/people_tax_f`, `city/people_science_f` and `city/people_luxury_f` are
the Tax Collector, Scientist and Entertainer drawn over the men's sprites (#334).

## Optional assets

Not every extracted sprite is required. The women specialists are deliberately listed under the tileset's
`assets.optional` rather than `assets.required`, so assets imported before they existed still pass the readiness check.

Code that draws an optional sprite falls back to an older one. `assetStore.firstImported(paths)` returns the first of
`paths` that has been imported, or the last of them if none has. The city screen's citizens (`renderCitizen` in
`packages/city/components/lib/cityYields.ts`) ask for `[people_<type>_f, people_<type>]` for a woman specialist (from
`specialistSprites` in `packages/client/lib/citizens.ts`), so they show the man until the player imports again.

## Asset persistence and loading

`AssetStore` extends generic `Store` wrapper and provides:

- Persistent storage (`idb`) keyed by asset `name`. A record holds the sprite's PNG as `blob`. Imports from before #730
  hold a data URI in `uri` instead; `load` turns each into a `blob` the first time it reads it, and writes it back.
- The required sprites (286 for Civ1) as the runtime readiness check, and the optional ones. Both lists come from the
  tileset descriptor's `assets` (`packages/tileset-civ1/civ1.json`, through `currentTileset()` in
  `packages/assets/lib/tilesets.ts`, #56); `new AssetStore(tileset)` reads another one's. Civ2's pack is loaded beside
  it (see Installed packs).
- More packs beside that one (#97): `new AssetStore(tileset, packs)` or `addPack(pack)`, each an `AssetPack` (a
  descriptor's `id`, `storage` and `assets`, and `metadata: true` for a pack whose import keeps a record of its
  sprites' anchors, as Civ2's does), such as the map's when it isn't the interface's. `hasAllAssets(pack)`,
  `missingAssets(pack)` and `importedCount(pack)` say how far each one is imported; without a pack they mean the store's
  own tileset, which is what start-up waits for.
- `load()`: reads its packs' required and optional sprites, and no other's, into the one lookup (their keys never
  collide), with the import metadata of each pack that has some (`metadata(pack)`; `readMetadata(pack)` rejects for a
  record that can't be read), and decodes each sprite with
  `createImageBitmap` (or, if a bitmap hasn't come within 5 seconds, loads it as an `<img>`, whose `load` event comes
  in a background tab too: `decodeSprite`), and hands them to the map's lookup (`setSprites`). A sprite that will not decode, or an old record
  that cannot be read, is reported and left out, so it is drawn as missing rather than holding the game up. `load`
  never rejects: if the store cannot be read at all, the game goes on without the sprites, so the main menu and the
  import are still there. Of two loads at once, the later one's sprites are kept. `Renderer.init` awaits it before anything is
  drawn, so drawing code finds a sprite or its absence, never one still on its way. `ready` is the last load.
- `firstImported(paths)` for optional assets (see above).
- For the interface: `getScaled(path, scale)` and `getShownAt(path, width)` canvases from the decoded sprites, and
  `shownAtURL(path, width)`, the URL an `<img>` shows, made once per sprite and width. None of them keep a result for a
  sprite that isn't loaded.

The map layers look sprites up by name with `getPreloadedImage()` (for example `units/settlers` or `city/food`),
synchronously, from what `load` decoded.

A sprite's key, its record's `name`, is the tileset's `storage.prefix + name + storage.ext` (`spriteKey` in
`packages/assets/tilesets/TilesetDescriptor.ts`): `./assets/units/settlers.png` for Civ1, as the import has always stored
it. Another pack keeps its sprites under `./assets/<id>/`. `getPreloadedImage()` matches the whole key and nothing
else, so a second pack's sprite of the same name is never taken for Civ1's (#56).

It returns the decoded sprite itself, not a copy, and a blank canvas for a sprite that isn't loaded, with one console
error per missing sprite rather than one per draw. Caches built from the sprites, such as `replaceColours`,
`renderUnit` and the coast tiles, hand out shared entries that callers must treat as immutable, and are cleared
through `onPreloadedImagesChanged` on each load.

## Tileset descriptor and its schema

A tileset pack describes itself in a JSON descriptor (Civ1's is `packages/tileset-civ1/civ1.json`): its grid, tile
size and map scales, the sprites it has, how each kind of thing's sprites are named and put together, and how player
colours go on. `packages/assets/tilesets/tileset.schema.json` is a JSON Schema (draft 2020-12) for it, with a title or
description on each field, so a pack author's editor can complete and explain the fields and flag a wrong one as it is
typed (#869). A descriptor names it with `"$schema"`, as Civ1's does (`"../assets/tilesets/tileset.schema.json"`, from
its package beside `assets`) and Civ2's (`"./tileset.schema.json"`, beside it); another
pack points it at `https://civ.one/dist/tileset.schema.json`, where the build puts a copy (the schema's `$id`), or the
editor is told which schema the pack's descriptor has (VS Code's `json.schemas` setting). The game ignores `$schema`,
and the build leaves the schema's titles and descriptions out of the game's bundle (`esbuild.js`).

`readDescriptor` (`packages/assets/tilesets/TilesetDescriptor.ts`) checks a descriptor against the same schema first,
with the small checker in `packages/assets/lib/jsonSchema.ts`, which knows only the keywords the schema uses and refuses
a schema with any other. Its `x-message` annotations (ignored by other validators) are the sentences a refused pack is
told, such as `Tileset "civ1": families.road.method "dither" cannot be drawn yet (#92).`. Then it checks what a schema
cannot say:

- the grid is one the engine knows (the engine's list, so a new grid needs no change to the schema);
- `defaultScale` is one of `scales`, no sprite is listed twice across `assets.required` and `assets.optional`, and
  `fallback` is not the tileset's own id;
- the coast is a strip or named quarters, not both. A strip's `cell` is two `quarter`s, and its `order` names each of a
  square tile's eight neighbours once. Named quarters have `{corner}` and `{bits}` in their `sprite`, and each corner's
  `neighbours` are directions on the descriptor's own grid (`createTopology(grid)`), each once, with its `at` within the
  tile;
- each sprite name has only the placeholders the map fills there (`{terrain}` in `families.base.land` and the terrain
  family, `{dirs}` for a `bitmask` family, `{dir}` for `edges`, `{unit}`, `{corner}` and `{bits}` for the coast, `{style}`,
  `{size}` and `{walls}` for a `styles` city, …), and `families.base.under` only comes with a base per terrain, each
  terrain in it over one with a base of its own (not itself, and not one that is over another in turn);
- a colouring's `colours` has one entry per key, an `overlay` has a `sprite` and an `anchor` (and `replaceColours` has
  neither), only a unit's overlay has a `stack`, units show a stack somehow (a `stackOffset`, or an overlay's `stack`),
  and a city's `disorderIcon` is within the tile;
- a `box` city has an `inset` and an `occupied` colour, and no `styles`; a `styles` city has `styles` and an `overlay`
  colouring (its flag), and neither of a box's. Its style names are each listed once, the default and each civilization's
  are among them, its size buckets go up, and its `sprite` has each of `{style}`, `{size}` and `{walls}` that tells two
  sprites apart;
- a units or cities `anchor` above or left of the tile is within `geometry.overhang`;
- a pack's `yields.sprite` has `{yield}` and no other placeholder, each icon its `names` give is listed in `assets`, and
  its `area` is within the tile.

So a descriptor the schema accepts can still be refused; one it refuses always is. Neither checks whether the map can
draw the descriptor's grid at its tile size: that is for the map as it takes the tileset (`nativeTileSize` in
`packages/assets/lib/tilesets.ts`, and the grid's projection, registered with `registerGrid`).

### What the format says, and what the map draws

The format can say what a pack shaped like Civ2's needs (#152), so its descriptor can be written and checked before the
map draws it (`tests/ui/fixtures/iso-tileset.json` is one, its sprite names in the Civ2 extractor's style, with no sprites):

- **A base per terrain.** `families.base.land` with `{terrain}` (`terrain/{terrain}/base-0`), and `under` for a
  terrain drawn over another's base: Forest, Hills, Mountains and River over Grassland. A terrain `under` leaves out is
  drawn over its own base (Civ2's forest, hills and mountains each have one). The overlays (forest, hills, mountains,
  river) are the terrain family as a `bitmask` over the grid's edge neighbours, joined with `-`, so Civ1's River is the
  grassland base with the river over it. Only one base variant per terrain is used: Civ2's `base-1` alternatives are
  left out.
- **Roads and railroads over all eight neighbours**, with an `isolated` sprite rather than a dot.
- **A coast of named quarters.** `sprite: "terrain/coast/{corner}-{bits}"` and `corners`, each with its top-left `at`
  in the tile and its `neighbours` in the order `{bits}` writes them, one digit each, `1` for land: Civ2's top quarter
  `n` is named for `ne`, `n` and `nw` in that order (each quarter's last neighbour clockwise first), so `n-011` has
  land to the N and NW, and `n-001` to the NW alone. A coast tile is drawn with all four, those
  with no land beside them (`n-000`) too, as a coast quarter's water is not the open ocean's (Civ1's coast square has its
  open-water quarters the same way); the open ocean is its base alone. Each tile put together is cached by tileset and
  the quarters' bits.
- **Features drawn as terrain.** `families.terrain.features` lists terrain features the terrain family draws as a
  terrain of their own, over the square's terrain and joined as `matches` says (Civ2's River). A square is that terrain
  to its neighbours, and to the river mouths, when its terrain or one of its features has the name.
- **Variants and flavour.** A set may give a terrain other pictures for where it's fully joined (every neighbour the
  family looks at matches): `families.terrain.variants`, more of the joined sprite, and `families.terrain.flavour`, small
  pictures drawn over it on about `chance` of such squares. Each names its sprites with `{terrain}` and `{variant}` (1
  to `counts[terrain]`, by engine name), and `Landscape` picks one by a stable hash of the square's position
  (`squareHash`), so a stretch of a terrain isn't one tile over and over. A set that declares neither, as Civ1's and
  Civ2's art don't, is drawn as before. civ.one's pixel art has both.
- **River mouths by direction.** `families.riverMouth` is `edges` with `{dir}`: the Civ2 extractor names its four mouths
  `terrain/river-mouth/ne`, `se`, `sw` and `nw` (civ-clone/civ2-asset-extractor#1), the river bitmask's edge order.
- **No fog.** `families.fog` may be left out; the edge of what a player has seen is then drawn without one, a hard edge
  as Civ2 has. Nor do cursor or dither sprites have to be listed: dither is not drawn.
- **Shields.** An `overlay` colouring: `sprite` (the shield) drawn over the unit with its `keys` swapped for the
  player's colours, its top-left corner at `anchor`, and `stack.sprite` (the back-shield) drawn behind it, `stack.offset`
  from it, for a unit in a stack. `units.stackOffset`, Civ1's copy of the whole unit behind a stack, may then be left
  out.
- **Anchors per sprite.** An `anchor` is a point in native px, or the name of an anchor each sprite carries, such as
  `"shield"`. Those come with the pack's sprites, not its descriptor: `SpriteAnchors`, by sprite and then anchor name
  (`{ "units/settlers": { "shield": { "x": 12, "y": 12 } } }`), as the Civ2 extractor's `metadata.json` gives them from
  marker pixels in the player's own copy. At runtime the map reads them through `spriteAnchors(tileset)` and
  `resolveAnchor(tileset, sprite, anchor)` (`packages/assets/lib/spriteAnchors.ts`), a registry by tileset id that
  whatever loads a pack's sprites fills with `setSpriteAnchors(id, anchors)` (the Civ2 import, when it comes). A sprite
  without the anchor named has nothing drawn there: no shield, no flag, and its size written where `labels.x` and
  `labels.sizeBaseline` put it.
- **City styles.** `cities.mode: "styles"` with `sprite: "city/{style}/{walls}{size}"`, `styles` (the style names, a
  default, a style by civilization as the engine names it, the city size each `{size}` bucket starts at, and the
  `{walls}` words), and `labels.size`, where the size is written. The player's flag is the cities' `overlay` colouring:
  `{ "mode": "overlay", "sprite": "city/flag", "keys": [...], "anchor": "flag" }`, the flag sprite (which the Civ2
  extractor cuts from the first, red, flag) with its two colours as the keys, swapped for the player's, at each city
  sprite's own `flag` anchor.
- **Not yet: a city style by era.** Civ2 changes a civilization's city style as it reaches later ages. The format has one
  style per civilization (M1's decision D4); a style by era needs the engine to send something the renderer can key it
  on, as the renderer knows no rules, so it is not in the format.
- **Tall sprites.** `units.anchor` and `cities.anchor` put a sprite's top-left corner above the tile (`{ x: 0, y: -16 }`
  for a 64 × 48 sprite on a 64 × 32 tile), with `geometry.overhang.top` leaving room for it.
- **Yield icons.** `yields` gives the pack's own icons for a worked square's yields on the map (#999): `sprite` with
  `{yield}` filled from `names`, by yield as the engine names it (`{ "Food": "food", "Production": "shield", … }`), and
  the `area` of the tile, as parts of its width and height, that they are laid out in. Left out, the map draws the
  interface's `city/<yield>` icons from the top-left corner of the tile's box, as Civ1's map always has.
- **Fallback.** `fallback` names the tileset the sprites this one leaves out come from: interface art under `assets.ui`
  prefixes it does not have, and missing optional sprites. Nothing looks sprites up there yet (the yields' fallback is
  the interface's pack, by the `Yields` layer itself).

`validateDescriptor` is `readDescriptor` and then `notDrawnYet`, which names the first thing in a descriptor that the map
cannot draw yet: a `box` city with an `overlay` colouring, or with an `anchor` (its sprite goes `inset` in from the
tile's corner). Every tileset the game
uses goes through `validateDescriptor`, so `Cities`, which takes a box city's colouring as `replaceColours`, can rely on
it. Each of those leaves the list as the map learns to draw it.

The map draws the shields, styles cities and tall sprites (#97): `renderUnit` draws a unit's sprite as it is, then the
back-shield for a unit in a stack and the shield over it, both recoloured, cut off at the unit sprite's edges; `Units`
and `ActiveUnit` draw it at `units.anchor`, with no copy behind a stack when there is no `stackOffset`; `Cities` draws
a `styles` city's sprite at `cities.anchor` with no box, its flag, recoloured, at the sprite's `flag` anchor, and its
occupied box when it has units in it (a
rival's city is drawn without walls, as the page is not told its improvements, #688); `CityNames` writes the size from
the sprite's `labels.size` anchor, left-aligned; and `Unworkable` fills the projection's `outline()`, a diamond on the
isometric grid, rather than the tile's box. The interface's own art the map draws over its tiles (the yields, a city's
unhappy citizen, the banners' icons, the action buttons' pictures) comes from `interfaceArt()`, the theme's, whatever the
map is drawn with, through `Map.getInterfaceImage`; except the yields of a pack that declares its own (`yields`, #999),
which `Yields` takes from the map's pack, icon by icon, wherever that icon is imported (`hasPreloadedImage`), and from
the interface's where not (or, while the 3D map is in use, draws in code in the place of either, see "Icons drawn in
code"). It lays those out in a block centred in the pack's `area`, one row or two of
`tileYieldGrid`'s columns, each icon its own size apart or closer, so the block fits the area while an icon does; the
largest icon drawn sets the spacing. A pack without `yields` is drawn as before, each icon at `tileYieldIcons`'
fraction of the tile's box, on a grid whose tiles fill their boxes. Where they have a shape of their own (`outline()`:
the hexagons, the isometric diamonds), the interface's icons are laid out the same way in `innerArea`, the box inside
that shape whose shorter side is longest in px (22 × 23 of a 32 × 36 hexagon), so they don't spill on to the
neighbours (#1122). What the format itself refuses (a `corners` or
`dither` family other than the coast) is refused by the schema.

## Runtime usage patterns

- The main menus offer the game's items (new game, Earth, customise world, load game, Continue) when there is art to
  draw a game with (`canPlay`, #1063), and say why not in their place.
- Renderer sets custom cursor using the interface art's `cursor/torch`, enlarged to its `ui.cursor`, once it's loaded.
- Windows and reports (city screen, City Status, Happiness, Trade and Science reports) resolve images from
  `AssetStore` by canonical path, through `shownAtURL(path, width)`. The width is the tileset's
  `ui` size (#729): `ui.icon` for a yield's icon, `ui.citizen.width` for a citizen. `getShownAt` enlarges the sprite a
  whole number of times to at least that width, and the stylesheets show it at that size through `--tileset-icon`,
  `--tileset-citizen-width` and `--tileset-citizen-step`, which `setTilesetSizes` sets on `:root` at start-up.
- Map layers look up the decoded sprites (see above).

## Edge cases and current behavior

- Missing required files produces explicit translated error in import window.
- Optional "replace existing" allows re-extracting even if assets exist. The checkbox is drawn ticked, but the option
  starts off and only follows the checkbox once it is changed.
- Browser-specific caveat: Brave fingerprinting can distort imported visuals (noted in README, and shown in the import
  window when `navigator.brave` is present).
- The required list is large, so any mismatch in naming/path conventions fails readiness. `npm run test:tilesets`
  checks that the extractor cuts out every sprite the tileset lists, and no other.
- `npm run test:tilesets` also reads the Civ2-shaped fixture, and checks each way a descriptor in that format is
  refused and each thing `notDrawnYet` names.
- `npm run test:json-schema` checks the schema checker keyword by keyword, and that it refuses a schema with a keyword
  it doesn't know.
- An image that fails to load is not cached, so a later import can replace it.
- `npm run test:asset-slices` checks that every unit sprite in `extract-data.json` is cut out at 15×15 (#12).
- `npm run test:sprite-keys` checks that every sprite the map asks for is found as it was before lookups took the whole
  key, and that a second pack's sprites are not taken for Civ1's.

## Rewrite recommendations

- Isolate extraction, validation, and persistence into a dedicated asset service module.
- Version the asset schema (to support future tilesets/asset packs). Done for the tileset descriptor (`schema: 1`,
  #56); the store's records themselves are still unversioned.
- Move required-asset manifest to declarative data file instead of hardcoded class field. Done: the tileset
  descriptor's `assets` lists (#56).
- Preserve IndexedDB caching, but add migration strategy for asset format changes. Partly addressed: optional assets
  with a fallback (`firstImported`) let new sprites arrive without invalidating an existing import, and a re-import
  extracts only the groups with something missing.
