# web-renderer

The browser game of [civ-clone](https://github.com/civ-clone/civ-clone): an open
source, plugin-driven clone of Sid Meier's Civilization (1991), written in
TypeScript. This repository is the page you play on, the map and windows it
draws, and the Web Worker that runs the engine behind them.

**Play it at [civ.one](https://civ.one).** Every push to `main` deploys there.

## Playing

Nothing needs importing to play: civ.one comes with its own pixel art, for the
map and the interface. If you have an original copy of Civilization, its art is
an upgrade: on the main menu choose **Options**, then the **Art and sound** tab
and **Import and choose…**, then **Import…** beside Civilization, and give it `TER257.PIC` and `SP257.PIC`, and `SP299.PIC` too for
the improvement and Wonder icons. Art and sound imports the rest, each on its
own and in any order: Civilization's music from `ASOUND.CVL`, and, to draw the
isometric map with its art, Civilization II's `TERRAIN1.GIF`,
`TERRAIN2.GIF`, `UNITS.GIF` and `CITIES.GIF`, with `ICONS.GIF` and `PEOPLE.GIF` for its own yield icons and
citizens (all optional). Files are read in your browser and kept in its storage;
nothing is uploaded. Art and sound is also where you choose the art each map is
drawn with. (On Brave, put Shields down for importing and playing, or the images
come out "farbled".)

What's there, in brief: the whole of Civilization's rules as far as we know them
from v474.05, and Civilization II's as a game of their own, with Civ 5-style
notifications for the choices that can wait and a modern interface over the top.
Each game can be played on a square, isometric or hex map, and on a 3D map
(Options' Map tab), with add-ons to tick in a new game: Religion, Culture,
Natural Wonders, Promotions, Upgrades and Strategic resources. You can set a
game up seat by seat (human or
computer, civilization and leader or Random, which AI plays a computer seat),
watch a game with no human player as any of its civilizations or the whole map,
pausing it between turns, play on Earth at three sizes, square or hex, with all
of the original's civilizations and the world's, save and load (the file remembers who played each seat, and lets you reassign them on
loading), read a Civilopedia, see what changed in each release from the
version in the corner of the menu, and read how the project got here in About,
beside it. The AI is simple but plays the whole game,
including war, diplomacy, barbarians, pollution, the space race and conquest.
Open problems and ideas are the
[issues](https://github.com/civ-clone/web-renderer/issues).

### Screenshots

![The Vikings' heartland on the 3D map, with cultural borders](https://github.com/civ-clone/.github/blob/master/profile/screenshots/3d-map-heartland-tilted.jpg?raw=true)
_The Vikings' heartland on the 3D map, with cultural borders_

![A hex map late in the game, drawn with civ.one's own pixel art](https://github.com/civ-clone/.github/blob/master/profile/screenshots/hex-map-pixel-art-late-game-borders.png?raw=true)
_A hex map late in the game, drawn with civ.one's own pixel art_

![Civilization II's rules on an isometric map, drawn with its art](https://github.com/civ-clone/.github/blob/master/profile/screenshots/civ2-isometric-map-civ2-art.jpg?raw=true)
_Civilization II's rules on an isometric map, drawn with its art_

The [screenshot gallery](https://github.com/civ-clone/.github/tree/master/profile/screenshots#screenshots),
which all of civ-clone shares, has more.

## Running and changing it

[`docs/quick-start.md`](./docs/quick-start.md) is the place to start: how to run
the game locally (Node 24, pnpm, `npm run build`, any static server), how the
code is laid out, how to run the tests, and how to make and ship a change to one
of the engine packages with `./tools/civ`.

In short:

```bash
git clone https://github.com/civ-clone/web-renderer.git
cd web-renderer
pnpm install --frozen-lockfile
npm run build        # or build:dev, or watch
docker compose up    # serves on http://127.0.0.1:8080; or any static server
npm test             # about a minute: every suite, several at a time
```

The rest of [`docs/`](./docs/README.md) describes the implementation: the
architecture, the worker and the page, how data flows between them, the asset
system, the build and release, the AI arena, and the dated performance and
memory reviews.

Commit messages on `main` are the game's release notes, shown to players, so
each commit body says what a player will notice; `CLAUDE.md` has the rule and
`generate-changelog.mjs` applies it.

## Third-party libraries

- [esbuild](https://esbuild.github.io/) for the build, with
  [esbuild-sass-plugin](https://github.com/glromeo/esbuild-sass-plugin) for the styles
- [TypeScript](https://www.typescriptlang.org/) throughout
- [i18next](https://www.i18next.com/) for the text
- [idb](https://github.com/jakearchibald/idb) for `IndexedDB`
- [marked](https://marked.js.org/) for the release notes
- [linkedom](https://github.com/WebReflection/linkedom) for the UI tests
- [Prettier](https://prettier.io/) to keep it readable

### Images

- [Icons courtesy of feather icons](https://github.com/feathericons/feather)
- [Main menu background photo created by kjpargeter - www.freepik.com](https://www.pexels.com/photo/galaxy-digital-wallpaper-957085/)
