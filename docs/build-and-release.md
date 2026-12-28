# Build and Release

## Build toolchain

- Bundler: `esbuild` (`esbuild.js`)
- Styles: `sass` via `esbuild-sass-plugin` (`sass-embedded` is installed only because the plugin names it as a
  peer: it is used with the plugin's `embedded` option, which isn't set)
- Language: TypeScript
- Formatter: Prettier
- Package manager: pnpm (settings in `pnpm-workspace.yaml`, lockfile `pnpm-lock.yaml`)

## Bundle outputs

`esbuild.js` bundles six entry points into `dist/`:

- `src/css/app.scss` -> `dist/app.css`
- `src/js/backend.ts` -> `dist/backend.js`
- `src/js/frontend.ts` -> `dist/frontend.js`
- `packages/audio/musicWorklet.ts` -> `dist/musicWorklet.js`, the music's worklet (#126)
- `packages/map-3d/map3d.ts` -> `dist/map3d.js`, the 3D map with three.js, which `frontend.js` fetches only when a game
  starts in 3D (`docs/3d-renderer.md` §2.4)
- `packages/map-3d/debug/map3d-debug.ts` -> `dist/map3d-debug.js`, the 3D map's debug page's own script. The build
  copies the page itself, `packages/map-3d/debug/map3d-debug.html`, to `dist/map3d-debug.html`. It draws a made-up
  world on any grid with `dist/map3d.js`, with no game (`docs/3d-renderer-plan.md` 1.1b).

