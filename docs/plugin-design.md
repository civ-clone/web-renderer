# Plugins that add a whole mechanic: design

A design for review, not a description of what exists. It covers the seams #1825 lists (#1817 to #1823, and #166), with
Religion as the first plugin built on them (#1824, then the mechanic itself). Nothing here is built.
[`plugin-and-translation-loading.md`](./plugin-and-translation-loading.md) describes how plugins load today.

Section 13 lists the decisions made.

## 1. What this has to make possible

Someone outside this repository writes a set of packages, installs them into a build of civ.one, and a new game has a
tickbox for them. Ticked, the game has a new mechanic: rules, state, units, advances, a yield, windows, art, Civilopedia
pages, computer players that use it. Unticked, the game plays, saves and looks exactly as it does without the packages
installed. Nothing in web-renderer names the plugin.

Religion is the proof, and a Civ4 or Civ5 rule set must be able to use it as it stands later.

## 2. Principles

1. **Unticked means not in the game.** In the worker, a plugin that isn't in the game is never imported, so nothing of
   it is registered. On the page its code, styles and translations are in the bundle, but it registers nothing until
   a game with it starts, and what it registered is removed when that game is left.
2. **The plugin declares itself.** Everything the host needs to know is in the plugin's own `package.json`, under the
   `civ-clone` key the engine plugins already use. The host's generators read it.
3. **Presence, not names.** What loads and what activates is decided by which packages are in the game, never by a
   plugin's id. That is what lets a Civ4 set that has religion built in use the same packages with no tickbox.
4. **Registries, not lists.** Wherever the renderer has a fixed list (actions, reports, yields, Civilopedia kinds), it
   becomes a registry, and what is built in registers the same way a plugin does. A registry is proved by moving the
   built-in entries onto it, not by a test double alone.
5. **The engine says, the renderer draws (#274).** Where a generic protocol can carry a plugin's feature (a
   notification, a concept page, a pick made in the moment), the plugin needs no renderer code for it. Its UI package is for what deserves a
   window of its own, and it reads what the engine offers, never which rules are in force.
6. **State is lazy.** A plugin's saved state may be absent (a save made before the plugin kept it), so it is created
   on first use, never assumed.
7. **One irreversible step at a time.** A published `core-*` API can't be taken back. Each one here is small, reviewed
   before release, and released with its first real user.

## 3. What a plugin is

A plugin is a set of packages. For Religion:

| Package                                                                                                  | What it holds                                                                                                       | Reused by a Civ4 or Civ5 set                |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `core-religion`                                                                                          | The shared concepts: religions, where they are, who follows them, beliefs; the rule types; the actions. No numbers. | as it is                                    |
| `base-unit-missionary`, `base-unit-action-spread-religion`, `base-city-improvement-…`, `base-religion-…` | One thing each, as the engine has them today.                                                                       | those the game has                          |
| `base-yield-faith` and the faith rules' package                                                          | Faith: the yield, its store, and what it buys. Apart from the rest, so a game without faith leaves them out.        | Civ5 yes, Civ4 no                           |
| `base-strategy-religion`                                                                                 | The computer players' strategies for the core's actions and the Missionary.                                         | as it is                                    |
| `ui-religion`                                                                                            | Everything for the renderer: windows, styles, translations, sprites, models, and the small worker-side part.        | as it is                                    |
| `religion`                                                                                               | The add-on that is ticked: the rules and numbers for a game with no religion of its own. It depends on the others.  | no: such a set brings its own rules package |
| `civ1-religion`                                                                                          | Only if needed: what applies only when Civ1's packages are in the game (a Temple producing faith).                  | no                                          |

So "reused as it stands" means everything but the rules and numbers: the core, the `base-*` packages, the strategies
and the UI. A set with religion built in names those among its own plugins beside a rules package of its own, and has
no tickbox for it. **Presence decides everything**: a game without faith doesn't load the faith packages, so nothing
has to pin or hide a rule-set choice, which `RuleSet` can't do today. The UI needs no knowledge of which game it is in:
it shows a faith total when the player's data carries one, and a belief choice when the engine asks for one.

Each package declares its part:

```json
// @civ-clone/religion/package.json: an add-on, offered as a tickbox
"civ-clone": {
  "addOn": { "id": "religion" }
}

// @civ-clone/ui-religion/package.json: active whenever the core is in the game
"civ-clone": {
  "when": ["@civ-clone/core-religion"],
  "ui": {
    "page": "./page.ts",
    "worker": "./worker.ts",
    "styles": "./styles/_religion.scss",
    "translations": "./translations",
    "art": "./art/art.json"
  }
}

// @civ-clone/civ1-religion/package.json: loaded whenever both are in the game
"civ-clone": {
  "when": ["@civ-clone/religion", "@civ-clone/civ1-city-improvement"]
}

// @civ-clone/three-kingdoms/package.json: a set of its own (#2352), which New Game doesn't list
"civ-clone": {
  "set": {
    "id": "three-kingdoms",
    "extends": "civ1",
    "plugins": ["@civ-clone/three-kingdoms"],
    "offered": false
  }
}
```

- **An add-on's plugins** are the package itself and every installed plugin it depends on that the set doesn't already
  have, found by the walk `tools/lib/pluginSets.js` already does. A package it only imports from, such as an advance
  it names as a prerequisite, goes in `importsOnly`, as today, so it isn't brought into a game that lacks it.
- **`when`** is one rule for glue and for UI: a package with it is part of any game that has every package it names,
  without being asked for. "Has" means among the composition's plugins or reached by its walk, so a library with no
  entry point counts as a plugin does. Glue between two add-ons is the same thing: it names both.
- **A UI package is not an engine plugin.** The `ui-` prefix keeps meaning that: the plugin generator skips it, it is
  in no manifest and no save, and a headless host without it loads the same saves. Only its `civ-clone.ui` is read,
  by the generator of section 9. `tests/ui/packages.ts`, which takes `@civ-clone/ui-` to mean this workspace, learns
  of installed ones.
- **`conflicts`** works as it does now. An add-on isn't offered for a set it conflicts with, nor for a set that already
  has its packages. The host leaves an installed add-on out with `civ-clone.excludes`, as it does a package today.
- **A set a plugin declares** (`civ-clone.set`, #2352) has what an entry of the root's `civ-clone.sets` has
  (`plugins`, `extends`, `rules`, `hidden`, `offered`, `tileset`, `map`, `original`, `addOns`,
  `defaultAddOns`, `fromPlugins`), with its `id` inside. It is for rules that live in a repository of their own and replace a game's
  content rather than add to it, such as a scenario's: its saves name it, and it has its own art and add-ons. The
  generator takes it after the root's sets, and it is a set like any other: it may extend one of theirs, or another
  plugin's. The package that declares it must be one of its plugins, named there or depended on, so the host leaves
  the set out by leaving that package out (`civ-clone.excludes`), with the set's other packages. One id declared twice,
  by two plugins or by a plugin and the root, stops the build, as does a declaration in a package that can't be a
  plugin: a library with no entry point, or a UI package. A set's id, here or in the root, is lower-case letters,
  digits and hyphens, starting with a letter.
- **`offered: false`** on a set, the root's or a plugin's, means New Game never lists it: it is started from
  somewhere else, by its id (a scenario, from the Scenarios menu of #2353). That isn't `hidden`, which is "not offered
  yet, unless its art is imported". It is the set's own setting, as `hidden` is, so a set built on one is offered
  unless it says otherwise. Neither `defaultSet` nor `setForSavesWithoutOne` may be one, nor the `original` of a set
  New Game offers, though it may name a game New Game offers as its own `original`. A set can't be both `hidden` and
  `offered: false`: a hidden set is offered once its art is imported.
- **`listed: false`** in a set's `scenario` leaves it out of the Scenarios menu, for one that is only a campaign's
  chapter. It is still a scenario, told to the page and started as any other.
- **A campaign** is scenarios played one after another. Each chapter is a new game: nothing is carried over but that it
  was won. Any package installed may declare one, a set's plugin, a library or a UI package:

  ```json
  "civ-clone": {
    "campaign": {
      "id": "the-long-war",
      "chapters": [
        { "id": "landing", "set": "long-war-landing", "seat": "Greek" },
        { "id": "siege", "set": "long-war-siege", "seat": "Greek" }
      ]
    }
  }
  ```

  A chapter's `set` is an installed set that is a scenario, and its `seat` the civilization it's played as, a seat of
  that scenario's a person may play (`choosable`). Chapters may share a set. Ids are written as a set's are, a
  chapter's unique in its campaign. Anything else stops the build, saying why (`tools/lib/campaigns.js`). A package
  declares one set, so a campaign of several needs a package for each, one of them declaring the campaign.

  - **Not offered yet:** a page has campaigns only under `?campaigns=1`. Without it there is no menu item, nothing is
    kept, and a chapter's game that is loaded ends as any scenario does.
  - **Its words** are translations: `Campaign.<id>.name`, `.description` (a line for the list) and `.introduction`
    (optional: the description stands in for it), and for each chapter `Campaign.<id>.chapters.<chapter>.title`,
    `.when` (optional), `.briefing`, `.won` and `.lost`. A blank line starts a paragraph. The page needs them before
    any game, so they go in the UI package's `translations` part.
  - **Its look** is the UI package's `campaigns` part (`civ-clone.ui.campaigns`), loaded with the menu: a module whose
    default export is a `StoryStyle`, or a list of them, as `storyStyles` takes. Its topics are `campaign/<id>`,
    `campaign/<id>/<chapter>/briefing`, `/won` and `/lost`, and a picture is used for those under it too, so one for
    `campaign/<id>/<chapter>` does for all three.
  - **Which chapter a game is** is said as it starts (the `campaign` option), and kept in its saves and its ending as
    `campaign: { id, chapter }`, so a save loaded later still counts. Which are won is the browser's (`civ.campaigns`).
  - **How a chapter's game differs,** where the page has campaigns and it's played as its own `seat`: its briefing stands in for the welcome window, each turn waits for the player to
    end it, whatever they have chosen in Options, and it ends on the chapter's `won` or `lost` words, with no score and
    no entry in the Hall of Fame. Where people are away from the game, who are sent its ending from the window every game
    has, it ends as any game does, though a chapter won is kept.

- **Class names are unique.** What reaches the page as an object's type is its class's name
  (`core-data-object/DataObject.ts`), and the worker and the page match actions, sprites and translations on it. A
  class's `static type`, which `MonarchyAdvance` uses to keep saves apart, doesn't travel. So a plugin's classes must
  have names nothing else in its composition has, and a test that loads each composition checks it, since only
  loading sees the classes.
- **The engine's own names are put right first.** `base-science-advance-religion`'s class is `Religion`, which is of
  more use as the core's concept, so the advance becomes `ReligionAdvance`. The engine has some twenty more shared
  names (`University`, `Communism`, `Fortified`), told apart in saves by a `static type` only. Each is renamed so
  its class name is its type name, and the rule then holds for everything, not only for plugins. A save names
  classes by type, so the classes that already have a `static type` keep loading; `Religion` has none, so old saves
  need its old name kept as an alias. Translations, sprites and the Civilopedia follow the class name and move with
  it.
- **Built (#1873):** `core-data-object` 0.1.20 gives `ClassRegistry` aliases (`static aliases`, `alias()`), and
  `base-science-advance-religion` 0.1.1 makes the advance `ReligionAdvance`, with `aliases = ['Religion']`. Its old
  `./Religion` export is the same class, so no rules package changed. The load suite loads a save naming `Religion`.
- **So `Religion` stays taken in a save** wherever the advance is in the game: the alias means a save's `Religion` is
  the advance, and `ClassRegistry` refuses a class of that name beside it. The plugin's core may still call its
  concept `Religion` in code, but nothing a save names may be called that: a base class saves never name isn't
  registered, and anything that is gets a name of its own (`Buddhism`, `ReligionState`). The composition test above
  catches a mistake, as registering it would throw.

## 4. Add-ons (#1817)

### A composition

A game is played with a **composition**: a set, the add-ons ticked, and the `when` packages those bring in. It replaces
the bare set id everywhere one travels today:

- `#choose` in the worker, which compares set objects;
- `playGame` in `packages/menus/lib/pluginSets.ts`, which returns early when the set is the one already chosen, and
  sends nothing for the default set: ticking an add-on on the default set must not fall into either;
- the setup's data (`client/lib/gameSetup.ts`), New Game's remembered choices, the `pluginSets` and
  `choosePluginSet` requests, and the handover of a saved game to a new page;
- quick start and Earth, which play the default set with the add-ons the last game had, as they keep its other
  enhanced options;
- `mayOfferOtherGames()`, which keeps a page with only the interface's art from asking the worker which games there
  are: the page asks whenever an add-on is installed too, or its tickbox would never be offered.

Two compositions are the same when their set, their sorted add-on ids and the `when` packages loaded are: a save
records all three, and a worker that has one loaded plays no other.

### Building

`buildPluginList.js` gains add-ons beside sets:

- A package with `civ-clone.addOn` or `when`, and every plugin only an add-on's walk reaches (`core-religion`, the
  `base-*` packages), counts as loaded: none trips "installed, but no set loads it".
- For each set and add-on it works out the add-on's plugins (its closure, less the set's), and whether it is offered
  there. For each `when` package it records what it waits for.
- A `when` package brings only itself: every plugin it depends on must be one it waits for, or a game of other
  rules would be given that plugin with it.
- It stops, saying why, for: two add-ons with one id; a `when` naming a package that isn't installed; an add-on that
  no set can take.
- `src/js/pluginSets.ts` gains the add-ons (id, plugins and manifest by set, which they conflict with) and the `when`
  packages. `src/js/plugins.ts` (the default set, which the engine suites and the arena import) gains
  only the `when` packages the default set gets on its own, so those suites play the game civ.one plays.

### Load order

Rules at the same priority run in the order they were registered, so order is part of how a game plays:

1. the set's plugins, in package-name order, exactly as without the add-on;
2. each add-on's plugins, add-ons in id order, each in package-name order;
3. the `when` packages, in package-name order;
4. the set's worker rules, then each UI package's worker part.

So ticking an add-on never reorders the set's own rules, glue always finds what it amends already registered, and
renaming an add-on's package doesn't change how the set's rules fall.

### The worker

- `Game.#choose` fixes the composition. Asking for another once one is fixed is refused, as another set is today.
- `pluginSets` answers with the add-ons each set offers and the composition fixed, if any. It still loads nothing.
- A save records `addOns: ['religion']` and `also: ['@civ-clone/civ1-religion']` (the `when` packages loaded) beside
  `pluginSet`. A load loads **exactly** those, whatever their `when` says now: a glue package installed since
  doesn't join an old game, and one whose `when` has changed and would no longer fire is still loaded for a game
  that was played with it. A save naming something this build lacks is refused, saying what. `core-save-game`'s manifest check stays as the backstop.
- The page is told, with the game's first data, the composition it is played with and which UI packages that makes
  active: a set with a mechanic built in has no add-on to go by.

### The setup

- The Rules section lists each add-on the game offers as a tickbox, above the rule sets, with a name and description
  from translations (`addon` namespace), which the UI package brings and which are loaded with the page.
- Ticking one is a change of game as the worker sees it: the page replaces the worker (`ReplaceableTransport`), chooses
  the composition, and asks for the setup data again, as `switchSetupGame` does when the game changes. The player's
  other choices are kept where they still exist.
- Once ticked, the add-on's own rule sets appear beneath its row, as any set's do.

### Core add-ons

A set can name add-ons its rules are played with (`civ-clone.sets.<id>.addOns`, with those of the set it extends):
Civ4's or Civ5's paid unit upgrades, say, where Civ1's and Civ2's leave them to the player. Each stays an add-on rather
than one of the set's plugins, so one package serves every set, and a game records it as it records any add-on:

- the generator checks that each is an add-on offered for the set and that none conflicts with another, and records
  them with the set (`coreAddOns`);
- a new game of the set has them, whatever else is ticked. A save has exactly what it records, so a save made before a
  set gained a core add-on still loads without it;
- the setup shows each ticked and disabled, saying it's part of these rules.

### Extending another add-on

An add-on can add to another without either needing the other: a Culture type of city state where both City states and
Culture are ticked, and nothing where only one is. It takes no more than what's above, in three parts:

1. **The one extended keeps an open list** (`defineExtension`, #1818) in a package of its own that has no rule set or
   add-on beneath it, and does all it does by reading that list. `base-city-state-influence` keeps the types of city
   state in `cityStateTypes`; its rules, the computer players, the report and Game setup go by what's in it, and name
   no type themselves. The add-on registers its own the same way anyone else's are.
2. **A glue package adds to it.** Its `civ-clone.when` names both add-ons, so it's part of any game that has the two, is
   loaded after them, and is recorded in the save. It registers its class with the game's `classes`, for saves, and with
   the list, then whatever rules make it do something.
3. **Each side's words and pictures go with it:** the glue's `ui` package brings the type's name, by the key the
   extended add-on's page looks for, `CityStateType.<class>.name`.

What to keep in mind:

- **Whose repository:** the glue goes with the add-on that gains by it, the one that knows both. Here that's City states,
  which has to know what a friend is given.
- **An open list is read late:** as the game starts, or by a rule as it's asked, never as a package loads. What a glue
  package adds isn't there until every add-on has loaded.
- **The list says nothing of who added to it.** Code that asks "is Culture here?" belongs in the glue.
- **A save made before the glue was installed** loads without it, and what it has already dealt stays as it is.

### A set's own packages from a plugin's repository

A package installed from a plugin's own repository reaches a game through an add-on's tick, so that an unticked plugin
registers nothing (#1825). A set may still load one as part of its rules where the plugin is where that rule now lives:
Civ2's Leonardo's Workshop is the Upgrades plugin's `@civ-clone/leonardos-workshop`. The set names each such package in
`civ-clone.sets.<id>.fromPlugins` (with those of the set it extends), as well as in its `plugins`, and the `pluginSets`
suite checks the list. Any other package from a plugin's repository in a set, and an add-on's own package, glue or UI
worker in any set, still fails it.

A set a plugin declares (#2352) is made of its own repository's packages, so it loads those without naming them
twice: any package installed from the repository its declaring package is installed from. A package from another
plugin's repository is taken as the root's sets take one, by name in the declaration's `fromPlugins`. A set built on a
plugin's set has the same right to that plugin's packages. An add-on's own package, glue or UI worker stays out of
every set, a plugin's included.

### Sets New Game doesn't offer

A set with `offered: false` (#2352, section 3) is a set like any other to the generator and the worker:

- `src/js/pluginSets.ts` records it with `offered: false`, and `src/js/addOns.ts` lists it (`unofferedSets`), so the
  page asks the worker which game it has whenever one is installed (`mayOfferOtherGames()`), as it does for an add-on;
- the worker's `pluginSets` answer has it among the sets, saying `offered: false`, by the rule every set goes by
  (`isOffered`): one with no `tileset` always, as it can't be hidden; one with a `tileset` only when the page says it
  has one of those art packs. So one whose art isn't imported isn't in the answer to a page asking with the art it
  has. Whatever lists these sets (the Scenarios menu of #2353) asks again with every art pack that can be imported
  (`importableTilesets`), as a save's load does, to learn of those and of the art each needs. `choosePluginSet` with
  its id loads it whatever art the page has, a save records it as `pluginSet`, and a load needs it. Add-ons are
  offered for it by the usual rules, and its own core and default add-ons are those of any set. A refusal that names
  "the rules here" names those New Game offers;
- the page leaves it out of everything New Game makes its lists from (`gameChoices` in
  `packages/menus/lib/pluginSets.ts`): the games, the setup's sets in both interfaces, and the game preselected. So a
  worker that has played one, or loaded a save of one, is replaced for quick start, Earth and the setup, which play
  the default unless another game is picked. What it was last started with is kept under its own id, which nothing
  of New Game reads;
- a save of it loads as any save does: the page follows its art from the worker's answer, where it still is
  (`followSavedRuleSet`), and one whose art isn't imported is refused, saying which to import, as Civ2's is.

### Tests and tools

- A test-only add-on with its own tiny engine plugin lives under `tests/`. The generator takes extra package paths
  for a test run only, so it is never in civ.one's build.
- `tests/engine/lib/plugins.ts`, the soak and the arena take a composition, so add-on games are played headlessly.
- A suite loads every composition the build can make and fails when a class an add-on or `when` package brings
  shares its name with another in the composition (section 3).
- The checks: unticked, none of its registrations exist and the conformance baseline is untouched; ticked, they do;
  a save made with it loads with it and is refused without it.

## 5. A plugin's saved state (#1818)

`Game`'s slots are a closed type and `core-save-game`'s `DISPOSITIONS` is keyed by them, so a plugin's registry is
neither saved nor restored, and a loaded entity whose transient field names the plugin's registry fails
`assertInjected`. `gameForLoad` and `new Game()` build a game from the slots alone, so anything bolted onto one game
object would be missing from the next.

### Proposed API (`core-game`, `core-save-game`)

An extension is **defined once**, and the definition is a typed handle:

```ts
// core-religion, as it is imported
export const cityReligions = defineExtension('religion:city-religions', {
  create: () => new CityReligionRegistry(), // a registry of DataObjects
  disposition: 'state', // or 'classes'
  collaborator: '_cityReligionRegistry', // optional: the transient field a loaded entity gets it back in
});

// in the plugin's register(game), and anywhere it needs the registry
const registry = game.extension(cityReligions); // a CityReligionRegistry, with no cast
```

- **`state` extensions are per game.** A `Game` makes its own the first time it is asked, so `new Game()` and
  `gameForLoad` start with them empty, as they do the state slots.
- **`classes` extensions are per game too,** and carried over like the class slots: `new Game()` makes fresh ones,
  and `gameForLoad` takes the ones to carry from a game it is given, which is a small change to its signature
  (today it takes slots). They hold constructors (the religions that exist), never instances: an instance held as a
  definition and referenced from state would be saved as an entity and come back as a copy. `registerClasses` harvests
  them as it does the class slots.
- **Names** carry a `:` (`<package>:<what>`), which no slot name has. A second definition of a name, or of a
  collaborator field already taken by the game or another extension, is refused.
- **Saving:** `save` writes the membership of each `state` extension this game has made and that holds something
  into `registries` under its name, and its entities travel in `entities` like any other. An extension only defined,
  because some module was imported, writes nothing, so a build without the plugin still loads the save. No new
  top-level field and no format bump.
- **Loading:** pass 4 of `hydrate` puts membership back into the extension's registry. A name with no definition is
  refused, naming it, though the manifest check will normally have refused the file first. `Game.fill` gives a loaded
  entity the collaborators its extensions declare.
- **Other transient fields** (caches, derived values) are the entity's own to put back in `onHydrated`. That hook runs
  before registry membership is restored, so it may read the entity's own fields and other entities, but not ask a
  registry what it holds: anything that needs the registries waits for `save:loaded`. The game's fixed tables of
  caches stay as they are.
- **Classes:** the plugin registers its own entity classes with `game.classes`, with unique names (section 3).
- **Absent state:** a save without an extension's entry leaves its registry empty. The plugin creates state on first
  use (principle 6).
- An older engine given a save with an extension's membership refuses it, which is right.

### Alternatives I'd not take

- **One generic `pluginState` slot** holding every plugin's objects. Smaller, but each plugin's registry becomes a view
  rebuilt after a load, and collaborators still need an answer.
- **Fields on existing entities** (`city._religion`). Saved for free today, but it means a plugin patching core
  classes.

This is the irreversible step. I'd write it against the skeleton's needs, have it design-reviewed, and publish it only
when the skeleton round-trips a save with it, through `gameForLoad` as well as the default game.

## 6. The worker side (#1819)

The aim is that a plugin ships as little worker code as possible, and that no new engine API is made for it.

- **A decision the game waits on** (which religion to found, which belief to take) is a mandatory player action of
  the plugin's own, offered by a rule for as long as the plugin's saved state says the choice is owed. So it survives
  a save, which an open prompt doesn't. The plugin contributes its handler and registers its window, for which
  `component-choice-window` has the general choice window. `base-strategy-religion` ships a strategy for every such action,
  because a computer player's turn ends early on a mandatory action nothing handles; the host check plays whole
  computer games to catch one that is missed.
- **A pick made in the moment,** inside an action the player is already taking, can use `chooseFromList`, which
  exists: it is a promise an effect awaits, it reaches the page generically (`ChoicePrompt`), and a computer player
  offers it to its strategies as a `ChooseFromList` action, so `base-strategy-religion` can answer it, and picks at
  random if none does. It is not saved, so nothing that must outlast the moment uses it.
- **A standing decision** (adopting or changing a religion, at any time) is a player action too, but not mandatory,
  so it never holds up a computer player. Computer players are only ever offered mandatory actions, so their strategy
  doesn't wait to be offered this one: `base-strategy-religion` decides before or after the turn and calls the core
  directly.
- **A general "plain choice" action,** an interface the worker and page could handle with no plugin code at all, is
  left out until a second plugin shows the need: it would be a published engine API, and a plugin's own actions
  cover what Religion needs.
- **Strategies.** Ties between strategies go to registration order, and an add-on loads after its set, so a plugin's
  strategy states its priority by rule rather than relying on where it loads.
- **Unit actions** already travel generically in the worker. Their key, icon and label come from the page's registry
  (section 7).
- **Contributions** (built in #1819). A UI package's `worker` entry calls, as it is imported:

  ```ts
  contribute('@civ-clone/ui-religion', {
    actionHandlers: [[AdoptReligion, adopt], [ChooseBelief, choose]],
    notifications: [['religion:founded', (ctx, religion) => …]], // as the set's worker rules give theirs
    // the notices a scenario's game does without, as ui-norman-conquest has a battle's: `untold: ['Unit.defeated']`,
    //  or a function that says of each notice whether it is one, where only some with its key are
    foreign: { City: { religion: (city) => … } }, // what another player's city shows, by key
    // a unit's order for its own tile, given whether or not the unit is active or has moves left, while the player is
    //  offered the action for it: `unitOrders: [[PromotionAvailable, PromoteUnit]]`, as ui-promotions does
    ownerOnly: { City: ['faithPurchase'] }, // the city's own data only its own player is sent
    // and a unit's: `ownerOnly: { Unit: ['experience'] }`, as ui-promotions does
    // which of a unit's improvements everyone who sees it is sent, and what changes them where it stands:
    //  `foreign: { Unit: { improvements: (i) => i instanceof Promotion, changedBy: ['promotions:promotion-taken'] } }`
    // the player's own data, sent again whenever it changes, and the tiles an event changes for a player, as
    //  ui-strategic-resources does: `playerKeys: ['resources'], tilesChangedBy: [['player:research-complete', shown]]`
    // what its page part can ask it, as ui-deals does: `requests: { 'deals:put': (deal, { player, asking }) => … }`
  });
  ```

  A package brings everything in one call: a second under the same name is refused, whichever package makes it.
  A handler resolves with whether the player's turn is over, almost always `false`.
  `handleAction.ts`, `registerNotifications.ts` and `UnknownObjects/City.ts` read the contributions after what they
  have: the shared handlers, then the set's, then the plugins'. `contribute` refuses, changing nothing, an action
  something already acts on, or a subclass or namesake of one, as the first handler an action is an instance of wins
  and the page names an action by its class's name; a foreign field the city already has or another plugin
  shows, or that isn't a plain name; and an owner-only key that every city has already. An owner-only key is one of
  the city's own data (an `AdditionalData`), never read for a city sent in full to another player, as a Diplomat's
  investigation or a watcher opens it (#166). Owner-only keys are shared by name: one hides any plugin's city data
  of that name. A unit's owner-only keys (`ownerOnly.Unit`, base-unit-experience's `experience`) go only where the
  unit goes in full: to its own player, and to a watcher of its civilization, who sees it as its player does (#613).
  Anyone else is sent the unit's stand-in (`UnknownUnit`: what it is, where, whose, whether it's aboard, its hit
  points), which never reads a plugin's data, but for the improvements and values a plugin shows (below). `contribute` refuses a key that stand-in sends on purpose or core-unit's
  `Unit` has (`hitPoints`, `moves`, `improvements`). A plugin can show others some of a unit's improvements
  (`foreign.Unit.improvements`, a function of each, #2060): the stand-in then asks it of each, and sends those it
  shows as a unit's own player is sent them, with their ids and class names (`_`, `__`), and whatever keys the
  improvement's class adds (a promotion adds none); with no plugin showing any, it has no `improvements` at all. It can show
  values of its own too (`foreign.Unit.data`, by key, #2383): `data: { religion: (unit) => … }`, plain data read and
  copied each time the stand-in is sent, the same for everyone who sees the unit. Give the unit's own data
  (an `AdditionalData`) the same key, so the page reads either alike: a unit mark that names it in `reads`, say.
  One that throws or isn't plain data is null, and logged once.
  `contribute` refuses a key every unit has, and one another plugin shows or keeps to its own player. Its
  `foreign.Unit.changedBy` names engine events, each raised with a unit, after which the unit's tile goes again to
  every other player who knows it: what another player sees of the unit can change where it stands. It keeps a
  checked copy of what it is given. A city's foreign field is plain data
  (text, finite numbers, booleans, null, and lists and plain objects of them), read when the city's size is (when it's seen, and
  when rules that draw style or walls redraw a rival's city) and copied, never as it is sent. Where something else changes it, give the field as `{ read, changedBy: [[event, (...args) => cities]] }`:
  after the event it is read again of those cities, and they go to every other player who knows them. A plugin's field that throws or isn't plain data, or notice handler that throws or hands back
  no notice, fails alone: the field shows what it last did, the notice isn't told, and the error is logged.
  `playerKeys` (#2112) names keys of the player's own data (an `AdditionalData` on `Player`): each is worked out as a
  patch goes to them and sent with it if it isn't as it was last sent, as what changes it can be anything, done by
  anyone (a city taken with the deposit it held). What each of the player's cities is building goes with one that
  changed, as whether it's held back may turn on it. So keep each small and quick. Another player's stand-in has none of
  it. `tilesChangedBy` (#2112) is `[event, tiles]` pairs: after the event, `tiles(viewer, ...args)` says which tiles a
  player is now told something else of, and each they know goes to them again. `viewer.knowsAs(player)` is whether the
  tiles they're sent say what `player` knows: theirs, or the player's a watcher watches through, who may own nobody;
  watching several, the first's alone, as with `playerKeys`. What differs from player to player goes in an
  `AdditionalData` on `PlayerTile`, given that player's own copy of the tile, never one on `Tile`, which would tell
  everyone the same: a deposit of something they haven't the advance to see isn't sent to them at all. A tile only names
  what stands on it, so where the event wears down units or a city, a third part, `{ ours: true }`, sends the player's
  own there again in full. One that fails
  is logged, and the rest goes on.
  A unit's order is otherwise given only under `ActiveUnit`, so only to an active unit with moves left. `unitOrders`
  (#2088) names a player action about a unit and the order it carries: while the engine offers the player the one for a
  unit of theirs, and that unit the other on its own tile, the page can give it with a choice that's on offer, and the
  unit, asleep, fortified or out of moves, is left as it was. Nothing else is taken (`carriedOrder.ts`).
  `requests` (#2133) answers what the plugin's page part asks with
  `transport.request(new PluginRequest(name, data))` (`@civ-clone/ui-protocol/Requests/PluginRequest`), by a name of
  the plugin's own (`deals:put`); one another plugin answers is refused. The handler is given the data and
  `{ player, asking, isOnTurn }`, and gives back plain data, now or as a promise, which goes to that player's page alone:
  so leave out of it what they may not know. `isOnTurn()` is whether it's their turn, the only time an order from their
  page is heard. `asking(choiceId)` is the `ChoiceMeta` still open on their page that offers that
  choice, whose choices are the very objects the answer is taken from, so a window can fill one in before the page
  answers with it. The data comes from the page, so check it: take things of the game's by id from what's on offer,
  never as they're described. One that throws, or whose answer isn't plain data, is a failed request. A watcher's page is
  never answered.
  `offers` (#2133) has people offer each other whole deals ([network-play.md](network-play.md)), and is one plugin's
  alone. `deal(put, player, other)` makes a `Deal` of what the page sent, or null; as with a request, take things of
  the game's by id and never as they're described. `told(offer, player)` says what is on an offer as that player has it,
  or null for a treaty alone, which the page words itself. What may be on one is for `base-diplomacy`'s `TermOffered`
  rules. On the page, `registerOfferDeals` (`@civ-clone/ui-client/lib/offerDeals`) gives the window that puts a deal
  together or answers one, and the words for one in a sentence; the page has the rest (the Intelligence Report, the
  offer among the player's actions, and the notices).
  These guard against a plugin's mistakes, not against a plugin meant to do harm: a UI package's worker part runs in
  the worker with all the access the worker has, so installing one is trusting it.
  `ui-worker-client` is a peer dependency of a UI package, never its own copy: the contributions live in its module. The handler still finds the action in `player.actions()` first. An action's id is new each time the actions
  are sent, so a handler finds its action by class and by its value's id, as today: the value must be a saved
  entity.

- **Found and loaded.** `buildPluginList.js` reads `civ-clone.ui.worker` and `civ-clone.when` from every installed
  package (`tools/lib/uiPackages.js`), and writes the part's loader and what it waits for into `pluginSets.ts`. The
  worker loads it after the set's worker rules, into any game whose plugins, add-ons and libraries include everything
  it waits for. `src/js/plugins.ts` imports those the default set's games have. A UI package's worker part names no
  classes for a save: a plugin's engine package registers its own with `game.classes` (#1818).

- **`setWorkerRules` stays single.** Its single-answer questions (civil disorder, citizens' moods, the rating) belong
  to the game. An add-on changes them only through engine rules those answers already read.
- **Additional data** needs nothing: the engine's registry is open, and the plugin's engine packages register their
  own.
- **What a tile yields its city** needs nothing either. A plugin's `CityTileYield` rule (a golden age's, a belief's)
  changes it in any rule set, and from when a game first has one, even mid-game, each of the player's cities sends
  `squareYields` (`shareTileYields` in `@civ-clone/ui-worker-client/AdditionalData/cityTileYields`), as Civ2's always
  do, so the city screen and the map show each tile's yields as the city gets them. A plugin that registers one as
  its game starts (Great people's golden age does, as it's loaded) has a Civ1 game send them from the first turn,
  whether or not the rule changes anything yet; one registered later (Religion's, once a tile belief is held) from
  then on. A Civ1 game without one sends its cities as it always has.

## 7. The page's registries (#166)

One small module per registry in the package that owns the list today, each with a test, and the built-in entries
moved onto it:

| Registry             | Replaces                                                                                           | An entry                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Player actions       | `createAction`'s switch (`hud/components/Actions.ts`), `playerActionPanels.ts`, `nextTurnQueue.ts` | action's class name, component, whether it is primary, its place in the queue  |
| Unit actions         | `unitActionKeys.ts`, `unitActionIcon.ts`'s switch, `unitActionPrompts.ts`'s bribe window           | action's class name, key; its picture; label; group; the window it opens first |
| Reports              | `reports.ts`, the menu's literal items, `gameKeys.ts`                                              | id, title key, how to open it, menu group, key                                 |
| City screen sections | none today                                                                                         | id, column, order, title, its lines, or what it draws                          |
| HUD player stats     | the order of the stats in `PlayerDetails.ts`                                                       | id, order, its figure from the player, or the pill it draws                    |
| Map layers           | `MapView2D`'s fixed list                                                                           | layer, the map's own layer it goes above, order                                |

- **Two lifetimes.** What is built in registers when the page loads and stays. What a plugin registers belongs to the
  game: leaving a game replaces only the worker, not the page, so each registry drops its game-scoped entries when the
  page leaves the game, by any route: back to the menu, or straight into a saved game on the same page. Plugins
  can only register through the game scope they are handed (section 9).
- Interfaces keep their slots for choosing **which implementation** of a part they use. Registries are for **adding**
  to a part, and both interfaces' implementations read the same registry, so a plugin never edits an interface.

This is the largest piece and the most mechanical: one registry per pull request, each moving its built-in entries.

Built so far:

- **The registry and a game's scope** (`@civ-clone/ui-platform/lib/registry`). A name a registry has already is refused,
  built in or not, and so is an entry the registry's own check refuses, adding nothing. In `platform`, so every page
  package can keep one. A game's scope (`GameSession#scope`) takes out all it added when the game is left, by `dispose`,
  which every route out of a game reaches, and refuses more after.
- **What a plugin shows, as data (#2184).** A player's action, a stat, a city section and a report can each be given as
  data, from `@civ-clone/ui-client` alone, importing nothing that draws: each interface draws them, so a new one needs
  no change to the plugin. Prefer this form; those that draw are kept for what it can't say. `ShownLine`, in
  `lib/shownLines`, is what a section and a report are made of: a `heading`, a `text`, a `fact` (a label and a value,
  which may have a Civilopedia `entry`), a `meter` (a label and an amount, as a bar out of `most`, with `marks` along it),
  a `list`, a `table` (its columns, and rows of words, amounts or things with a picture or an entry; a row with an `open`
  opens something when it's chosen; a sort the player chooses isn't kept as a city section is drawn again), or a
  `command` (a label and what it does, with `confirm` to ask first). A fact, a meter and a thing in a table can have a
  `tone`: good news or bad. A `Picture` is a yield's, or an interface sprite's by name
  (`pluginArt` brings a plugin's own). All are text, never markup, already translated. What else a plugin registers
  that's data is in `ui-client` too (#2238); the addresses it was at before still work, for the plugins that use them.
  What names art or a model's looks (`pluginArt`, the order icons, the yields, and the 3D map's looks) stays with what
  draws it: a page without those has no use for it, and one with art of its own has its own.
- **How we stand with someone.** `relationStatuses`, in `@civ-clone/ui-client/lib/relationStatuses`: what a plugin has to
  say of a civilization in place of its treaty, for both Intelligence reports, with a `rank` to sort it by and a `window`
  of its own to open. The City states add-on says who are friends and allies.
- **Where a notice leads.** `noticeLinks`, in `@civ-clone/ui-client/lib/noticeLinks`: a button beside a held notice's OK,
  given the notice (its `key` and `data`) and the player. A notice shown at once, rather than held for the player to
  open (`bubble`), has none. The City states add-on's opens the city state's window.
- **A story (#2475).** Any notice can be told as a story: a window with a picture across the top, a heading with a seal,
  the paragraphs, and facts under a rule. `tell({ title, text, story })` tells one (its
  `kicker`, "New objective", is the window's title, and its `heading`, or else the notice's title, stands over the text), and `noticeStories`, in
  `@civ-clone/ui-client/lib/noticeStories`, says which held notices are stories, worked out on the page as each is
  opened. A story has a `topic`, a path that says what it's about (an objective's are `objective/<id>/story`,
  `/completed` and `/failed`). A plugin dresses topics with `storyStyles`, in `@civ-clone/ui-client/lib/stories`: the
  start of the topics it's for, and any of: its `colours`, a light paper, and an ink and an accent dark on it (the window's buttons and title
  bar follow), a `seal` of a
  character or two, and `pictures` by topic, each used for the topics under it too. Without a style a story is in the
  interface's own colours. A picture is 5 by 2 (1280 by 512 is plenty) and a `.jpg`, which the build writes as a file
  of its own, fetched ahead of the story where the page knows it's coming (`fetchStoryPictures`, in
  `@civ-clone/ui-client/lib/storyPictures`: an objective's as the game starts, a chapter's from the campaign's menu); a `.png` would be put in the game's script for everyone. A story's
  `choices` are what it leads to, each a button that closes it, ticked where it's done and dead where it's locked. A
  report tells one with a line of `kind: 'story'`, and is then set in its colours, as the Objectives report is. The panel
  itself is `storyPanel` in `@civ-clone/ui-component-story`, which knows nothing of the game or of windows, for
  anything else with a story to tell.
- **What another's city opens.** `cityWindows`, in `@civ-clone/ui-client/lib/cityWindows`: what choosing a city that isn't
  the player's opens, on either map or from its banner. With none, the map centres on it. A watcher opens any city they
  watch, as before. The City states add-on's opens the city state's window.
- **Where a report's subject is.** A `ShownReport` may have a `place`, a tile the player knows: its window then has a
  button beside Close that shows it on the map (`@civ-clone/ui-client/lib/mapPlaces`). The plugin's worker part must send
  only what the player knows.
- **Player actions.** Where each goes and what it's called is `@civ-clone/ui-client/lib/playerActions`, so the panels
  and the Next Turn queue read it without loading what draws it. What each does is `playerActionBehaviours` in
  `@civ-clone/ui-client/lib/playerActionBehaviours` (#2180), and what draws its orb is `playerActionComponents` in
  `@civ-clone/ui-hud/components/Actions`. As data, `registerPlayerAction` beside the behaviours takes the placement, a
  `title`, a `picture` and `activate`, and its orb is drawn from those. The one in `Actions`,
  `registerPlayerAction(scope, name, {panel, priority, queue, title, activate, component})` adds them all in one call.
  `activate(action, context)` is what pressing it does, whatever was pressed (an orb, the Next Turn button, a
  notification row), and calls `context.complete()` once the player has answered; the component only draws the orb.
  `activatePlayerAction` runs it, and `actionTitle` gives its name: `title(action)`, as text, or else its translation
  `Actions.<name>.title`. An action registered with no `activate` has its component made and its `activate()` called,
  as before #2180, but afresh for each press of the Next Turn button, so anything it must remember from one press to
  the next (that its window is opening, say) is kept outside it. A component that throws, or makes no `Action`, is
  logged and left out, and the rest of the panel is drawn. The Next Turn button queues only what does something, and
  drops one that can't be activated as it's pressed. With `holdsAutoEndTurn`, the turn doesn't end by itself while one
  raised since the player last ended a turn is still offered (#2088), as their last order, or a rival's turn, may have
  brought it up. It can be a function of the action, giving how many it stands for (the levels a unit is owed): it's
  raised again when there are more. `'offered'` is for an action that never outlasts the turn, such as another person's
  offer: it holds however it came, in a loaded game too.
- **Unit actions.** Each order's key is `unitActionKeys` in `@civ-clone/ui-client/lib/unitActionKeys`, read through
  `keyToActions()` and `keyForAction`; a plugin's order under a key the built-in ones use is tried after them. A key that
  is the game's own (`gameKeys`) or moves a unit is refused. Each order's picture is `unitActionIcons` in
  `@civ-clone/ui-assets/lib/unitActionIcon`, which the order icons drawn from the game's art read; one that throws, or
  gives no list of layers, is drawn as the unit and logged. The two are separate, as some orders have a picture and no
  key (Road to, Establish trade route). Where an order is listed on the unit card (`orders`, `terrain` or `special`)
  is `unitActionGroups` in `@civ-clone/ui-client/lib/unitCard`; one with nothing registered is listed under `special`.
  An order's label, on its button, in its tooltip, in the long press menu and in the windows of an order for a tile
  beside the unit (below), is
  `actionLabel` in `@civ-clone/ui-client/lib/unitActions`: its translation `Action.<name>.label`, given the action, so
  it can say the action's own values (an upgrade's price and target), or else its name, `Action.<name>.name`. It is
  text, never markup: the long press menu writes it as text. Give an order both: its name is said wherever no one action is
  meant, as in How to play, and in the title of a window that asks where a long-range order goes, which tile an order
  whose labels differ is for, or which of its targets it's aimed at. A window an order opens before it's sent (the bribe
  window, a plugin's price to confirm) is `unitActionPrompts` in `@civ-clone/ui-client/lib/unitActionPrompts`, by the
  order's name: `{prompt}`, given the unit, the action, the tile's other actions and what sends one, `perform`. That
  resolves once the worker has answered, with the unit's actions as they are now (or `null` where the page doesn't
  hold them, the unit is gone, or nothing was answered before the turn ended), so a window can open again for what's
  still to choose. One that throws sends nothing, and is logged. It can open one of the player's actions first, by name, as pressing it does
  (`openPlayerAction(name, complete)`: the research choice, for an order that finishes the advance being researched
  when none is), where the player is offered it now; it says whether it opened, and `complete` is called once the player
  has answered it and the worker has handled what that sent (its `actionHandled`, which follows the patch with what it
  changed; at once where nothing was sent), so the window can then send the order and have it acted on with the choice
  made. Handled isn't taken: the worker answers a choice it refused too. It's never called for one closed unanswered,
  nor for an action whose behaviour never calls its own `complete`: of the built-in ones, `ChooseResearch`,
  `ChooseGovernment`, `CityBuild`, `Revolution`, `AnswerOffer` and `Notice` call it. There's only one research choice
  open at a time: asked for while one is, that one is closed, unanswered, and the new one answers. An order one of the player's actions carries (`unitOrders`, section 6) is opened the same way by
  `openCarriedOrder` in `@civ-clone/ui-client/lib/carriedOrder`, for any of the player's units, without making it active,
  and by a notice whose data names its `unit` and `order`. The orders whose windows are built in ahead of it (an incitement, a nuclear device, a
  treaty broken, a sneak or undeclared attack, the Senate's `Overruled`) are reserved: registering one is refused.
  An order the engine offers only towards a square beside the unit (Religion's Spread religion, from beside a city) is
  registered in `neighbourOrders` in `@civ-clone/ui-client/lib/unitActions`, by its name, as `true`. It then has a button among the unit's own orders, and its key gives it, for the one square beside the unit
  it's offered for, or the square the player chooses from a list (`chooseNeighbourTarget` in
  `@civ-clone/ui-client/lib/neighbourOrders`). That list's title says the order's label, or, where the label differs
  from one square to another, its name, with each label on its row; and where it's what moving the unit that way would do, moving asks what it
  will do, rather than doing it without a word (`openArrivalWindow`). Where moving that way moves first, as into the
  player's own city, it just moves.
- **Unit details.** A line a plugin adds to the active unit's details, under its square, in both interfaces (how many
  times a Missionary can still spread its religion), is `unitDetailRows` in `@civ-clone/ui-client/lib/unitDetailRows`:
  `{order, row}`, where `row` gives `{label, value}` for a unit from what its data carries, or `null`. The `value` is
  words; a node of the plugin's own, a new one each time `row` is asked (a node can only be in one place); or a row of
  icons, `{sprite, label, initial?}[]`, each a sprite of the interface's art by name drawn as the city screen draws a
  yield's (`spriteIcon`), named by its tooltip and in words for a screen reader, with `initial` (or the label's first
  letter) where the art has no picture. No icons is no line. `isUnitDetailValue` checks a value. One that throws, or
  gives something else, is logged once and left out. `row` is asked whenever the unit is shown, and the details are
  redrawn when a line changes, a node's by its markup (`unitDetailsSignature`).
- **Unit marks.** A mark a plugin puts on a unit on the map (a chevron for a level owed, docs/promotions-plan.md §11)
  is `unitMarks` in `@civ-clone/ui-client/lib/unitMarks`: `{order, mark, reads?}`, where `mark` gives `{text, draw,
flag?}` for a unit from what its data carries, or `null`. The 2D map's units layer calls `draw(context, {x, y,
size})` straight after the unit and its letter, in a square at the tile's top right-hand corner clipped to it,
  leftwards in `order` as many as fit, so the next unit drawn covers it as it covers the unit; the 3D map puts `text`
  on the unit's flag after the rest, or, where the look gives `flag`, what `draw` draws, after all that's said (a
  religion's icon), with nothing behind it where the flag says nothing else. `flag` names the look, which is drawn
  once for all with the same: change it with the drawing, as when the art its picture is from does. `reads` names the
  unit's fields the mark depends on (`['experience']`), carried inline, so a patch changing only them draws the unit
  again. One that throws, or gives something else, is logged once and left out. Marks are registered as the game
  starts: one registered later shows on a unit as its tile is next drawn.
- **Tile marks (#2112).** A badge a plugin puts on a tile (a deposit) is `tileMarks` in
  `@civ-clone/ui-client/lib/tileMarks`: `{order, mark}`, where `mark(tile)` gives `{id, draw}` from what the tile's data
  carries, or `null`. `draw(context)` draws it in a box one unit across from its top left, as a yield's `drawn` does,
  and `id` names the look: the 3D map draws each once, so change it with the drawing. Both maps put them in the tile's
  lower left corner, the next beside it in `order`, as many as fit, whether or not the yields are shown: on the 2D map
  over the land and the yields and under the units and cities, on the 3D map among the yields' tokens, under the units'
  markers. One that fails is logged once and left out. A look may also name a `sprite`, `{name, insteadOf}`: on the 2D
  map in a pack that has it (`terrain/depositiron`, which the plugin brings through `pluginArt`; or a list, the first
  the pack has), the mark is drawn over the whole tile as the pack's specials are, with the land, in place of the
  specials `insteadOf` names. With a hut or any other special on the tile it's the badge, so neither covers the other.
  The 3D map can draw a special's model on the tile instead: `special` names it (`Horse`), as if the tile had that
  feature, for a mark that stands for one the game keeps from the map, in place of the tile's own `insteadOf` names. A
  mark drawn either way has no badge unless the player shows the icons (`v`, or Options: `tileIcons` in
  `@civ-clone/ui-client/lib/tileIcons`), as Civilization V's resource icons are shown; one with neither always has.
  The city screen's map shows marks too, its badges over the yields as on the map.
- **Reports.** Each report's Game menu label, group (`reports` or `reference`) and key is `reportEntries` in
  `@civ-clone/ui-client/lib/reportEntries`; what opens it is `reportOpeners` in
  `@civ-clone/ui-client/lib/reports`, the built-in ones through the interface's `reports` slot.
  `registerReport(scope, id, {label, group, key, open})` adds both. As data, `registerReport` in
  `@civ-clone/ui-client/lib/pluginReports` takes `lines({player, transport})` in place of `open`, what it says as it's
  opened, shown by the `reports` slot's `lines`. A report is one civilization's, and isn't offered to
  a watcher of the whole map, unless its entry says it's `everyones`, as the Wonders' does. `open` returns the report's
  window, or anything that can be closed and says when it has been (`Opened`, in `@civ-clone/ui-platform/lib/opened`),
  which closes when a watcher changes the view. The keys and the Game menu read them as they're used, and
  `openReport` logs one that fails to open. A key is checked against every other kind (`keyTaken` in `gameKeys.ts`,
  which each key registry lists its keys to), so a report's key and a unit order's can't clash either way. Not yet: How
  to play lists only the built-in reports' keys, a plugin's window has no eyebrow key.
- **Objectives (#2124).** What a plugin sets a player to do with `@civ-clone/core-objective` (a scenario's storyline, a
  tutorial's steps) the page shows itself, whoever set it: the worker keeps the player's `objectives` up to date in any
  game that has them, with no UI package naming the key (`hostPlayerKeys` in `ui-worker-client`), and
  `followObjectives` (`@civ-clone/ui-client/game/ObjectivesFollow`) adds an Objectives report (F10 unless a plugin's
  report has it), a line in the top bar and Objectives beside a notice's OK, through `registerReport`, `playerStats` and
  `noticeLinks`, the first time the player has any. It says each objective as it's done, as it fails and as it becomes
  the one to do, once, to each player apart where a game is passed from hand to hand, and nothing of what a game
  already had: a save's as it loads, or a game joined after its first turn. A plugin that has taken the id `objectives`
  for a report, line or link of its own keeps it, and that part is left out. The plugin's UI package brings only the
  words, by id: `Objectives.<id>.title`, `.story`, `.completed` and, optionally, `.failed`, in the `default`
  namespace. What is shown is worked out in `@civ-clone/ui-client/lib/objectives`, with no page needed. Steps still
  locked are counted, not named. A condition that asks for a city is sent with what the city is called now
  (`condition.name`), which the report lists under the story.
- **Part years.** A game whose turn is part of a year (a scenario's two turns to the year) is told to the page as
  `GameData.yearsPerTurn`, read from the game's own calendar (`partYearsPerTurn` in `ui-worker-client`), and with an
  ending, a save's details and a first meeting's year. `yearLabel` takes it: with 0.5 the two turns are "Early 200 CE"
  and "Late 200 CE". A game of whole years is told nothing and says its years as it always has. A turn of thirty
  days or less is told by its date, "14 October 1066", and one shorter than a day by its time too. The year's fraction
  is the part of its days gone, counted from 0 on 1 January: 14 October 1066 at 9:00 is 1066 + (286 + 9/24)/365. A year
  has 366 days where it is a leap year by the Julian calendar. A calendar of days must step 1/365 of a year (1/366 in a
  leap year), never 1/365.25, or a date is said twice.
- **Landmarks (#2124).** The named parts of a map a plugin defines with `@civ-clone/core-landmark` (a river, a
  mountain range, a plain, a sea) the page shows itself, whoever defined them, and only as far as the player's own
  `landmarks` data holds them: those they have seen any of, and of each the tiles they have seen. The worker keeps that
  key up to date with no UI package naming it (`hostPlayerKeys`), working it out again only when the player sees
  another tile or goes whole (`SEEN_PLAYER_KEYS`), as it can be thousands of tiles. `followLandmarks`
  (`@civ-clone/ui-client/game/LandmarksFollow`) adds a "Part of" line under the active unit's tile, in both interfaces,
  and a row to a tile's tooltip, through `unitDetailRows` and `squareTooltipRows`, in a game whose player's data has
  the `landmarks` key at all (an empty list, for a player who has seen none yet, is a game whose map has landmarks),
  and says each landmark as it is found, once: one notice each for up to three found together, and one for them all
  beyond that, with Show on map for a tile of it. What the player knows as the game starts, loads or is joined is
  never said; in a game whose map had no landmarks, the first to be named during play is. The plugin's UI package
  brings only the words, by id, in the `default` namespace: `Landmarks.<id>.name`, and where the page's patterns don't
  suit it `Landmarks.<id>.named` and `Landmarks.<id>.found` (the notice's whole sentence, with `{{name}}` and
  `{{named}}`). `named` is the name as it stands in a sentence: the page's pattern is "the {{name}}", which is right
  for a river, a range or a sea and wrong for much else ("Lake Tai", "Mount Tai"), and wrong in a language whose
  article agrees with the name, so a plugin gives `Landmarks.<id>.named` wherever "the X" is not how it is said. One
  with no words is its id as words, and one that carries a `name` of its own (named during play) is that, read as a
  translation's key first, and stands in a sentence as it is, with no article and before any `named` its id has, as
  nothing says how a name given in play reads. Which
  landmarks a tile is part of, and the seen tiles of each, are `LandmarkModel` in
  `@civ-clone/ui-client/lib/landmarks`, with no page needed. Each name is also written along its landmark on the map,
  as a map's are (`LandmarkNames`, a layer of the 2D map's own, over the land and under the units and cities): a
  river's along its course, an area's the way it is longest through its middle, in capitals spread along it, only
  along the tiles seen, and not at all until those can hold it. The letters are small beside a tile and set wide
  apart, as an atlas's are: `SIZE` and `SPREAD` at the top of `LandmarkNames.ts` for the 2D map, and `NAMES.size` and
  `NAMES.spread` in `landmarkNames.ts` for the 3D map, say how small and how wide, each map's own to tune (an area's
  letters are at most 0.59 of a tile tall and a river's 0.37, and a name is spread to at most four times its
  letters' own widths). Where the line goes and where each letter sits are
  sums in `@civ-clone/ui-client/lib/landmarkLabels` (`spineOf`, `placeName`, `nameAlong`), which know no grid, so the
  square, isometric and hexagonal maps share them, and the 3D map too: there each letter lies on the ground, turned as
  the line runs and draped over the land as a border's band is, on the sea's surface over the sea
  (`landmarkNames.ts` in `ui-map-3d`, given the landmarks and whose they are as `MapView3DDeps.landmarkNames`, as its
  script shares no state with the page's). A name keeps clear of every city the map knows of and of the names written
  already where it can, on both maps, and is written on a straight reach rather than round a tight bend. It is only
  written where it can be read and only on its landmark: no letter is more than about eighty degrees from the way
  the name as a whole reads, so a name too long for one reach of a hairpin or an S is written smaller along one
  reach, or not at all, rather than round the turn with letters on their sides; and every letter is on a tile seen
  of the landmark, so a sea seen all round an island has its name along one side of it, not across the island, and
  no name crosses a gap not seen (two tiles are beside each other within one and a half times the distance between
  neighbours, on the isometric grid with the screen stretched back to the grid's shape). What is laid out is kept for
  the player looked at and the very tiles seen (`tilesKey`), so a watcher who changes player, or a game passed from
  hand to hand, never has a name left along another player's tiles. On the 3D map a name is read from the camera's
  left to its right: once the camera comes to rest somewhere from which a name would read upside down, it is laid
  again the other way along (not while the camera moves); and a name whose letters would be under nine of the
  screen's pixels tall from where the camera is isn't drawn, as the 2D map leaves it out below the same size. Over
  rough land, a range of mountains, a name draped so is stretched down every slope and can't be read, so there it is
  raised off the land and laid flat at one height (docs/3d-renderer.md §5.5). The
  player hides the names with `n` or in Options (Map), which is kept (`landmarkNames`) and governs both maps, and both
  are there, with their row in How to play, throughout a game whose map has landmarks and in no other. A game with
  none, or with the names hidden, gains nothing: the 2D layer is then not shown, so not drawn, scrolled or put on the
  screen, and reads nothing of the world. The 3D map's debug page names its world's ranges, rivers and seas with
  `landmarks=1`. A plugin needs to do nothing for any of it. Known limits, as it stands:
  - A watcher of several civilisations sees the landmarks of the one player the page is looking at, as that player
    has seen them, not all that any of them has.
  - The worker works the `landmarks` key out again when the player sees another tile or goes whole, and at no other
    time, so a landmark named or made longer during play, on tiles the player has already seen, reaches the page
    when they next see a new tile or at the next turn, not at once. It is worked out on every newly seen tile, over
    every landmark; nothing has needed it cheaper yet.
  - On the 3D map a name shows through whatever is nearer the camera than the ground it lies on, at half strength:
    a forest's trees and a hill, which is what it is for, and units and cities too, which stand on it.
  - A page that can't make the sheet of letters (no 2D canvas) draws no names on the 3D map.
- **HUD player stats.** The top bar's stats take their order from `playerStats` in
  `@civ-clone/ui-client/lib/playerStats`: research is 10, age 20, warming 30, treasury 40, government 50 and
  trade rates 60. A plugin's stat says what it is (`figure({player, transport})`: a label, a value, a detail and its
  tone, a picture, what it's made up of, what choosing it does), or draws its own `pill` (`statPill` does the
  drawing); one that fails is logged and left out. The built-in ones are still drawn by `PlayerDetails` from the
  totals they share, and only take their place from the registry. The Science and Trade pills open their reports
  through `openReport`, with the reports' own keys.
- **Gold from elsewhere (#2133).** What a player gains or pays each turn is the engine's: core-treasury's `Income` rule,
  which each rule set's treasury answers for the cities (`income`, `upkeep`) and a plugin answers with a part of its own,
  such as Deals' `agreements`. The page reads it as the treasury's `income`, and names a plugin's part by its
  translation, `PlayerDetails.Treasury.Breakdown.<source>`.
- **Yields (#1820).** `yieldKinds` in `@civ-clone/ui-assets/lib/yieldKinds` says how the page shows each kind of
  yield, by the engine's class name for it: its `icon` (an interface sprite), whether the city screen gives it a
  `row`, and the row's `order`. The built-in ones are registered there. A plugin's yield with a row is drawn with the
  others, with its bar; one with no icon shows its initial, in the page and on the map's yield overlay. A yield with no
  entry is still listed by name under the rows. `yieldFigure(name)`, beside `playerStats`, gives
  a top-bar stat of what the empire's cities make of a yield each turn (`yieldStatPill(name)` in
  `@civ-clone/ui-hud/components/PlayerDetails` draws it). Its own art comes with
  #1822. On the 3D map, where the built-in yields are drawn in code (#1463), an entry's `drawn` is the plugin's own
  drawing: `{ version, draw(context) }`, drawing in a box one unit across from its top left. It stands in for the
  yield's token on the land and for its `icon` in every screen while that map is in use, kept by a key with its
  `version`, so change the version with the drawing. `EDGE`, `EDGE_WIDTH`, `solid` and `line` in
  `@civ-clone/ui-client/lib/drawnIcons` draw in the built-in tokens' style. A built-in yield keeps its own drawing.
- **What a unit is said to be.** `unitStateTexts` in `@civ-clone/ui-client/lib/unitLabel` holds functions of a unit, each
  giving a text to show with its state on its card and in lists, or `null` where there's nothing to say of it.
- **What a unit has from where it stands.** For a campaign or scenario whose battles are base-battle's, its page part calls
  `showBattleStanding(scope, { <formation>: <key of its name> })` from `@civ-clone/ui-client/lib/battleStanding`: a banner on
  each leader, a pale one on each unit beside one, and what each gains beside its state. Its rules register base-battle's
  `standingData`, and its worker part sends the units round a move, an arrival or a death again (`tilesChangedBy` with
  `standingTiles` and `ours`; and `unit:transferred`, where units can change sides), keeps `led` and `sheltered` to their own player (`ownerOnly`), and shows `leads` to everyone
  (`foreign.Unit.data`). `@civ-clone/ui-norman-conquest` is the example.
- **Specialists.** How the city screen draws each kind of specialist is `specialistKinds` in
  `@civ-clone/ui-client/lib/specialists`, by the engine's class name for it: `{order, icon, womanIcon?, face?, faces?}`.
  `order` places it among the city's specialists, and so which number key picks it: the Entertainer is 10, the Tax
  collector 20 and the Scientist 30, and a kind with no entry comes last. `icon` is the interface's sprite for it (one
  the plugin brings through `pluginArt`), with `womanIcon` tried first for a woman; art without it draws an
  Entertainer. `face` is a pack's own face for it where the pack has its own citizens (the `{face}` of its `people`
  sprite, Civ2's), or a man's and a woman's, `{male, female}`, taken in turn as the workers' are; `faces` gives one for
  each such pack by its id, before `face`. Its name is `City.Specialist.<name>`, or else the class's in words (`EngineerSpecialist` is "Engineer Specialist").
- **Civilopedia (#1821).** A plugin's worker part lists its own entries with `contribute(name, { civilopedia })`, a
  function of the game giving each class, the kind it's listed under and the classes its page links to. A class with an
  entry already (a unit its rules make available) keeps it, with the links added. There is a new built-in kind,
  `concept`, for how something works or what something is. On the page, `civilopediaKinds` in
  `packages/client/lib/civilopediaKinds.ts` (`@civ-clone/ui-client/lib/civilopediaKinds`)
  orders the index's sections and names each kind's entries. A plugin registers its own kinds there through its
  `GameScope`, with an `order` that puts its section where it belongs among the built-in ones (units are 50,
  governments 60, concepts 100); one nobody registered is still listed, under its own name, after the rest. A
  yield listed as a `yield` has the one entry every yield has, keyed `Yield-<class name>`. Any
  entry shows `Civilopedia.text.<key>` from the translations when there is one, and its links under "See also".
- **Art (#1822).** A plugin registers sprites for packs that exist through `pluginArt` in
  `packages/assets/lib/pluginArt.ts`: the ids of the packs they suit, and each image (a URL, or what loads it) by the
  name the pack draws it by, such as `units/missionary`. `assetStore` loads them as they're registered and draws them as
  the pack's own, and drops them when the game is left; one that can't be loaded is logged. A unit a pack has no
  picture of, a plugin's or a missing import's, is drawn as a disc in its player's colours with its initial, a tile's
  size, never as nothing. `Registry.onChange` is what tells the store. An entry's `anchors` says where things go on its
  sprites, such as the player's shield on a unit in Civ2's pack, `{ 'units/missionary': { shield: { x: 42, y: 12 } } }`:
  without one the unit has no shield there. A plugin's yield icon for Civ2's pack goes by the yield's name in lower case
  on the map, `icons/small/faith` (10 by 10), and by its `yieldKinds` `icon` in the screens, `city/faith` (14 by 14). On
  the 3D map, a plugin's unit is drawn from the built-in figures' parts it names through `unitLooks`
  (`packages/map/lib/unitLooks.ts`), which the page hands the 3D map's script, or by its kind. A plugin's tile
  improvement, one the 2D map doesn't draw by its tileset's own families, is drawn from the pack's sprite
  `improvements/<name>` (its class name in lower case, such as `improvements/holysite`), which the plugin brings the
  same way, a tile's size, as a mine's is: it's drawn at the square, with no anchor. Nothing is drawn on a pack without
  one.
- **Landmarks.** A plugin's city building can stand among a city's houses on the 3D map, as the built-in landmarks do
  (the Temple, the Marketplace and the rest, docs/3d-renderer.md §7.3), through `landmarkLooks`
  (`packages/map/lib/landmarkLooks.ts`): by the engine's class name of the building, the built-in landmark it's drawn
  `like` and a `scale` (0.5 to 1.5: smaller, a temple's steps would leave it no floor), so `{ like: 'Temple', scale: 0.6 }` for a Shrine. It's drawn as that
  landmark is, its footprint and storeys scaled, facing the way that one faces. A building the map draws already can't
  be given another look. The page hands the registry to the 3D map's script as it does `unitLooks`, and the map reads
  it as each city is laid, so a plugin registers its looks as its page part starts, before the map is made. A plugin's
  landmarks are found room for after every built-in one, so none of those moves for one; among themselves they go in
  their names' order, so one can move when the city builds another whose name comes before it. A hosted set of models
  can draw it with a model of its own (`names.building: { BeaconTower: '<model id>' }`, docs/3d-renderer.md §10), in
  place of the landmark it's like, on the same site; the look is still needed, as it says the room the building takes
  and how big the model's drawn.
- **Tile improvements on the 3D map.** A plugin's tile improvement can stand on its square on the 3D map through
  `improvementLooks` (`packages/map/lib/improvementLooks.ts`), by the engine's class name: the built-in landmark it's
  drawn `like`, or a shape no building has (`IMPROVEMENT_SHAPES`: `Camp`, a hide tent in a fenced yard, and `Derrick`, a
  steel tower with its engine house), a `scale` (0.5 to 1.5, as a landmark's), and whether it `clears` its ground
  (nothing grows there, and its tile's woods keep a glade round it) and `takes` it (no city's houses spread onto it and
  no Wonder stands there, as with a mine), so `{ like: 'Temple', scale: 1, clears: true, takes: true }` for a Holy Site.
  It's drawn as that landmark is, on a spot of its own claimed as a mine's is, clear of the roads and a mine, facing the
  square's middle, smaller where the square hasn't room for all of it (but never below a scale of 0.5); specials, a hut
  and what grows keep clear of it. It's built in the era of the first city beside its square whose owner's age is known,
  or else ancient, as the map isn't told whose land a square is. An improvement the map draws already (Road, Railroad,
  Irrigation, Farmland, Mine, Fortress, Airbase, Pollution) can't be given a look. The page hands the registry over as
  it does `landmarkLooks`, read as each square is laid. On the 2D map the same improvement is drawn from its pack's
  sprite (`improvements/<name>`, #1884). A hosted set of models can draw it with a model of its own (`names.improvement:
{ HolySite: '<model id>' }`, docs/3d-renderer.md §10), in place of the look on the same spot; the look is still
  needed, as it says the room it takes and whether it clears and takes its ground.
- **Natural wonders.** A plugin's natural wonder is a terrain feature in the engine, as a special is, and it's drawn as
  one through `naturalWonderLooks` (`packages/map/lib/naturalWonderLooks.ts`), by the engine's class name of the
  feature: a `shape` of the land, `peak` (a snow-capped cone: Mount Fuji, Kilimanjaro, Mount Sinai), `volcano` (a
  smoking cone: Krakatoa), `rock` (a red monolith: Uluru), `geyser` (a pool with its plume of steam: Old Faithful) or `reef`
  (coral in the shallows, on an Ocean square: the Great Barrier Reef), and a `scale` (0.5 to 1.5, 1 where it's left
  out), so `{ shape: 'peak' }` for Mount Fuji. A feature with a look is a natural wonder: on the 3D map it fills its
  square, as large as there's room for behind a unit at its middle, rather than being drawn as a small special;
  nothing grows there, no city's houses spread onto it and no Wonder stands there (docs/3d-renderer.md §7.7). A
  feature the map draws already (a special such as Horse or Oil, or River) can't be given a look. The page hands the
  registry over as it does `improvementLooks`, read as each square is laid. A hosted set of models can draw it with a
  model of its own (`names.naturalWonder: { MountFuji: '<model id>' }`, docs/3d-renderer.md §10), in place of its shape:
  made 100 metres to a square, it fills the square about its middle; the look is still needed, as it's what says the feature is a natural wonder. On the 2D map it's
  drawn as a special is, from its pack's sprite by the special family's name for it, `terrain/<name>` on Civ1's and
  Civ2's packs (its class name in lower case, such as `terrain/mountfuji`), which the plugin brings through
  `pluginArt`, a tile's size, as a special's is; nothing is drawn, and nothing said missing, on a pack without one.
- **City screen sections.** A plugin adds a section to the city screen through `citySections` in
  `@civ-clone/ui-client/lib/citySections`: a `column` (`yields` or `production`), an `order`, a `title(city)`
  and `lines(city, {readOnly, transport})`, what goes under it, or nothing (a city that can't be changed shows no
  commands), or a `render(city, context)` that draws it. The modern screen puts it at the foot of
  that column, with its own section heading; the classic screen puts all of them under its details, after the trade
  routes. One that fails is logged and left out.
- **Square tooltip rows.** A plugin adds rows to the tooltip over a map tile (#1992), such as who holds it, through
  `squareTooltipRows` in `@civ-clone/ui-client/lib/squareTooltipRows`: an `order`, and `rows(tile, playerId, context)`
  giving the rows, each a label and a value (text, `{text, picture}` for text after a picture, or a node), for the
  tile as the page last saw it, or none. `context.holder()` is the city whose `territory` takes the tile in, or
  none, or none the player knows of; it's worked out only if asked, once for the tooltip. `tile.holder` is the player
  holding the tile, whether or not the player looking knows the city, where the plugin's data sends it, and what the
  borders are drawn from. The rows follow the tile's own, on both maps, where the interface has square tooltips (the
  modern one) and the player hasn't turned them off. A tile never seen has no tooltip, so `rows` isn't asked about
  one. One that fails is logged once, until the entries change, and left out.
- **The city map's tiles (#1976).** A plugin has the city screen's map show tiles beyond the city's own, such as
  the ring its borders could still grow into, through `cityMapExtents` in
  `@civ-clone/ui-client/lib/cityMapTiles`: an `order`, and `tiles(city)` giving them by where they are in
  the world. Those the player has seen are drawn round the city's own, each someone holds tinted in its holder's
  colour (this city's and a rival's plainly, another of the player's cities' lightly), with a button saying in words
  who holds it. They work nothing. An entry's optional `unusable(city)` names tiles of the city's own that it can't
  work though nothing else on the map says so, such as one another city's borders hold, each `{x, y, reason}`, the
  reason in words where the plugin knows it ("held by Kish"), the first entry's word for a tile kept. Their buttons
  say they can't be worked, with the reason, in their label and tooltip; a click on one works nothing, though it does
  a plugin's action on it that can be done now, such as buying it; and with the system's colours forced they're
  dotted in its grey. List every one the city can't work, those it could buy too: one with an action is marked as any
  other is, and one whose action can't be done now says why. A tile the city works, or another city does, is still
  shown as it was. With no entry giving any, the map is drawn as it always
  was. A plugin offers to do something with a tile, beyond the city's own or one of them, through `cityTileActions` in
  the same module: an `order`, and `action(tile, city, {transport})` giving `{label, enabled, reason, mark, run}`, or
  nothing. It's asked only on a city the player can change. The label says what it does and costs, in plain text;
  it's the tile's tooltip, with the reason where it can't be done now, and is read out with the tile. A `mark`, a few
  characters such as the price (a `yieldMark` drawn as its icon), is drawn on the tile, light on a dark halo, greyed
  where the action can't be done now, so the player sees which tiles do something without pointing at each; it's
  hidden from screen readers, as the label says it. A click on the tile calls `run`, in place of working the tile, so
  offer one only for a tile the city can't work, and ask the player in `run` before spending anything: the renderer
  knows nothing of what it does. The first that can be done now is offered, else the first, asked again on the click;
  one that can't be done now leaves the city's own tile to be worked or freed. One that fails to be read, or when it's
  run (a promise that rejects too), is logged with its id and left out. Where any tile has an action, the map's label
  says a tile does what it offers; with none, it reads as it always has. The map is shaded in zones, on the 2D map and
  the 3D map's opening alike, fading into each other where they meet: a marked tile, wherever it is, at 0.3; the
  city's own others unshaded, but for one it can't work; and every other tile at 0.5, the world round the opening on
  the 3D map too. On the 3D map the opening keeps every tile with a button in view, the tiles beyond the city's own
  too.
- **Map layers.** A plugin adds a layer to the 2D map through `mapLayers` in `@civ-clone/ui-map/lib/mapLayers`: a
  `layer` (a `Map` subclass, made with the map's world, scale and tile size, drawing its tiles as the map's own layers
  do), the map's own layer it goes `above` (`landscape`, `fog`, `yields`, `units`, `cities`, `cityNames` or
  `activeUnit`), and an `order` among plugins' layers above the same one. The map reads the registry when it is made, at
  the start of a game. A layer that can't be made is logged and left out, as one that fails to draw already was (#32).
  The 3D map doesn't draw them yet.
- **City plate badges.** A plugin shows a city's status on its plate on the map, beside its size, through
  `cityPlateBadges` in `@civ-clone/ui-client/lib/cityPlateBadges`: an `order`, a `title()` naming it in the city's tooltips,
  and a `badge(city)` that gives, from what the city's data carries, a disc's `colour` (a hex colour), the interface's
  `icon` or else a `glyph` (a character or two) drawn on it, a `ring` for a city that stands out (a holy city), and the
  `tooltip` it says, or nothing for a city it has nothing to show for. A pixel-art icon is drawn across the disc to the
  middle of its edge, so draw it as round as the disc, with its corners clear; it's drawn at the largest whole multiple
  of its size that fits, and smoothed down where it doesn't fit once. The disc is the size of the labels' text, so how
  big that is depends on the map's art and its scale. An icon drawn in code is fitted to the square within the disc.
  The modern banner draws them after the size, even when it's too small for more than the size and the name, and so
  does the 3D map, which hangs that banner below its cities; the classic label draws them after the name, on the 2D map
  only, as the 3D map has no classic label. Where the interface has tooltips on the map (the modern one), your own
  city's banner tooltip and the city row of a square's tooltip have a row for each. What a label's update clears grows
  with how many there are. One that fails is logged once and left out.
- **Talks (#2133).** A choice in the talks can have a window of its own, as a deal is put together on a table before
  it's put: `registerTalksChoice(scope, name, { open, opensFirst })` in `@civ-clone/ui-client/lib/talksChoices`, by the
  choice's class, for both interfaces. The step is shown as it always is, and choosing that choice calls `open` in place
  of answering, with the `choice`, all the step's `choices`, the `negotiation`, `us`, the `transport` and
  `answer(choiceId)`, which answers the talks, once, with any of them. It gives back what it opened (`Opened`), with
  `show` to bring it to the front from the Next Turn button. Answering closes it, or it can close itself and answer
  at once; closed without an answer, the step is shown again. `opensFirst(context)` says when it opens at once, in place of the step, as where the talks are already
  about a deal. One that fails is logged, and the choice is answered as any other. The stress runner never opens one.
- **Opening talks (#2133).** Under a rule set in which only computer players open talks, as in Civilization, an add-on
  can let a person open them from the Intelligence Report, with a `MayOpenTalks` rule (`base-diplomacy`): they may
  where one rule or more answers for the pair, and every answer is `true`. The talks are `OpenedTalks`, a kind of
  `Negotiation` of their own, saved as that, with the person first. The rule set has no steps for them, so the add-on
  brings every one. Where the rule set itself lets them talk to that player (`WorkerRules.mayOpenTalks`), it's one of
  its own meetings, whatever the rules say. Have the rule say no to another person's player: a step waits for its
  answer, so talks between two people would hold both up.
- **What's said in the talks (#2133).** A plugin's own kind of proposal or answer is worded by its translations in the
  `diplomacy` namespace, as the set's are. One they can't say, as a deal lists what's on it, is worded by
  `registerInteractionWords(scope, name, words)` in `@civ-clone/ui-client/lib/interactionWords`: `words(interaction,
own)` gives the text, already translated, or `null` to leave it to the translations.
- **Happiness reasons.** The Happiness reports, in both interfaces, list each Happiness or Unhappiness yield the
  engine sends with a city's citizens (`citizens.causes`) by what made it: the building, the unit, the luxuries. A
  plugin's yield, made content by its own rules with nothing to draw, is named by a translation, with no registry:
  `City.Happiness.reason.<the yield's class name>` in the plugin's `translations/en.ts`, in the `default` namespace,
  with the yield as `reason` to say more from, so `'City.Happiness.reason.PeacefulTeachingsContent': 'Peaceful
Teachings'`, or `'… ({{reason.value}})'`. The yield's value is `count` too, so a key can have plural forms
  (`…_one`, `…_other`). An `en-GB.ts` is only needed where the British words differ, as `en` covers the rest. With no key of its own it's the yield's name (`<class name>.name` in
  `yield`), and with neither, its class name as words ("Population unhappiness"), never the class name as it is.
  `happinessReasonLabel` in `@civ-clone/ui-city/components/lib/cityYields` is what both reports call.
- **Typing.** `GameScope.register` types an entry by its registry (`NoInfer`), so a literal such as `above: 'yields'`
  is checked against the registry's type instead of widened to `string`.

## 8. Yields, the Civilopedia and art (#1820, #1821, #1822)

**Yields.** A yield registry on the page: name, icon, theme token, order, and the group it totals under. The city
screen's rows, the map's overlay and the icon lookup read it. An unknown yield gets a neutral icon and its name, not
an empty space. A per-player total is a HUD player stat (section 7).

**A yield named in text (#1995).** Wherever a translation names a yield, as the yield (an amount of gold, not a Gold
Rush), it marks it with `yieldMark` from `@civ-clone/ui-protocol/yieldMark`, right before the word, so the page draws
the yield's icon there:

```ts
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

i18next.addResources('en', 'default', {
  'Belief.text.TempleChantsBelief': `A Temple makes 2 ${yieldMark(
    'Culture'
  )}culture a turn.`,
});
```

- The mark names the yield by its group, as `yieldKinds` registers it (`Food`, `Production`, `Trade`, `Gold`,
  `Luxuries`, `Research`, a plugin's own), and each language marks the word it uses.
- It's invisible (Unicode tag characters), so the text reads as the words alone wherever its icons aren't drawn: an
  option in a list, a window's title, a test's comparison (`withoutYieldMarks` strips it where only plain text will
  do).
- The page draws every mark that reaches it as the yield's icon, however the text got there (`textContent`, HTML, now
  or later), with `watchYieldMarks` on the page's body. Nothing to call where the text is put; `setYieldText` and
  `drawYieldMarks` (`@civ-clone/ui-city/components/lib/yieldText`) do it at once, for a test.
- A mark for a yield the page doesn't know as one a city has is dropped, leaving the word. Somewhere that already
  draws the yield's icon beside a label (a report's column, a choice's facts) doesn't mark the label as well.
- The Civilopedia's own markup, `<span class="civilopedia-yield" data-yield-icon="Faith">`, still works in a
  Civilopedia text.

**Civilopedia.**

- A concept is structure only: a class with links to other entries and the effects it has. Its words are
  translations. It needs a tiny `core-concept` package (`core-rule` can't hold it, as `core-game` depends on that),
  with concepts registered in a `classes` extension (section 5). This is a published API too, so it gets the same
  review.
- The worker's Civilopedia gathers kinds from a registry, with `concept` as a built-in kind, and answers with the
  sections there are.
- The page draws its sections from the answer, and a kind it has no view for with a general one (title, text from
  translations, effects, links). Effects on a new yield use the existing wording keys with the yield's name.
- A plugin's advances appear in the tree where its requirements put them, with no change.

**Art.** A UI package's `art.json` says what it brings, each file with its licence:

```json
{
  "sprites": {
    "unit/missionary": {
      "civ1-pixelart": "square/missionary.png",
      "iso-pixelart": "iso/missionary.png"
    }
  },
  "models": {
    "Missionary": { "look": { "base": "infantry-foot", "robe": true } }
  }
}
```

- **Sprites** are single images, copied into the build by the generator and fetched when the plugin activates. They
  are layered onto the named pack for that game. The hosted packs' built sheets (`tools/lib/hostedSets.js`) and
  `registerTileset` stay as they are, for whole packs.
- **A pack the plugin has no sprite for** (the imported Civ1 and Civ2 art) gets a **marker**: a shield in the owner's
  colours with the unit's initials, drawn in code. Today such a unit draws nothing.
- **3D models** are keyed by class name, as data, because the 3D map is a separate bundle built without class names
  kept. A model is a look built from the existing parts, or a file the build hosts. The fallback by kind stays.
- I'd draw Religion's sprites for the three pixel-art grids, as the packs that ship were drawn. All of it original.

## 9. UI packages outside the repository (#1823)

### Finding and loading

A generator beside `buildPluginList.js` reads every installed package with `civ-clone.ui` and writes:

- `src/js/uiPlugins.ts`: for each, what it waits for (`when`) and its page entry;
- its worker entry into the loaders of `pluginSets.ts`, loaded after the set's worker rules;
- its stylesheet into a generated partial that `app.scss` uses. A plugin's selectors all sit under a class of its
  own, so they match nothing of the renderer's;
- its translations into `src/js/translations.ts`: `en` and `en-GB` files, covering its windows and the names of its
  engine packages' units, yields, advances and rule sets, in the namespaces those already use. They load with the
  page whether or not the plugin is in a game, so a test over the installed plugins fails for a key that already
  exists: a plugin can add words, not change them.

The page entry exports `activate(scope)`. When a game starts or loads, the page calls it for each UI package whose
`when` the game's composition satisfies, and waits for it and its art before the game's windows are built. `scope`
is the only way to register: into the registries of sections 7 and 8, and art. The scope is disposed whenever the page closes a game, whatever
it does next, and everything registered through it goes (principle 1). That holds for a game left while `activate` was still
being waited for: the scope is closed at once, what it had registered so far goes with it, anything registered through
it afterwards is refused, and what `activate` resolves with later is ignored.

### What's built (#1823, first part)

- **Declared:** a package's `civ-clone.ui` names any of `worker`, `page`, `styles` and `translations`, each a path in
  the package. `tools/lib/uiPackages.js` finds them wherever plugins are found and refuses, saying why, a part that
  isn't there, a `when` that names nothing, or one that waits for a package that isn't installed.
- **Written:** `buildPluginList.js` writes `src/js/uiPackages.ts` (the page parts, by package name, which
  `frontend.ts` hands `setUiPageParts`) and `src/css/_plugins.scss` (each package's styles, which `app.scss` takes in).
  `buildTranslationList.js` adds each package's `translations/*.ts` after the page's own, so they load once i18next is
  set up, as the page's do. All three are generated and ignored by git.
- **Which games:** the worker names the UI packages a game has (`Composition.ui`, by `when`, as it picks worker parts)
  and sends them with the game's data (`GameData.uiPackages`). The page doesn't work it out again, and a network guest
  gets the host's list.
- **Started:** `GameSession.start` calls each named package's page part, its default export, with the game's scope,
  synchronously, right after the game's state is first built and before anything is drawn. Importing a page part must
  change nothing. One that throws is logged, and the rest are started. A name this page has no page part for (a
  worker part alone, or a host's package this build lacks) is passed over.
- **Differences from the plan above:** the entry is the default export rather than `activate`, and it's synchronous.
  Art it registers loads afterwards, and the map is drawn again when it has (#1822). Nothing waits on a promise yet.
- **One copy:** an outside package names each `@civ-clone/ui-*` it imports as a peer, never a dependency, and imports
  only what a package here exports. `tests/ui/packages.ts` checks the test package and every installed one, and
  `tests/ui/uiPackages.ts` checks a build resolves its imports to the page's own modules. The test package's imports
  count as uses of the exports they name, so the surface a plugin needs stays exported:
  `@civ-clone/ui-worker-client/contributions` is exported for it now.
- **Not yet:** publishing to npm (below), and a check that a package's peer ranges match the build.

### What a UI package builds against

Today's `ui-*` packages are private workspace packages of TypeScript source, so an outside package has nothing to
compile or test against. **Decided: publish the packages a plugin builds on, and only those.**

How much they change, from `git log` on 2026-12-09 (the packages were split out on 2026-11-08, so this is their whole
life, of 470 commits to `main` in that time):

| Packages                                       | Commits in 30 days | Exported entries removed |
| ---------------------------------------------- | ------------------ | ------------------------ |
| The ten `component-*` packages                 | 1 to 12 each       | none                     |
| `platform`                                     | 14                 | none                     |
| `widgets`                                      | 12                 | none                     |
| `assets`                                       | 47                 | none                     |
| `protocol`                                     | 57                 | none                     |
| `client`                                       | 72                 | one                      |
| `hud`, `menus`, `map`, `game`, `worker-client` | 33 to 80 each      | not for publishing       |

So the components and `platform` are quiet, and even the busy packages only ever add entries. What changes weekly is
inside the files, and in the packages a plugin shouldn't build on anyway.

- **Published first:** the `component-*` packages a window needs, with what those depend on at run time (`widgets`,
  which the windows import, and `platform`), and one new small package for what
  sections 6 to 8 add (the scope and its registries, `contribute`), which doesn't exist yet and so starts with a
  surface made for plugins.
- **Published when a plugin needs them:** the types of `protocol`, and the parts of `client` and `assets` a window
  uses (requests over the transport, icons), split out of those packages rather than publishing them whole.
- **Never:** `game`, `hud`, `menus`, the maps, the interfaces, `worker-client`.
- They stay in this repository's workspace and are published from it, built, each with a version. A civ.one build
  resolves them to its own sources, so there is one copy, and one set of registries, at run time. A UI package names
  them as peer dependencies with ranges, and the generator refuses one the build doesn't satisfy.
- **What it costs:** a published package's exported surface is a promise. A breaking change to one needs a major
  version, and the plugins civ.one ships are the check that says when one has happened. It doesn't make concurrent
  work here easier: every feature still ends in a web-renderer change.

### Testing from outside

- The plugin's repository runs its engine packages' tests as engine packages do, and its UI tests against the
  published packages.
- web-renderer offers a **host check**: a script that installs a plugin into a checkout, builds, and plays a headless
  game with the add-on ticked (the soak). The plugin's CI runs it, and so does web-renderer's for the plugins civ.one
  ships.
- `tests/ui/packages.ts` checks an installed UI package's declared entries exist and that it imports nothing of the
  renderer's but the published packages.

## 10. What else a plugin touches

- **Advances.** A new advance needs a place in each game's tree. Civ1 and Civ2 share the `base-science-advance-*`
  packages, so `religion` states its prerequisites against those, and each requirement applies only where its
  advances are in the game. Where a game's tree differs, that is glue. Computer players research what is available,
  so they need nothing new. Future Technology waits on every registered advance, which is right in a game that has
  them.
- **Network play (#162).** Two players must have the same composition, `when` packages included: it joins the room's
  handshake when that is built.
- **Hosted model and art sets** are unaffected: a plugin's art travels with the build, not with a hosted set.

## 11. Religion's core, in outline

Enough to check the seams against. The detail is phase 2's, checked against the real games then.

- **Definitions:** the religions (real names), a class each in a package each, in a `classes` extension.
- **State** (extensions, section 5): a founded religion (its founder, holy city, turn, beliefs); a city's followers by
  religion; a player's religion (adopted, or derived) and pending choices. A player's faith store is the faith
  packages' own.
- **Rule types** in `core-religion`: when a religion is founded and by whom; whether a player may adopt one; passive
  spread each turn; what a missionary does; which beliefs are on offer; what follows a change of a city's majority.
  Benefits are ordinary yield and happiness rules whose criteria ask the core.
- **Actions:** founding and choosing a belief are decisions the game waits on, so mandatory actions; adopting is a
  standing action (section 6). The unit action is spreading.
- **Two readings of one core.** Civ4 founds by advance, has presence as present or not, a state religion, and no
  faith. Civ5 founds by faith, has followers and pressure, and beliefs. Each is a rules package over the same core:
  the tickable `religion` is one such, Civ5-shaped with adopting a religion, and a Civ4 set brings another and leaves
  the faith packages out.
- **Rule order.** As an add-on, Religion's rules register after the set's; built into a set they fall among them by
  package name. So none of its rules may depend on where it registers among other packages' rules at the same
  priority: where order matters it states a priority, and the host check plays it both ways.

## 12. Order of work, and who does it

| Step                                                  | Depends on     | Size                  | Model                                                               |
| ----------------------------------------------------- | -------------- | --------------------- | ------------------------------------------------------------------- |
| #1817 add-ons: compositions, generator, worker, saves | —              | medium to large       | this one: the composition and the save are easy to get subtly wrong |
| #1817 add-ons: the setup's tickboxes                  | the above      | small                 | cheaper                                                             |
| #1818 saved state                                     | —              | small, high stakes    | this one, with a design review before publishing                    |
| #166 registries, one per pull request                 | —              | large, mechanical     | cheaper, after I do the first as the pattern                        |
| #1819 worker contributions                            | #166's pattern | medium                | cheaper, after the first contribution as the pattern                |
| #1820 yields, #1821 Civilopedia, #1822 art            | #166's pattern | medium each           | cheaper                                                             |
| #1823 UI packages, the scope, publishing              | #166           | medium to large       | this one for the published surface, cheaper for the generators      |
| Save aliases for a renamed class                      | —              | small, published API  | this one                                                            |
| Class names: `ReligionAdvance` and the shared names   | —              | medium, many packages | cheaper, after the first rename as the pattern                      |
| #1824 skeleton                                        | all of it      | medium                | this one: it is the integration test                                |

#1817, #1818 and the first registry of #166 can start together. An engine-only skeleton (no UI) can start as soon as
#1817 and #1818 stand, to test them early.

Every step keeps today's games exactly as they are: the conformance baseline and the existing suites are the check.

## 13. Decisions

Made on 2026-12-09:

1. **An add-on is declared in the plugin's own `package.json`** (section 3).
2. **`when` packages load by presence and are recorded in saves,** and a save loads what it recorded even where an
   updated `when` would no longer fire (sections 3 and 4).
3. **"Reused as it stands" means everything but the rules and numbers** (section 3). The tickable `religion` is one
   rules package, Civ5-shaped with adopting a religion; a Civ4 set brings its own beside the shared packages.
4. **Saved state is defined extensions** (section 5).
5. **No new engine API for choices** (section 6).
6. **A UI package builds against published `ui-*` packages,** only those a plugin needs (section 9).
7. **One repository for a plugin,** its packages within it as web-renderer's are within `packages/`, each published
   by itself: an easier model for anyone building a plugin than a repository per package. They keep the engine's
   naming (`core-religion`, `base-unit-missionary`, `ui-religion`).
8. **Quick start and Earth include an add-on the last game had,** as they do other enhanced options.
9. **A unit without art in a pack gets a marker** (section 8).
10. **Class names are unique everywhere,** the engine's included: the advance becomes `ReligionAdvance`, and the
    other shared names are renamed to match their type names (section 3).

11. **Renaming goes only as far as it has to.** The classes that share a name today are renamed; every advance is
    not. A new kind known to reuse names (civics, districts, policies, beliefs) takes its kind as a suffix from the
    start (`FeudalismCivic`). Where two established classes clash, the more general concept keeps the bare name. A
    clash is caught by the test that loads each composition, as a side effect of loading it, and a later rename is
    cheap once saves can alias an old name. A clash that got through would be survivable on the page, as an object
    also carries the names of the classes it extends (`__`), and two unrelated classes of one name differ there.

## 14. Risks

- **The published packages' surface** (section 9) is the likeliest thing to be wrong first time. Publishing few, and
  adding from the skeleton's real needs, limits the cost.
- **Unique class names** are checked for the compositions one build can make. Two plugins from different
  authors can still clash when first installed together: the test says so, and one must rename.
- **Two add-ons** that both touch one rule meet the rule sets' conflict checks (#954, #962) once loaded. Declared
  `conflicts` keep the known cases from being ticked together.
- **Bundle size.** Every add-on is in `backend.js` and `frontend.js` whether or not it is ticked, until plugins can be
  fetched separately (#964).
- **Art for every pack.** A plugin's units need a sprite per grid, and imported packs never have one: the marker has to
  be good enough to play with.
