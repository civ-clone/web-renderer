# 03 — Save Format and Hydration

> **Historical document.** It was last revised on 2026-10-08 (`7c9c73a7`) and describes the code as it stood then.
> Paths under `src/js/UI` and `src/js/Engine` have since moved to `packages/` (#825):
> see [`frontend-ui.md`](../frontend-ui.md) for where things are now.

The technical design. Assumes the `#private` → `private` migration from
[`02-design-review.md`](./02-design-review.md) §1 has landed, which is what makes
the hydrator generic instead of per-class.

> **Status, 2026-10-08.** Implemented in `core-save-game` (Stage 5) and shipped
> in the game (`b83e1db`, 2026-09-16). The game saves with
> `save(defaultGame, { name })` in `src/js/Engine/Game.ts` and loads through
> `src/js/Engine/loadGame.ts`; `src/js/UI/lib/savedGame.ts` handles the file.
> The shipped format differs from the sketch below in these ways — the type in
> `core-save-game/SaveGame.ts` is the reference:
>
> - `format` is **2**. Format 1 files are refused, because a `$class` of `Gold`
>   could mean either of two classes. Such classes now carry a `static type`.
> - `SerialisedEntity` has a `keys` field beside `state` (see
>   [What `inject` has to do](#what-inject-has-to-do-that-this-design-missed)).
> - There is **no `pendingEffects` field.** A `PendingEffect` is an ordinary
>   entity in the `pendingEffects` registry. Older files that carry
>   `"pendingEffects": []` still load.
> - An optional `cityNames` field records the city names already taken (#120).
> - Files are gzipped (`.json.gz`) where the browser has `CompressionStream`.

## Why this design and not the other one

Two designs were viable, and the `#private` decision picks between them:

| | Per-class contract | Generic hydrator (**chosen**) |
| - | ------------------ | ----------------------------- |
| Needs | `toState()` + `static hydrate()` on 24 classes | A field policy on 24 classes |
| Construction | Runs the real constructor with a suppressing `RuleRegistry` | `Object.assign(Object.create(proto), state)` — no constructor |
| Rule suppression | Required, and `EVENT_RULES` is an open set a plugin can break | Not required at all |
| New stateful field | Silently unsaved until someone updates `toState()` | Saved by default |
| Engine code | ~900 lines | ~250 lines |

The second column wins on every row, and the deciding one is the third: with no
constructor call there is nothing to suppress, so the unbounded correctness risk
in [`01-constraints.md`](./01-constraints.md) §3 disappears rather than being
managed.

## Principle: opt-out, not opt-in

Once fields are ordinary properties, `Object.keys(entity)` returns all of them.
The save takes **everything except an explicit exclusion list**.

This is deliberate. The two failure modes are not symmetric:

- Saving a field that did not need saving: harmless. A few wasted bytes, and the
  value is overwritten by recomputation.
- Failing to save a field that did: silent data loss, discovered by a player
  months later with no way to recover the game.

Opt-out makes the safe outcome the default. Adding a field to an entity gets it
persisted with no further action; forgetting to exclude a cache costs bytes.

```ts
export class Tile extends DataObject {
  static readonly transient = ['_ruleRegistry', '_yieldCache', '_neighbours'];
}
```

Three categories go in `transient`:

| Category | Examples | Why |
| -------- | -------- | --- |
| Injected collaborators | `_ruleRegistry`, `_workedTileRegistry`, `_advanceRegistry` | Re-injected from the `Game` context on hydrate |
| Derived caches | `Tile._yieldCache`, `Yield._valueCache`, `Tile._neighbours` | Recomputed on demand |
| Functions | `Spaceship._randomNumberGenerator` | Not serialisable; re-injected |

`DataObject` gains a static default so most classes declare nothing:

```ts
export class DataObject {
  static readonly transient: readonly string[] = [];

  static allTransient(): Set<string> {
    const out = new Set<string>();

    for (let c = this; c && c !== Function.prototype; c = Object.getPrototypeOf(c)) {
      (c.transient ?? []).forEach((f) => out.add(f));
    }

    return out;
  }
}
```

`allTransient()` walks the prototype chain, so a subclass inherits its parent's
exclusions and adds its own.

## The format

```ts
export type SaveGame = {
  format: 1;

  /** Compatibility gate — see "Compatibility" below. */
  engine: {
    /** Every loaded package at save time, name → exact version. */
    plugins: Record<string, string>;
    /** Build identifier, for reporting rather than gating. */
    build: string;
  };

  meta: {
    createdAt: number;
    turn: number;
    year: number;
    name: string;
  };

  /** Determinism — see 05-engine-plan.md Stage 2. */
  rng: {
    seed: number;
    /** Draws taken so far, so the stream resumes rather than restarts. */
    calls: number;
  };

  /** `DataObject` id counters, restored before hydration. */
  idCounters: Record<string, number>;

  /** Topologically ordered. */
  entities: SerialisedEntity[];

  /** Registry name → member ids, in registration order. */
  registries: Record<string, string[]>;

  /** Client descriptors — never the client objects themselves. */
  clients: Array<{ playerId: string; kind: 'human' | 'ai'; module: string }>;

  /** Serialisable continuations — see "Pending effects". */
  pendingEffects: Array<{ handler: string; data: Record<string, string> }>;
};
// As shipped: format 2, no `pendingEffects`, plus `keys` per entity and an
// optional `cityNames`. See the status note at the top.

export type SerialisedEntity = {
  id: string;
  /** `static type`, not `constructor.name` — see 02-design-review.md §7. */
  type: string;
  state: Record<string, unknown>;
};
```

### Reference encoding

Inside `state`, values are encoded by kind:

| Value | Encoded as |
| ----- | ---------- |
| Primitive | itself |
| `DataObject` instance | `{ $ref: 'City-1' }` |
| Class constructor (e.g. `_researching`) | `{ $class: 'Bronzeworking' }` |
| Array | array of encoded values |
| Plain object | object of encoded values |
| `Map` / `Set` | `{ $map: [[k, v], …] }` / `{ $set: [...] }` |

`$class` matters more than it looks. `PlayerResearch._researching` holds a
*constructor*, not an instance, and `CityBuild._building` holds a `BuildItem`
wrapping one. Decoding needs a name → constructor lookup, which the twelve
`ConstructorRegistry` instances already provide — they just need a `getByName`.

`Map` and `Set` appear in `Interaction._players` (a `Set<Player>`) and
`Tile._yieldCache` (a `Map`, but transient).

## The hydrator

```ts
// core-save-game/hydrate.ts
export const hydrate = (save: SaveGame, game: Game): void => {
  assertCompatible(save, game);

  restoreIdCounters(save.idCounters);
  game.rng.restore(save.rng.seed, save.rng.calls);

  const instances = new Map<string, DataObject>();

  // Pass 1 — allocate. No constructors, so no side effects and no ordering
  // requirement. This is what the #private migration buys.
  for (const { id, type, state } of save.entities) {
    const Type = game.classes.get(type);

    if (!Type) {
      throw new SaveError(`Unknown entity type '${type}' — missing plugin?`);
    }

    instances.set(id, Object.create(Type.prototype));
  }

  // Pass 2 — fill. Refs resolve against the complete map, so cycles are free.
  for (const { id, state } of save.entities) {
    Object.assign(instances.get(id)!, decode(state, instances, game));
  }

  // Pass 3 — re-inject transient collaborators.
  for (const [id, entity] of instances) {
    game.inject(entity);
  }

  // Pass 4 — registry membership, in saved order.
  for (const [name, ids] of Object.entries(save.registries)) {
    game.registry(name).register(...ids.map((i) => instances.get(i)!));
  }

  // Pass 5 — claimed civilisations and leaders (see below).
  reclaimConstructorRegistries(game, instances);

  // Pass 6 — pending effects.
  save.pendingEffects.forEach(({ handler, data }) =>
    game.pendingEffects.register(new PendingEffect(handler, data))
  );
};
```

Six passes, but only passes 1 and 2 touch entity data and both are flat loops.

> **As shipped**, pass 3 is `game.injectAll`, which also runs `onHydrated` hooks
> and checks no transient field is left `undefined`. Pass 5 rebuilds each unit's
> `Busy` rule. There is no pending-effects pass: effects arrive with the other
> entities. Claimed civilisations and city names are reclaimed last. The turn
> is restored from `meta.turn`.

**Allocate-then-fill removes the topological ordering requirement entirely.**
[`01-constraints.md`](./01-constraints.md) §5 established that the graph is a DAG
so a single ordered pass *would* work — but relying on that means a plugin adding
one field could break loading with a confusing error. Two passes cost nothing and
cannot be broken this way. Entities are still written in topological order for
diffability and human inspection, not because the loader needs it.

### `game.inject`

Transient collaborators are re-attached from the `Game` context:

```ts
inject(entity: DataObject): void {
  const wants = (entity.constructor as typeof DataObject).allTransient();

  if (wants.has('_ruleRegistry')) (entity as any)._ruleRegistry = this.rules;
  if (wants.has('_workedTileRegistry')) (entity as any)._workedTileRegistry = this.workedTiles;
  // …one line per known collaborator
}
```

Blunt, but explicit and greppable. A registry map keyed by field name would be
cleverer and harder to follow; there are about a dozen.

### What `inject` has to do that this design missed

Measured against a real game after Stage 4 landed, by rebuilding live entities
from `stateKeys()` alone — exactly what passes 1 and 2 above produce — and
calling their accessors. **Three of the four categories of transient field are
not collaborators**, and one of the three fails silently.

| Rebuilt | Result |
| --- | --- |
| `City.name()`, `City.player().id()` | correct — the collaborator case works |
| `City.keys()` | `undefined` |
| `City.toPlainObject()` | throws `Cannot read properties of undefined (reading 'forEach')` |
| `Tile.getNeighbours()` | throws `Cannot read properties of undefined (reading 'length')` |
| `Yield.value()` — the real value is `3` | **`undefined`, no error** |

**1. Caches need their empty value, not a collaborator.** They are lazily
populated behind a guard, and the guard is written against the field's
*initialiser*, not against `undefined`:

```ts
if (this._valueCache === null) { /* compute */ }   // `undefined === null` is false
```

So `Yield.value()` skips the compute branch and returns the uninitialised cache.
Every yield in a loaded game reads `undefined`, nothing throws, and the renderer
draws a city with no food. `Tile._neighbours` and `Year._cache` fail the same
way but throw, because their guards call `.length` and `.has`.

Five fields across the 29 declaring classes — `_neighbours` (`[]`),
`_yieldCache` and `_cache` and `_cachedSearch` (`new Map()`), `_valueCache`
(`null`). Few enough for the same explicit table as the collaborators.

**`inject` must therefore assert that no transient field is left `undefined`**,
and that assertion matters more than the table: it is what turns "someone added
a cache field and did not tell the hydrator" from a silent wrong answer into a
load-time failure.

**2. `_keys` cannot be injected, and must be saved.** It is `DataObject`
bookkeeping — `['id', 'destroyed', 'name', 'player', 'tile', …]` for a `City` —
built by `addKey()` calls inside constructors. No `Game` can supply it, it is
per-class rather than per-instance for every class but one, and without it
`toPlainObject()` throws, which means a loaded game sends nothing to the
renderer.

It belongs beside `id` in `SerialisedEntity` rather than inside `state`:

```ts
export type SerialisedEntity = {
  id: string;
  type: string;
  keys: string[];
  state: Record<string, unknown>;
};
```

Putting it in `state` would mean removing `_keys` from `DataObject.transient`,
which moves `stateKeys()` and so moves the conformance checksum — a real cost
for something that is bookkeeping rather than state. `_id` is already handled
this way; `_keys` is the same kind of thing.

**3. Exactly one class builds per-instance structure in its constructor.**
`PlayerTile` is the only class in all 328 packages that calls
`Object.defineProperty(this, …)` or `addKey()` with a non-literal argument — it
installs an accessor per registered `AdditionalData`. Those accessors are
non-enumerable, so `stateKeys()` never sees them and hydration never restores
them, leaving `_keys` naming methods that do not exist.

One class, so one hook rather than a convention: an optional
`onHydrated()` that `inject` calls last. `PlayerTile` re-runs its
additional-data setup; nothing else implements it.

The general shape of the finding is worth more than the three fixes: **the
design assumed every transient field is "a registry the `Game` holds", and the
`transient` declarations disagree.** They also contain caches, bookkeeping and
one class's derived accessors. `transient` means "not saved", which is a wider
category than "supplied by the `Game`".

## Registry membership

Saved as `registryName → [ids]`, filtered to ids present in `save.entities`.

This is what makes the mixed registries from
[`01-constraints.md`](./01-constraints.md) §6 fall out correctly with no
special-casing. `TerrainFeatureRegistry` holds definitions registered at import
*and* runtime state. On load:

1. Plugin imports re-register the definitions. They are fresh instances with
   fresh ids, and they never appeared in `save.entities`.
2. Hydration registers the saved entities on top.
3. `EntityRegistry.register` dedupes by identity, so nothing doubles.

Registries listed in [`01-constraints.md`](./01-constraints.md) §6 as pure
definitions (`RuleRegistry`, `AdditionalDataRegistry`, `StrategyRegistry`,
`CityNameRegistry`, `TraitRegistry`, `CivilizationStartTileRegistry`) are skipped
by an explicit allow-list rather than by inference — inference here would be a
silent-corruption risk and the list is 31 entries long.

`ClientRegistry` is **never** saved. Clients hold a `Transport`, an
`EventEmitter` and pending promises. `save.clients` carries descriptors and the
loader reconstructs them.

### Claimed civilisations

`civ1-player/Rules/World/built.ts` calls
`civilizationRegistry.unregister(civilization.sourceClass())` so no two players
share a civilisation. A fresh boot re-registers all of them.

`reclaimConstructorRegistries` walks the restored players and re-applies those
unregistrations. No extra save data — the players already carry their
civilisations — but omitting it silently allows a duplicate civilisation later.

### A plugin's own state: extensions

`Game`'s slots are a fixed list, and the disposition table is keyed by them, so a
registry a plugin owns (which religion each city follows) can't be a slot. It is
an **extension** instead (core-game 0.1.20, core-save-game 0.1.26; #1818, and
`docs/plugin-design.md` section 5):

```ts
export const cityReligions = defineExtension('religion:city-religions', {
  create: (game) => new CityReligionRegistry(),
  disposition: 'state', // or 'classes'
  collaborator: '_cityReligionRegistry', // optional
});

const registry = game.extension(cityReligions); // this game's own, typed
```

- **Defined once,** as the plugin's module is imported. The name is
  `<owner>:<what>`, the owner being the plugin's own name (an add-on's id, or its
  package name without the scope). The `:` keeps it apart from every slot. It is
  what a save records, so it never changes once a save has it.
- **Per game,** like a slot: a game makes its own the first time it is asked, so
  `new Game()` and `gameForLoad` start with it empty.
- **`state`** is a registry of entities. Saving writes its membership under its
  name in `registries`, when it holds something, and its entities travel in
  `entities` like any other. An extension that holds nothing writes nothing.
  That only keeps the extension's data out: the plugin itself is still recorded
  with the game's plugins, and the file still needs it to load.
- **`classes`** is a registry of constructors, which the plugin fills for a game
  as it sets up. `registerClasses` takes them, and `gameForLoad(game)` carries
  them over. Given slots alone, `gameForLoad` carries none.
- **`collaborator`** is the transient field a loaded entity gets the game's own
  back in, as `Game.inject` gives it the core registries. It is named for what it
  holds (`_cityReligionRegistry`), because every loaded entity declaring that
  field gets it.
- **Saving** writes the extensions in name order, and refuses a `state`
  extension holding anything but entities; `registerClasses` refuses a `classes`
  extension holding anything but classes.
- **Loading** refuses a file naming an extension nothing loaded defines, or one
  defined as `classes`, before changing anything. A file without an extension's entry leaves it empty: a plugin
  creates its state on first use, and can't tell an emptied registry from one
  never made.
- **A plugin's entity classes** are registered with `game.classes` by the plugin
  itself; one it forgets saves fine and then can't be loaded.
- **`onHydrated` and `create`** both run before membership is restored, so
  neither may ask the extension what it holds.

## Pending effects

[`01-constraints.md`](./01-constraints.md) §4 found one unserialisable
continuation: Darwin's Voyage registers a closure-capturing one-shot rule.

```ts
export class PendingEffect extends DataObject {
  static readonly type = 'PendingEffect';

  constructor(
    /** A registered rule identifier — see 02-design-review.md §3. */
    private _handler: string,
    /** Entity ids only. Must be serialisable. */
    private _data: Record<string, string>
  ) { super(); }
}
```

Handlers are registered at import like any other rule and looked up by
identifier, so the closure lives in the plugin rather than in the save. This
depends on rule identity (Stage 6 of the engine plan) and is the one place where
save/load forces a design change rather than merely benefiting from one.

Until Stage 6 lands, `hydrate` should **refuse** a save whose
`pendingEffects` is non-empty rather than dropping them silently.

> **Done differently (Stage 6).** `PendingEffect` lives in
> `core-pending-effect` and takes `(handler, target, data)`: `target` is the
> entity the effect is owed to, saved as a `$ref`. There is no trigger field;
> an ordinary rule decides when to discharge it. Effects are saved as entities,
> so the separate field and the refusal are gone. Delayed unit actions use it
> as well as Darwin's Voyage.

## Compatibility

`save.engine.plugins` records every loaded package and its exact version.

```ts
const assertCompatible = (save: SaveGame, game: Game): void => {
  if (save.format !== 1) throw new SaveError(`Unsupported save format ${save.format}`);

  const missing = Object.keys(save.engine.plugins).filter((p) => !game.plugins.has(p));

  if (missing.length) {
    throw new SaveError(`Save needs plugins not loaded: ${missing.join(', ')}`);
  }

  const changed = Object.entries(save.engine.plugins)
    .filter(([p, v]) => game.plugins.get(p) !== v)
    .map(([p, v]) => `${p} ${v} → ${game.plugins.get(p)}`);

  if (changed.length) {
    game.emit('save:version-drift', changed);   // warn, do not block
  }
};
```

As shipped, the check compares `save.format` with `FORMAT` (2), reads the
loaded plugins from `game.engine.plugins()`, and emits
`save:version-drift` on the engine.

Three tiers, deliberately:

- **Missing plugin — refuse.** The save contains entity types this engine cannot
  construct. Loading would fail mid-hydration with a worse message.
- **Extra plugin — allow.** New rules apply to the restored game. That is how a
  player adds a mod to a running game, and it is a feature.
- **Version drift — warn.** A patch bump is almost always fine. Blocking on it
  would make saves worthless after any dependency update, which given a 325-package
  tree is constantly.

This covers the second of the three requirements raised in conversation: which
registries to include is answered by the allow-list above; which plugins were
loaded is answered here.

Past these, web-renderer refuses a save made by an older version that one of its
repairs (`packages/protocol/lib/saveRepairs.ts`) matches, and offers to fix it,
keeping the fixed copy as a new save. A repair is made without asking (`quiet`)
only if it is minor and heals on the next save, and only until its
`quietUntil`, at most about six weeks after it was added: a suite fails once
that has passed, and the repair is deleted or goes through the dialog.
Everything else goes through the dialog.

## Determinism and ids

`save.rng` carries the seed **and the draw count**, so loading resumes the stream
rather than restarting it. Restarting would make a save/load cycle change the
outcome of the next combat, which is exactly the class of bug that makes replay
testing untrustworthy.

`save.idCounters` restores `DataObject`'s per-class counters
([`01-constraints.md`](./01-constraints.md) §7), so entities created after a load
cannot collide with loaded ones.

### On stable IDs

`web-renderer-rewrite`'s Finding 2 recommends a parallel stable ID (UUID, or a
semantic key) alongside the ephemeral `DataObject#id()`. **This design does not
adopt that**, and the reasoning should be recorded because it reverses a
documented recommendation.

A restored counter plus deterministic entity-creation order already yields ids
that are stable across sessions and identical across peers. Determinism is a
prerequisite for lockstep multiplayer regardless, so the counter rides on a
guarantee that must hold anyway. A dual-ID scheme adds a second identifier to
every entity, every protocol message and every index for a property that is
already implied.

The honest counter-argument is that dual IDs *decouple* id stability from
determinism: if determinism breaks subtly, a counter-based id silently resolves
to the wrong entity, whereas a UUID fails to resolve and the bug surfaces.

That risk is real, and the answer is to catch divergence directly rather than to
encode around it: WP-004's snapshot checksum compares full state between peers
and after a save/load round-trip. Divergence should be detected by a checksum,
not inferred from an id mismatch. If checksums prove impractical, revisit — this
is the decision most worth reversing if evidence appears.

## Size

An 80×50 world is 4,000 `Tile`s, each with roughly six state fields, plus
`PlayerTile`s per player per discovered tile, plus a few hundred units, cities
and components.

Estimate: 5,000–15,000 entities, 2–8 MB of JSON, 200–800 KB gzipped. Fine for
IndexedDB and fine to send over a network for a multiplayer join.

`PlayerTile` is the one to watch: one per discovered tile per player, and its
only real state is `_tile` and `_player`
([`01-constraints.md`](./01-constraints.md) §9 — `_additionalData` is dead and
should be deleted). Four players fully exploring an 80×50 world is 16,000
`PlayerTile`s carrying two refs each. If that dominates, encode `PlayerWorld` as
a tile-id list rather than as individual entities.

### Budget: under 1 MB gzipped (a soft gate)

A 150-turn save should be under 1 MB gzipped. Saves from real games meet it
comfortably, so the Stage 5 criterion is closed (#18). Measured 2026-09-29:

| Save                | Gzipped | JSON    |
| ------------------- | ------: | ------: |
| The American, t169  |  193 KB |  5.9 MB |
| The American, t299  |  260 KB | 10.7 MB |
| The Greek, t208     |  418 KB | 27.7 MB |
| The Indian, t314    |  382 KB | 26.3 MB |
| The Indian, t341    |  417 KB | 29.4 MB |

The largest is about 40% of the budget. Size depends more on the game than on
the turn: the Greek save at turn 208 is as big as the Indian one at turn 341.

It is a soft gate, not a CI failure. `test:save` asserts it, but only at turn
12 on the conformance world, which is an early read and not the real answer.
So check it by hand from time to time: after a change to what gets serialised
(new entity types, new state fields, anything in `PlayerWorld`), and otherwise
every so often.

To check, play (or load) a late game, at turn 150 or later, in a current build,
use Save to download it, and look at the file's size. The download is already
gzipped (`.json.gz`) wherever the browser has `CompressionStream`, so the size
on disk is the number to compare. If a save comes close to 1 MB, open an issue
before it goes over. `PlayerTile` is the likely cause (see above).

## Testing

The save/load contract needs three properties, and each has a cheap test.

**Round-trip identity.** Save, load into a fresh `Game`, save again; the two
saves must be byte-identical after normalising ids. Catches dropped fields
immediately.

```ts
const a = save(game);
const b = save(hydrateInto(new Game(), a));
expect(normalise(b)).toEqual(normalise(a));
```

**Replay equivalence.** Run N turns from a seed. Separately: run N/2 turns, save,
load, run the remaining N/2. Final snapshot checksums must match. This is the
test that catches the RNG-resume bug and any missed state.

**No-op suppression.** Loading must emit no `city:created`, `unit:created` or
similar engine events. Assert on an event spy — a regression here sprays a
half-loaded game at the renderer.

Every one of these needs the deterministic RNG from Stage 2, which is why it
sequences before the save work.

> **Where they live now.** Round-trip identity and no-op suppression:
> `npm run test:save` (`tests/engine/save.ts`). Replay equivalence:
> `npm run test:load`, which saves in one process, loads through the game's own
> load path in a second, and checks the loaded game plays on to the same state
> and next random draw as one that never stopped, on six seeds (#17). It loads
> into `defaultGame` in a fresh process rather than into a new `Game`, because
> plugins still register their rules when imported.
