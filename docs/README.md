# web-renderer Documentation

This folder documents the current implementation of `@civ-clone/web-renderer`. The descriptions of the current system were checked against the code on 2026-10-08.

New here? [`quick-start.md`](./quick-start.md) is the practical guide: running
the game locally, where the code is, the checks to run, and how a change to one
of the engine packages is tested here and shipped with `./tools/civ`. The rest
of this folder describes how the code works.

## The rewrite plan

The plan for converting the renderer to a state-based architecture lives in
[`state-rewrite/`](./state-rewrite/README.md). It was not followed as written:
most of its performance goals were met by smaller changes instead, and its
README's Status section says what is left. Read that before any of the phase
documents.

The engine save/load work, which changed the `@civ-clone/*` packages as well as
this repo, is planned and recorded in
[`engine-serialisation/`](./engine-serialisation/README.md).

## Recommended reading order

1. [`architecture-overview.md`](./architecture-overview.md)
2. [`module-inventory.md`](./module-inventory.md)
3. [`runtime-data-flow.md`](./runtime-data-flow.md)
4. [`backend-worker.md`](./backend-worker.md)
5. [`frontend-ui.md`](./frontend-ui.md)
6. [`plugin-and-translation-loading.md`](./plugin-and-translation-loading.md)
7. [`asset-system.md`](./asset-system.md)
8. [`build-and-release.md`](./build-and-release.md)
9. [`known-issues-and-rewrite-notes.md`](./known-issues-and-rewrite-notes.md)
10. [`memory-testbed.md`](./memory-testbed.md)
11. [`ui-stress-harness.md`](./ui-stress-harness.md)
12. [`performance-review-2026-06.md`](./performance-review-2026-06.md)
13. [`memory-growth-analysis-2026-07.md`](./memory-growth-analysis-2026-07.md)
14. [`arena.md`](./arena.md)
15. [`asound-cvl-format.md`](./asound-cvl-format.md): the Civ1 AdLib sound driver and its music bytecode
16. [`asound-cvl-reverse-engineering.md`](./asound-cvl-reverse-engineering.md): how it was decoded, verification, tools (issue #126)
17. [`soak.md`](./soak.md): whole headless games of any plugin set, grid and players
18. [`network-play.md`](./network-play.md): how browsers connect for network play (a room joined from a link), with
    sources and a proof of concept; civ.one uses it behind `?multiplayer=1`, not offered yet

The two dated reports (12 and 13) keep their original findings, with a status
note at the top. Outstanding work is listed in [`TODO.md`](./TODO.md) and
[`TODO.memory-performance.md`](./TODO.memory-performance.md), and tracked in
GitHub issues.

## Scope and intent

- Capture how the current code behaves, not how it should ideally work.
- Highlight coupling points and risk areas for rewrite planning.
- Keep depth medium: broad system coverage with targeted details where architecture depends on them.

## Current high-level shape

- Frontend and backend are both TypeScript bundles.
- Backend runs inside a Web Worker and hosts game engine/client logic.
- Frontend owns DOM, canvas rendering, input handling, and interaction windows.
- Backend sends initial game data + incremental patches over a typed message transport.
- UI rebuilds live objects from the plain objects, refilling only what a patch changed (`IncrementalReconstituter`), and re-renders at most once per frame.

## Useful entry points

- App shell: `index.html`
- Frontend entry: `src/js/frontend.ts`
- Backend entry: `src/js/backend.ts`
- Backend orchestrator: `packages/worker-client/Game.ts`
- Backend data bridge: `packages/worker-client/DataTransferClient.ts`
- Frontend start-up: `packages/game/bootstrap.ts` (page scope) and `packages/game/GameSession.ts` (one game)
- Art and sound (#1063): the library, `packages/menus/components/LibraryWindow.ts`, and each set's import window,
  `packages/menus/components/ImportAssetsWindow.ts`, asking that set's import (`packages/assets/lib/packImports.ts`;
  Civ1's in `packages/tileset-civ1/lib/civ1Import.ts`, Civ2's in `packages/tileset-civ2/lib/civ2Import.ts`, the
  music's in `packages/menus/lib/civ1Sound.ts`)
- Asset storage/cache: `packages/assets/AssetStore.ts`