`frontend.js` starts `dist/backend.js` as a Web Worker (`src/js/frontend.ts`), so both
have to be served from `dist/`. It also copies `changelog/releases.json` to
`dist/releases.json`, which the Releases window fetches when it opens (#476). And
it copies the tileset descriptor's JSON Schema to `dist/tileset.schema.json`, and the
sound set manifest's to `dist/sound.schema.json` (#1063), where pack authors' editors
can be pointed at them (#869, `docs/asset-system.md`); the copies in the bundle have
their titles and descriptions left out.

Before bundling, it builds the hosted sets' sheets (#1063, `tools/lib/hostedSets.js`): each set that ships with
civ.one, such as the pixel art, as one sprite sheet and an index of where each sprite is in it,
`dist/sets/<id>.<hash>.png` and `.json`, named by a hash of their content so the browser keeps them until they
change. The build fails if a set has no sprite for one its descriptor requires. The package that registers the set
is told the names in a git-ignored `sheets.js` beside it. The page fetches a sheet only when it draws from it: the
interface's art when that is the pixel art, or a map's as its game starts or loads (`docs/asset-system.md`).

`build.json`'s version goes on the URLs as `?v=`: on the worker's, the music
worklet's and the release notes' in the code (only `src/js/frontend.ts` reads
it, and gives the packages the version and the worklet's URL through
`@civ-clone/ui-client/lib/build`), and on `index.html`'s stylesheet and script when the
deploy workflow copies it to the site. The site is served with a ten-minute
cache, so without it a cached `frontend.js` could start a newer `backend.js`.

Notable options:

- `bundle: true`
- `keepNames: true`, but not for the 3D map's bundles (`map3d.js` and its debug page), which take in none of the
  engine: keeping names wraps every function in a call, and made the map take about 14% longer to build its land.
  The suites' bundles (`tools/lib/suite.js`) drop it the same way where none of the engine's packages but
  core-world's, and not `packages/worker-client`, is among their inputs
- `sourcemap: true`
- `minify: true` by default (`dev` arg disables minify)
- Optional watch mode (`watch` arg): an esbuild context told to watch, which rebuilds when a file changes
- `target: 'es2022'`, less class static blocks (`supported`): esbuild no longer reads the target from
  `tsconfig.json`, and would otherwise write the newest syntax there is. Without static blocks, `keepNames` has
  esbuild rewrite the fields and private members of named classes to WeakMaps, as the old build did for the
  frontend's own code
- The engine's TypeScript, not the JavaScript compiled from it, and the project's own `tsconfig.json` for every
  file: `tools/lib/engineSources.js`, which every esbuild build here that bundles the engine (the game, the
  suites, the tools) is given.
  The engine's packages ship both, and esbuild takes the `.js` inside `node_modules` unless told otherwise, which
  made the worker's bundle two thirds larger. `npm run test:engine-sources` builds the worker and checks that no
  engine file in it is the compiled one, and that none is there twice
- Loaders: `.png` and `.svg` are inlined as data URLs, `.jpg` is emitted as a file
  named by content hash (the main menu background, `main-menu-bg-<hash>.jpg`), and
  `.build` is loaded as text

## npm scripts (from `package.json`)

- `build`: prebuild + production bundle
- `build:dev`: prebuild + non-minified bundle
- `prebuild`:
  - generate plugin imports
  - generate translation imports
  - build the hosted sets' sheets into `dist/sets` (`build:generate-hosted-sets`, which `esbuild.js`, the suites'
    runner and `npm test` run too)
  - TypeScript compile check
  - Prettier format write
  - generate `build.json` version string
- `watch`: esbuild watch mode
- `ts:compile`: `tsc --build tsconfig.json`, a typecheck of `src/js` and every
  `packages/*` (#339), with TypeScript 5 (#361)
- `ts:compile:tests`: a typecheck of `tests/` (`tsconfig.tests.json`, via
  `tools/typecheck-tests.js`)
- `ts:compile:strict`: the same code as `ts:compile`, checked stricter
  (`tsconfig.strict.json`, via `tools/strict-types.js`, #869): a method that
  replaces its parent's says `override` (`noImplicitOverride`), and what is read
  from a list or looked up by key may be `undefined` until shown otherwise
  (`noUncheckedIndexedAccess`). The check also reads the engine's packages,
  which ship their TypeScript and don't pass these flags, and can't be fixed
  here: their errors are counted and left out, which is why the flags aren't in
  `tsconfig.json` itself. So are the second flag's in three byte-for-byte ports,
  the music driver and the OPL2 chip (`packages/audio/cvl/Driver.ts`,
  `cvl/Image.ts`, `opl/Opl2.ts`), which are all typed-array indexing. `tests/`
  isn't covered. Run it alone with `npm run ts:compile:strict`. An editor shows
  these errors only if it is pointed at `tsconfig.strict.json`; it uses
  `tsconfig.json` otherwise.
- `prettier:format` / `prettier:check`: Prettier over `src/**/*.{ts,scss}`
- `test`: generate the import lists, then `ts:compile`, `ts:compile:tests`,
  `ts:compile:strict` and every `test:*` script side by side
  (`tools/test-all.js`; most are suites run through `tools/run-suite.js`)
- `arena`: seeded headless games comparing a candidate AI with the baseline (`tools/arena.js`; see [`arena.md`](arena.md))
- `civ`: the engine multi-repo tool (`tools/civ`), used below
- `release:changelog`: add release-note entries for every commit since the newest one — see [Releasing](#releasing)

## Generated files in normal workflow

- `src/js/plugins.ts` (the default plugin set's imports and its `plugins` name-to-version manifest)
- `src/js/pluginSets.ts` (a loader per plugin, and each plugin set's plugins, worker rules and manifest, #668)
- `src/js/translations.ts`
- `build.json`

These are generated from local environment and package set, and all are
git-ignored, as is `dist/`. See
[`plugin-and-translation-loading.md`](plugin-and-translation-loading.md).

## Serving the app

From repository context:

- App shell expects `dist/app.css` and `dist/frontend.js` from `index.html`, and
  `frontend.js` loads `dist/backend.js` as its worker.
- `docker-compose.yml` provides an Apache static file container on port `8080`.

## Releasing

A release is: the engine packages it needs are published, and `main` is
pushed. The deploy build writes the release notes itself, so there is no
release commit. GitHub Actions builds
that commit and publishes it to
[`civ-clone/civ-clone.github.io`](https://github.com/civ-clone/civ-clone.github.io),
which GitHub Pages serves at **https://civ.one**.

The order matters in two places. The build copies `changelog/releases.json`
into `dist/` for `ReleaseWindow`, so the notes are generated before the build. And `build.json` records
`<version>@<HEAD>`, so a build is only ever of the commit being released — which
the pipeline guarantees.

### 1. The engine it depends on is published and resolved

If any `@civ-clone` checkout has unpublished commits, publish them first
(`npm run civ -- publish --pending`; see
[`engine-serialisation/04-package-workflow.md`](engine-serialisation/04-package-workflow.md)),
then resolve the renderer against them with a full reinstall:

```sh
rm -rf node_modules pnpm-lock.yaml
pnpm install --config.confirmModulesPurge=false
```

and check the tree before trusting anything built from it:

```sh
npm run civ -- duplicates   # one copy of each package
npm run civ -- stale        # every installed copy matches its checkout
npm run civ -- typecheck
npm run civ -- busy
npm run civ -- lint
npm test                    # typechecks src/ first — see below
```

`npm test` starts by generating `src/js/plugins.ts` and `translations.ts` —
git-ignored, so a clean checkout has neither, and the first deploy run failed
typechecking because only this machine had them — and runs `ts:compile`
alongside the suites, because nothing else typechecks the
renderer's own source: the suites are bundled with esbuild, which strips types
without checking them, and `civ typecheck` compiles the engine checkouts. A
type error there surfaced only when `npm run build` ran `prebuild` — as
`core-rule@0.1.5`'s `Rule._id` did, colliding with `DataObject._id` in
`DataTransferClient`.

Commit the lockfile. A release built against unpublished checkouts synced into
`node_modules` would work locally and be impossible to reproduce.

### 2. The changelog

The deploy build generates it (see [step 3](#3-push-main)), for every commit up
to and including the one it builds, so a push to `main` ships with its own
notes. It isn't pushed back to `main`, because that would trigger another
deploy. The **next commit made on top of `main`** carries it instead:

```sh
npm run release:changelog
git add changelog
```

Include the files in that commit, whatever it is. Usually it's the first
commit of the next branch, taken from an up-to-date `main`. It's what the 2023
commits did: each carried the entry for its parent. Don't make a separate
commit for it, because its subject would become a release note of its own.

If two branches both carry new entries, the second to merge conflicts in
`releases.json`. Take `main`'s copy and run `npm run release:changelog` again.

`npm run release:changelog` finds the newest entry in `changelog/releases.json` and, for every commit
after it, writes `changelog/<sha>.json` and adds the entry to the top of
`releases.json`, newest first. Existing entries are never rewritten — the last
one, `0.0.0`, was written by hand and exists nowhere else. It needs a GitHub
token for the external logs: `GITHUB_TOKEN`, or whatever `gh auth token`
prints.

What an entry contains:

- **Local changes** come from the commit message. Written one change per line,
  each line is a bullet. Written as a subject, a blank line and a body, the
  subject is dropped and each body paragraph becomes a bullet, with wrapped
  lines joined and `- ` items kept separate. Trailers at the end of the message
  are dropped however many blank lines come before them, but only known keys
  (`Co-Authored-By:`, `Claude-Session:`, `Signed-off-by:` and the like), so a
  closing `Note: …` stays and a `release:` subject is never mistaken for one.
  A paragraph that is only `Closes #nn.` is dropped too. So a commit
  message _is_ its release note, and is worth writing for a player as well as a
  reviewer. `npm run test:changelog` covers the shapes.
- **External changes** compare the `@civ-clone` packages resolved in the
  lockfile at the commit and its parent — `pnpm-lock.yaml`, or `yarn.lock` for
  commits from before the switch — and list each repository added, updated or
  removed, with the commit messages between the two published versions (tags
  `v0.1.x`, or bare `0.1.x` from before `civ publish`) or commits. A plugin's
  packages are one entry, by their repository (`plugin-religion`). `package.json` cannot be used for
  this: it holds `^0.1.0` ranges, which do not change when a patch is published.

An entry is built only from git and the lockfile (plus the engine repositories'
commit logs), so the one the build generated and the one committed later are
the same bytes. `changelog/<sha>.json` files that already exist are reused, not
regenerated, unless `--force` is passed.

The release window doesn't list entries one by one. It groups them by day at
display time (`packages/client/lib/releaseDays.ts`, #355), in the player's own
timezone. A day takes its newest commit's version and date, lists every
bullet newest first, and joins each package's external logs. Bullets from
dev-only commits (`chore:`, `test:`, `docs:` and so on) go under a collapsed
"Behind the scenes". `releases.json` itself stays one entry per commit.
`npm run test:release-days` covers the grouping.

Before 2026-09-27 each release had its own `release:` commit carrying the
entries up to its parent. Those commits stay in the history and in the notes.

`node generate-changelog.mjs <sha>` prints a single entry.
There is no script to rebuild `releases.json` from scratch: doing so would
delete the `0.0.0` entry.

### 3. Push `main`

```sh
git push origin main
```

That is the deploy, and merging a PR into `main` does the same.
[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) runs on every
push to `main`. Five jobs run side by side, each on a full-history checkout with
a frozen `pnpm install` and `node generate-changelog.mjs --release` (with the
workflow's `GITHUB_TOKEN` for the engine commit logs): four run a quarter of
`npm test` each (`--shard`), and the fifth runs `npm run build` and hands the
build on. When all five have passed, a last job mirrors `dist/` and `index.html` into
[`civ-clone/civ-clone.github.io`](https://github.com/civ-clone/civ-clone.github.io)
and commits "Updates from build `<sha>` of web-renderer." A further job then
[publishes the build to itch.io](#itchio), once that is set up. GitHub Pages serves
that repository's `master` at the root, with `CNAME` pointing at `civ.one`.
Watch it with `gh run watch`; it can also be re-run by hand from the Actions tab
(`workflow_dispatch`). Only one deploy runs at a time, and a newer push waits for
the running one rather than cancelling it. If the built files match what the site
already has, nothing is committed.

It pushes with a deploy key: the public half is on `civ-clone.github.io` with
write access ("web-renderer GitHub Actions deploy"), the private half is the
`CIV_ONE_DEPLOY_KEY` secret on this repository. To rotate it, generate a new
ed25519 key, replace both, and delete the old deploy key.

It mirrors `dist/` with `rsync --delete`, so superseded hashed assets are
removed rather than accumulating as they did with `update.sh`'s `cp -R`.
The one exception is the hosted sets' files the last build asked for
(`dist/sets/`), which are put back for one more deploy: the sheets and sets of
models' manifests named in the old `frontend.js` (#1114), and the models those
manifests name (#1324), which `frontend.js` doesn't (`tools/sets-asked-for.js`).
A page opened before the deploy, or cached from before it (the site has a
ten-minute cache), still asks for them, as it fetches a sheet only when it needs
one: without them, that art would be left uninstalled, and the 3D map would
find a set's manifest but none of its models. A page opened before two deploys
can still find a sheet it hasn't fetched yet gone.
`CNAME` and `favicon.ico` exist only in the site repository and are left alone.

To look at a build before pushing:

```sh
npm run build
docker compose up    # http://localhost:8080
```

`build` runs `prebuild` first: plugin and translation imports, a TypeScript
check, `prettier:format` over `src/`, and `build.json`. Every generated file is
git-ignored, so `git status` should still be clean afterwards; if prettier
changed tracked source, commit that before pushing.

### itch.io

The same build also goes to itch.io, by the deploy workflow's `itch` job, which
runs after civ.one is published. It pushes `index.html` and `dist/`, less the
source maps, to the `html5` channel with
[butler](https://itch.io/docs/butler/), naming the upload with `build.json`'s
version. A failure there doesn't undo the civ.one publish, but it turns the run
red, and the next deploy waits for the job to end. The job is skipped until the repository has an `ITCH_TARGET` variable,
so set it up like this:

1. On itch.io, create the project, with **Kind of project** set to **HTML**.
2. Make an API key at <https://itch.io/user/settings/api-keys> (treat it as a
   key to the whole account) and store it as a secret (the command asks for it):
   `gh secret set BUTLER_API_KEY --repo civ-clone/web-renderer`
3. Name the project, in lower case:
   `gh variable set ITCH_TARGET --body <user>/<game> --repo civ-clone/web-renderer`
4. Run the deploy (`gh workflow run deploy.yml --repo civ-clone/web-renderer`), or push to `main`.
5. After the first upload, on the project's **Edit game** page tick **This file
   will be played in the browser** beside it, choose how it is shown (**Click to
   launch in fullscreen** suits the game best), and save. A new project is a
   draft: set its **Visibility** to **Public** when it's ready to be seen.

Saves and options are kept by the browser for the address the game is served
from, so those on itch.io are separate from civ.one's.

### Deploying by hand

If Actions is unavailable, the old route still works from a sibling checkout:

```sh
git clone git@github.com:civ-clone/civ-clone.github.io.git ../civ-clone.github.io   # once
cd ../civ-clone.github.io
git pull
./update.sh          # copies ../web-renderer/dist and ../web-renderer/index.html
git add -A
git commit -m "Updates from build $(git -C ../web-renderer rev-parse --short HEAD) of web-renderer."
git push
```

Build first, on the commit being released. `update.sh` copies over the old
`dist/` without deleting anything.

## Previewing a pull request

`.github/workflows/preview.yml` puts a pull request's build at `https://beta.civ.one/b/pr-<number>/`, so it can be
tried from somewhere else before it merges. It's on a server of its own, and has nothing to do with the deploy to
civ.one.

[beta.civ.one](https://beta.civ.one) itself is the test site, with the add-ons that civ.one doesn't offer yet. Its older
address, `civ.pixolium.co.uk`, still serves the same files, but a browser keeps each hostname's saved games and options
apart. Previews share the test site's, as they're on the same hostname.

- Run it by hand from the Actions tab or with `gh workflow run preview.yml --ref main -f pull_request=<number>`.
  Always from `main`: the `preview` environment, which holds the server's key, refuses any other ref.
- It builds nothing. It takes the build the Test workflow kept for the pull request's newest commit (three days), so
  that run's build job has to have passed first, and the build is of the pull request merged with `main` as it was when Test ran.
- Each run asks for approval before it uploads. Read a pull request from a fork before approving: its scripts
  are then served from that hostname, beside every other preview.
- None of the pull request's code runs in this workflow. Keep it that way: no checkout, install or script of a
  branch's here, where a run is on `main`'s ref and shares its caches with the deploy.
- On the server the key belongs to `civ-deploy` and is tied to `rrsync -wo /srv/civ-pixolium/b`, so it can only write
  under that folder. `PREVIEW_SSH_KEY` (secret) and `PREVIEW_KNOWN_HOSTS` (variable) are the environment's.
- A merged pull request's folder stays until I remove it on the server.

## Rewrite recommendations

- Keep build-generation steps but separate formatting from build for deterministic CI.
- Replace absolute import generation with relative manifest generation.
- Add a dedicated dev server workflow (if moving to a framework bundler).
- Keep changelog format if in-app release window remains a feature.

## Adding an engine package

Every installed `@civ-clone/*` plugin must belong to a plugin set (#668). A package that a set's plugins depend on, however indirectly, joins that set by itself. A standalone package must be named in a set in `package.json`'s `civ-clone.sets`, or listed in `civ-clone.excludes`. Otherwise `buildPluginList.js` stops the build, naming the package. It also stops if a set reaches an engine package that isn't installed at the root `node_modules/@civ-clone`.
