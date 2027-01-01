# What `baseline.json` records, and what changed

Two independent things, recorded at turns 1, 10 and 50 of a seeded four-player
game on a 60×40 world:

- **`checksums`** — engine state. Registry sizes, a terrain hash, and
  id/type/scalars for every player, city and unit.
- **`snapshots.*.dto`** — the object count, byte size and hash of what
  `DataObject.toPlainObject()` emits for those same entities. This is the
  renderer's actual transport payload.

They are separate on purpose. "The engine behaves identically" and "the wire
format is unchanged" are different questions.

## The checksum was widened in Stage 4

It used to be a deliberately narrow subset: entity id, type, and a hand-listed
set of scalars. It now covers **every non-transient field of every saveable
entity**, through `DataObject.stateKeys()` — 2,459 entities and 9,729 fields at
turn 1, rising to 2,490 and 9,970 by turn 50.

**The old numbers are not comparable with the new ones.** `7d6b6b04 /
73a0cc05 / 3431063b` held unchanged through Stages 1, 2 and 3, which is exactly
what let each of those stages claim it changed nothing. Widening ends that, so
it was done in a commit that does nothing else: the discontinuity has one cause
and the commit that caused it says so.

`snapshots.*.state` records the entity and field counts beside the hash, which
makes a drift diagnosable rather than merely detectable. Removing
`_ruleRegistry` from `City`'s `transient` declaration — the whole failure mode
Stage 4 exists to prevent — moves turn 10 from 9,793 fields to 9,796 and turn
50 from 9,970 to 9,976: one per city, and turn 1 unaffected because no city
exists yet. Every other part of the snapshot is identical under that change,
which is why the narrow subset could not have caught it.

References inside the digest are by id. `City._player` holds a `Player` whose
`_civilization` holds a `Civilization`, and `City._tile` reaches the `World` and
through it every tile — inlining any of that either never terminates or hashes
the same data hundreds of times. Anything that is neither a primitive nor a
`DataObject` is reduced to its class name, which is honest rather than
complete: `Unit._busy`, `Unit._status` and `PlayerTreasury._yield` are exactly
the fields with no save representation yet, and they are waiting on Stage 6's
named rules.

Nothing rule-computed is included. `city.yields()` and `unit.actions()`
reallocate their `Yield` objects on every call, so including them would make the
checksum change on every run for no reason.

## What the suite has actually caught

Worth knowing, because it shapes what belongs in a snapshot and what does not.

- **Stage 1's one wire-format change** (below). The narrow state checksum would
  never have seen it; the DTO digest did.
- **Stage 3's silently absent rules.** A stale entrypoint in `node_modules`
  meant the rule that builds the world registered into a registry nothing read.
  The suite's symptom was ending after `engine:start` with no output, no error
  and exit code 0 — `The run produced no result document.` That is the failure
  mode `05-engine-plan.md` predicts for Stage 3, and the suite is what surfaced
  it within a minute.

Two rules follow from that:

**An instrument must not change the thing it measures.** `mathRandomCalls` was
added inside the hashed snapshot, and every checksum moved — not because the
engine had changed, but because the snapshot had a new field. It and the DTO
digest now sit outside the checksum, so "is the engine state the same", "is the
wire format the same" and "does anything still reach the global generator" are
three separate answers.

**A run that produces nothing is a failure, not a pass.** The harness exits
non-zero if it never reaches a checkpoint, and the runner refuses a result
document it cannot find. Both were needed before the Stage 3 bug read as
anything other than success.

## Accepted change: Stage 1

Stage 1 (`#private` → `private`) left every checksum identical and moved the DTO
digest. Recorded here because it is the one wire-format change in that stage and
it should not be rediscovered as a mystery.

|         | Before Stage 1                                | After                                         |
| ------- | --------------------------------------------- | --------------------------------------------- |
| turn 1  | `objects 788, bytes 135383, hash 67d92604`    | unchanged                                     |
| turn 10 | `objects 3245, bytes 551730, hash 8c0143ad`   | `objects 3245, bytes 552837, hash c27f4b32`   |
| turn 50 | `objects 53120, bytes 8891397, hash 306d3da3` | `objects 53120, bytes 8900253, hash 40a7e611` |

The object count is unchanged; only the byte count moved, by ~0.1%.

**Cause.** `Unit.busy` returns a `Rule`, which is not a `DataObject`, so
`toPlainObject` walks it through its plain-object branch — `Object.entries(value)`.
Every field of `Rule`, `Criterion`, `Criteria` and `Priority` used to be
`#private` and therefore invisible to `Object.entries`, so that branch emitted
`{}`. They are now ordinary properties, so it emits
`{_enabled, _priority, _criteria}`.

`busy` is `null` or a rule either way, and `{}` and `{…}` are equally truthy, so
the renderer behaves identically. It is confined to that one site — the sweep
over the whole DTO found no other.

**The proper fix belongs in Stage 4**: `Unit.busy` should serialise as a rule
identity rather than the rule object, which is both smaller and meaningful.

## Accepted change: citizen moods (#277)

civ1-city-happiness's `citizens` AdditionalData on `City` adds each city's
citizen moods, and the moods after each Happiness/Unhappiness yield, to the
DTO. Every checksum is identical, and the object count is unchanged. Only the
DTO bytes and hash moved:

|         | Before                          | After                           |
| ------- | ------------------------------- | ------------------------------- |
| turn 10 | `bytes 652789, hash 2b19f863`   | `bytes 653554, hash 4dee883f`   |
| turn 50 | `bytes 10168507, hash 023dc808` | `bytes 10173317, hash 37de25b6` |

## Accepted change: start positions (#191, #232)

civ1-world's `pick-start-tile` no longer skips candidates while filtering out
those within 4 of a used start square (measured with `civ1Distance`), and,
as in v474.05, only starts a civilization on a landmass with at least 32
Grassland, Plains or River tiles. The world is identical. At turn 1 the only
differences are the four Settlers' positions (and the hashes and DTO sizes that
follow from them). Entity counts and random calls are unchanged. Everything
after turn 1 moves with them.

## Accepted change: action ids (#306)

simple-ai-client's `moveUnit` no longer asks for a unit's actions on a tile
beyond its neighbours when a step of its path is blocked. No kind of `Move` can
be offered there, so the unit does exactly what it did before, but each of those
calls used to create a `GoTo` action, which used up a `DataObject` id. The
engine-state checksums at turns 1, 10 and 50 are unchanged, as are the DTO's
object count and byte size; only the turn-50 DTO hash moves. Compared with
`CONFORMANCE_DUMP` before and after, the turn-50 DTOs are identical once ids are
renumbered in order of first appearance.

(`CONFORMANCE_DUMP` serialises every player, city and unit at the last turn
before the snapshot is taken, which itself uses up ids and runs rules, so a run
with it set never matches the fixture. Compare two dumped runs with each other,
not with the fixture.)

The city-keyed registry indexes that arrived alongside it (#308) change nothing
here.

## Accepted change: action ids again (#311)

simple-ai-client's `shouldAttack` now works out each player's military power
once a turn rather than on every call. Each `attack()` and `defence()` it no
longer makes creates `Yield`s, which used up `DataObject` ids. In this game no
decision changes: the engine-state checksums at turns 1, 10 and 50 are
unchanged, and the turn-50 DTOs dumped before and after are identical once ids
are renumbered in order of first appearance. Only the turn-50 DTO hash moves.
(In longer games the cache does change some decisions; the arena run on #311
found nothing worse.)

## Accepted change: player action ids (#314)

core-player's `mandatoryAction()` and `hasMandatoryActions()` now stop at the
first `Action` rule that offers a mandatory action, civ1-player's end-turn
rule asks `hasMandatoryActions()` rather than listing every other mandatory
action, and core-strategy-ai-client's `takeTurn` asks `mandatoryAction()` once
per action rather than `hasMandatoryActions()` first. The action found is the same, but far fewer `PlayerAction`s are built,
each of which used up a `DataObject` id. The engine-state checksums at turns 1,
10 and 50 are unchanged, and the turn-50 DTOs dumped before and after are
identical once ids are renumbered in order of first appearance. The DTO hashes
at turns 1, 10 and 50 move, and the turn-50 DTO is a little smaller (shorter
ids).

## Accepted change: yields ids (#315)

civ1-city-happiness's turn-start rule now works out each city's yields once
for both its disorder and its celebration checks, and simple-ai-client's
disorder, martial-law and purchase checks share one `City#yields()` result
where they asked for it again with nothing changed in between. Each call
creates `Yield`s, which used up `DataObject` ids. The engine-state checksums at
turns 1, 10 and 50 are unchanged, and the turn-50 DTOs dumped before and after
are identical once ids are renumbered in order of first appearance. The DTO
hashes at turns 10 and 50 move, and the turn-50 DTO is a little smaller
(shorter ids).

## Accepted change: rule counts (#138)

core-city 0.1.22 adds the `TileWorked` and `TileReleased` rule types, fired by
`WorkedTileRegistry` and turned into `city:tile-worked` and
`city:tile-released` engine events by civ1-city, so the frontend can be sent a
tile whenever the tiles a city works change. The rule totals at turns 1, 10 and
50 rise by two (one rule of each type) and nothing else moves: the engine-state
checksums, the random-call counts and the DTO hashes are unchanged.

## Accepted change: rule counts (#400)

civ1-city adds `civ1-city:city/grow/emit`, `civ1-city:city/shrink/emit` and
`civ1-city:city/food-exhausted/emit`, which raise the `city:grow`,
`city:shrink` and `city:food-storage-exhausted` engine events. The rule totals
at turns 1, 10 and 50 rise by three (one `Grow`, one `Shrink` and one
`FoodExhausted`), and nothing else moves: the engine-state checksums, the
random-call counts and the DTO hashes are unchanged.

## Accepted change: diplomacy as v474.05 holds it (#427, #71)

civ1-diplomacy's negotiation map is rewritten as v474.05's meeting with a king,
two computer players settle war or peace by v474.05's test, and simple-ai-client
no longer breaks a peace on the map. Meetings between computer players now
happen every four turns while their units are next to each other, trade
advances and sign or cancel treaties, so play changes from the first contact: the
engine-state checksum and the DTO hash at turn 50 move, and turns 1 and 10 are
unchanged apart from the rule counts. The rule counts change with the new and rewritten rules:
`Step` falls from 33 to 16, `Resolved` rises from 3 to 6, `Interaction`,
`Detonated` and `TurnStart` each rise by one, and civ1-diplomacy's two
`MayNegotiate` and civ1-power's four `Rank` and one `MilitaryStrength` rules are
new. The arena (seeds 1–40 and 41–80, 80 × 300 turns each, all seats one AI)
shows no regression in power, score, cities or advances, and fewer cities lost
on both seed sets.

## Accepted change: garrisons sized to the enemies close by (#423)

simple-ai-client's Civ1 cities now build defenders up to a quarter of their
size, plus one with an enemy unit next to them and at least as many as the
enemy attackers within 3 tiles (up to 3), keep up to size / 4 + 1 (size / 3 + 1
when threatened), and release a spare fortified defender one turn in eight.
The rule counts are unchanged. The turn-1 checksums are unchanged. The turn-10
engine state is unchanged but its DTO hash moves.
Turn 50's state and DTO move, since cities hold and build different garrisons.
The arena (this AI against #434's, seeds 1–40 and 41–80, 80 × 300 turns) shows
cities lost −0.23 on both seed sets and no regression in power or score.

## Accepted change: computer players ferry units overseas (#211)

simple-ai-client's computer players now ferry explorers and Settlers (with an
escort) to other landmasses, build a transport for passengers waiting in a port,
and no longer put land units aboard an exploring ship for no reason. The engine
rules are unchanged (rule counts included), as is turn 1. Turns 10 and 50 move
in state and DTO: land units next to the exploring Trireme no longer board it,
which changes early moves, and later ships and passengers act differently once a
player has explored its own landmass. The arena (this AI against #439's, seeds 1–40 and
41–80, 80 × 300 turns) shows cities overseas up on both seed sets, cities and
power up or level, and the costs raised as #440 and #441.

## Accepted change: armies by leader, invasions and beachheads (#424, #374)

civ1-civilization registers two new personality rules from
base-leader-personality 0.1.2: `ArmySize` (Militaristic and Civilized, 2 rules)
and `OverseasSettlers` (Expansionist, 1 rule), so the rule total rises from 1055
to 1058 at every checkpoint. Every checksum is unchanged: in the conformance
game's 50 turns no player has a rival to size its army for, an enemy overseas to
invade, or a home landmass filling up. The arena (this AI against
civ-clone/simple-ai-client 549a859, seeds 1–40 and 41–80, 80 × 300 turns) shows
cities −0.57 and +0.07, cities captured −0.26 and −0.11, and Expansionist
civilizations level or ahead.

## Accepted change: the world records its grid (#89)

core-world 0.1.22 saves which grid the world is on (`World._topologyId`), and
core-player-world 0.1.14 sends it to the client as the `PlayerWorld` key
`topologyId`. Nothing else changed. `state.fields` rises by one at every
checkpoint (9,729 → 9,730, 9,841 → 9,842, 10,045 → 10,046), so `state.hash`
moves, and `dto.bytes` rises by 22 bytes (`,"topologyId":"square"`) for every
`PlayerWorld` a player, city or unit carries (+176, +352, +1,166), so `dto.hash`
moves; the three checksums move with them. Run again with `_topologyId` made
transient and the key filtered out of `PlayerWorld.keys()`, the result is
byte-identical to the previous `baseline.json`, checksums `11b928fc / e024fabe /
6eba621c` included. In `client-transcript.json` only the one `gameData` message
(and so the `gameData` channel and sequence hashes) changed; with the key taken
back out of it, every hash matches the previous fixture.

## Accepted change: rule counts, the enhanced rules (#954)

civ1-enhanced 0.1.0 holds the rules where play departs from v474.05, each in a
rule set that supersedes the Civ1 rule while it is on. civ1-barbarians 0.1.4
gains v474.05's ransom (a `Defeated` rule, superseded by civ1-enhanced's
`Destroyed` one, which is the ransom as it was), civ1-enhanced adds a Hydro
Plant site rule (`Build`, off to start with), and the obsolete build dropped
moves from civ1-unit to civ1-enhanced (one `Complete` either way). The rule
totals at turns 1, 10 and 50 rise from 1100 to 1102 (`Build` 105 → 106,
`Defeated` 13 → 14) and nothing else moves: the engine-state checksums, the
random-call counts and the DTO hashes are unchanged, which is play with the
default sets as it was.

## Accepted change: rule counts, four more enhanced rules (#954)

civ1-city 0.1.10, civ1-city-improvement 0.1.11 and civ1-barbarians 0.1.5 play
four rules as v474.05 does: a city the human captures keeps its build (a new
`Captured` rule, `civ1-city:city/captured/keep-build`, beside the computer
player's `clear-build`), pollution is rolled only in the human's cities, a
barbarian city builds one unit, and uprisings break out only near the human's
cities. civ1-enhanced 0.1.3 holds the play as it was for all four, each in a set
that is on to start with and supersedes the v474.05 rule while it is on: a
`Captured`, a `ProcessYield`, a `Build` and a `Start` rule. The rule totals at
turns 1, 10 and 50 rise from 1102 to 1107 (`Build` 106 → 107, `Captured` 15 →
17, `ProcessYield` 5 → 6, `Start` 8 → 9) and nothing else moves: the
engine-state checksums, the random-call counts and the DTO hashes are
unchanged. That says little about these four rules, though: in its 50 turns
this game captures no city, pollutes nothing and has no uprising or barbarian
city, and it stays unchanged with any of the four enhanced rules broken. That
play with the default sets is as it was rests on longer games (all-computer,
400 and 550 turns, six seeds, compared with main every 25 turns on #967: the
same checksums and random-call counts through 17 to 65 captures, uprisings and
barbarian cities' builds) and on the suites that own each behaviour
(`cityNews`, `pollution`, `barbarians`).
civ1-enhanced 0.1.3 also loads civ1-world-civilizations itself, so its twelve
civilizations are registered earlier than before; the checksums above, which
include each player's civilization, say the order they are drawn in is as it
was.

## Accepted change: a held build, and four more enhanced rules (#959, #960)

core-city-build 0.1.21 adds the `Hold` rule type: a build whose `Hold` rule
holds it is not completed, and every city build now sends `held`, the ids of the
rules holding its item. civ1-unit 0.1.27 holds Settlers in a size-1 city on
Chieftain (`civ1-unit:city/hold/chieftain-settlers`), and civ1-enhanced 0.1.4
holds them in any size-1 city until it is size 2 (a set on to start with that
supersedes the Chieftain hold). civ1-unit 0.1.27 and civ1-wonder 0.1.10 also
play stealing an advance and the United Nations as v474.05 does, and
civ1-enhanced keeps today's play for both in sets on to start with; it adds two
variants that start off (SDI Defense sparing its city, defectors staying
veteran).

The rule totals at turns 1, 10 and 50 rise from 1107 to 1113 (`Hold` 0 → 2,
`Detonated` 5 → 6, `Pacified` 2 → 3, `TechnologyStolen` 1 → 2, `Transferred`
2 → 3). The engine-state checksums (`a7518c6d / d3c8debf / 81c20b4c`) and the
random-call counts are unchanged. `dto.bytes` rises by 120 at turn 10 and 1,150
at turn 50, so `dto.hash` moves: every city build now carries `"held":[]`. Run
again with `held` deleted from every object before the digest, the bytes and
hashes are the previous fixture's (`412168 / 304a8001`, `10967183 /
793bb0a3`). In `client-transcript.json` 33 of the 263 messages change (31
`gameDataPatch`es, the one `gameNotification` and the one `investigateCity`
answer, each carrying a city's build), and with every `"held":[…]` (40 of them)
taken back out of the transcript, all 263 messages match the previous fixture.

None of this says the new rules are right: in its 50 turns this game completes
no Settlers in a size-1 city (computer players start Settlers only from size 2),
steals nothing, detonates nothing, bribes no unit and has no United Nations.
The held build is covered by `tests/engine/heldBuild.ts`, which plays it
through the full plugin set, and the five sets' defaults and switches by
`tests/engine/ruleSets.ts`; the behaviour of each rule is tested in its own
package.

## Accepted change: turn 50 renumbered, a city stops building what it can no longer build (#965)

civ1-enhanced 0.1.5 splits `civ1-enhanced:obsolete-builds` into a rule for
each reason a build can no longer be built, fired when it happens: the
discovery rule now drops only what an advance makes obsolete, and new rules
drop a build whose improvement was sold, sabotaged or lost to unpaid upkeep,
and a plant ruled out by a Hoover Dam its player completes or captures.
civ1-wonder 0.1.11 adds the entries naming the Hoover Dam's plant rules that
the last two read.

The rule totals at turns 1, 10 and 50 rise from 1113 to 1120 (`BuildingComplete`
9 → 10, `Captured` 17 → 18, `CitySabotaged` 1 → 3, `ProcessYield` 6 → 8, `Sold`
1 → 2). Turns 1 and 10 are otherwise unchanged (`a7518c6d / d3c8debf`, state and
DTO hashes included), and so are the random-call counts at all three. Turn 50's
checksum (`81c20b4c` → `a12b897c`), state hash (`8c184339` → `58a00551`) and DTO
(`10968333 / f9f583b0` → `10968102 / 8cf1bc6f`) move, with play unchanged:

- The old discovery rule called `CityBuild#revalidate()`, whose `available()`
  makes a `BuildItem` and a `BuildCost` for every item a city could build, each
  taking an id. The new one asks only about the item being built. In this game
  `revalidate()` ran 9 times before turn 50 on main and `available()` 227 times,
  against 0 and 218 here; `build` (23), `check` (194) and `setCleared` (5) are
  called as often on both.
- Dumping every saved entity's fields at turns 1, 10 and 50 on main and here
  (references as ids), and the DTO of every player, city and unit: turns 1 and
  10 are byte-identical. At turn 50 only ids differ (5 `BuildItem` references in
  the state; 2,862 `BuildItem` and 2,862 `BuildCost` ids in the DTO, which is
  231 bytes shorter as the ids are lower). With each `Type-id` renumbered by its
  first appearance, state and DTO are equal to main's.
- Turns 1 and 10 do not move because the first `revalidate()` in this game is
  at turn 15: until then both sides number their objects alike.
- The state hash alone could not show this: it holds what a city is building
  only as `#BuildItem-n`, so a renumbered comparison of the state cannot see
  which item that is. The DTO carries the item itself, and an independent
  review (web-renderer#977) also dumped every `BuildItem`, `BuildCost` and
  `BuildProgress` reachable from the state and compared every city's build,
  progress, cost and queue and the random-call count at each of the 50 turn
  starts: all identical. If this checksum moves again, repeat that comparison
  rather than trusting the state hash.

None of this says the new rules are right: no city's build is cancelled for
any reason in this game's 50 turns, on main or here, so it exercises none of
the new drops (nor did it drop anything at a discovery before). They are played
through the full plugin set by `tests/engine/obsoleteBuilds.ts` and tested in
civ1-enhanced itself. `client-transcript.json` passes unchanged and is not
re-recorded.

## Accepted change: rule counts, a lost Wonder is never built again (#971)

civ1-wonder 0.1.12 makes `once` refuse a Wonder that has ever been built, lost
with its city or not, and adds `civ1-wonder:city/process-yield/drop-built-wonder`
(a `ProcessYield`): in a game saved before #971, a city building a lost Wonder
again has that build dropped, its shields kept. civ1-spaceship 0.1.6 and core-city-improvement
0.1.8 come with it. The rule totals at turns 1, 10 and 50 rise from 1120 to
1121 (`ProcessYield` 8 → 9) and nothing else moves: the engine-state checksums
(`a7518c6d / d3c8debf / a12b897c`), the random-call counts and the DTO hashes
are unchanged, so play is as it was: that says little about the new rules,
which decide something only once a Wonder has been lost or an old save is
loaded. `client-transcript.json` passes
unchanged and is not re-recorded. The rules are played through the full plugin
set, a save and a load by `tests/engine/lostWonders.ts`.

## Accepted change: rule counts, a paid-for build that waits is said (#970)

core-city-build 0.1.22 adds `CityBuild#heldFor(item)`, the ids of the `Hold`
rules that would hold a city's build of any item as the city is now, and the
`BuildingHeld` rule type, processed each time `check()` declines to complete a
paid-for build because it is held. civ1-city 0.1.11 turns it into the
`city:building-held` engine event (`civ1-city:city/building-held/emit`), and
civ1-enhanced 0.1.6 takes the new core-city-build. The rule totals at turns 1,
10 and 50 rise from 1121 to 1122 (`BuildingHeld` 0 → 1) and nothing else moves:
the engine-state checksums (`a7518c6d / d3c8debf / a12b897c`), the random-call
counts and the DTO hashes are unchanged. In its 50 turns this game holds no
paid-for build, so the new rule never fires; it is played through the full
plugin set by `tests/engine/heldBuild.ts`. `client-transcript.json` passes
unchanged and is not re-recorded.

## Accepted change: the build list says what would hold each item (#970)

Each item a city's build list offers (the worker's answer to `cityBuildAvailable`)
now carries `held`, the ids `CityBuild#heldFor` gives for it: the rules that would
hold the city's build of it as the city is now. `baseline.json` doesn't move: the
list isn't part of any entity's DTO. In `client-transcript.json` only the two
`cityBuildAvailable` answers change, ten rows between them, each a size-1 city's,
whose Settlers carry `["civ1-enhanced:city/hold/settlers-until-size-two"]` and the
other eight `[]`. With `held` taken back out of every `BuildItem` in the
transcript, all 263 messages, every channel hash and the sequence hash match the
previous fixture.

## Accepted change: every city build sends what would hold its queue (#970)

The worker's own `queueHeld` AdditionalData on `CityBuild` (in
`packages/worker-client/AdditionalData/`) adds, to every city build it sends, the
ids `CityBuild#heldFor` gives for each queued item, by its place in the queue.
`baseline.json` doesn't move: the conformance game is played by computer players
alone and never loads the worker's AdditionalData, so its DTOs are what they were
(checksums `a7518c6d / d3c8debf / a12b897c`, the DTO hashes and the random-call
counts unchanged). In `client-transcript.json` 33 of the 263 messages change (31
`gameDataPatch`es, the one `gameNotification` and the one `investigateCity`
answer, each carrying a city's build, as for `held` in #959): each of the 40
builds sent gains `"queueHeld":[]`, nothing being queued in that game. With
`queueHeld` taken back out of every `CityBuild` in the transcript, all 263
messages, every channel hash and the sequence hash match the previous fixture,
so no id moved: `heldFor` makes no `DataObject`.

## Accepted change: rule counts, an abandoned city and a destroyed city's ships (#969)

civ1-unit 0.1.28 adds `civ1-unit:city/building-complete/abandoned`, which emits
the `city:abandoned` engine event just before a size-1 city that has built
Settlers is removed (only with "Settlers wait for size 2" off), and civ1-city
0.1.12 adds `civ1-city:city/destroyed/destroy-ships-and-aircraft`, which
destroys the ships and aircraft standing in a city when it is destroyed. They
also keep a size-1 city that a Diplomat incites, home its defectors in it and
leave Settlers from a city removed beside a foreign one without a home, on
core-unit 0.1.30's `Unit#setCity(null)`. The rule totals at turns 1, 10 and 50
rise from 1122 to 1124 (`BuildingComplete` 10 → 11, `Destroyed` 20 → 21) and
nothing else moves: the engine-state checksums (`a7518c6d / d3c8debf /
a12b897c`), the random-call counts and the DTO hashes are unchanged. In its 50
turns no city is abandoned, incited or destroyed with ships in it, so neither
new rule fires; the abandoned city and the size-1 incite are played by
`tests/engine/abandonedCity.ts`. `client-transcript.json` passes unchanged and
is not re-recorded.

## Accepted change: rule counts, a famine's Settlers and a city that starves away (#969, #975)

civ1-city 0.1.13 loses one unit a starving city feeds (Settlers, in Civ1) only
once its food store runs out, in place of a citizen, and empties the store
either way, as v474.05 does: `civ1-city:city/food-exhausted/lose-food-supported-unit`
and `civ1-city:city/food-exhausted/empty-food-store` are new, the shrink rule
now applies only when no such unit is lost, and `city:food-storage-exhausted`
names the unit lost. A city short of food no longer has its units disbanded
(`Unsupported`) as soon as the turn's net food is negative. civ1-player 0.1.12
stops processing a city's yields once it has starved away, so a destroyed city
completes nothing that turn, and civ1-wonder 0.1.13 and civ1-score 0.1.1 count a
Wonder whose city was destroyed as lost. The rule totals at turns 1, 10 and 50
rise from 1124 to 1126 (`FoodExhausted` 2 → 4) and nothing else moves: the
engine-state checksums (`a7518c6d / d3c8debf / a12b897c`), the random-call
counts and the DTO hashes are unchanged. `client-transcript.json` passes
unchanged and is not re-recorded.

## Accepted change: rule counts, celebration growth and a captured city's status (#1010)

civ1-city-happiness 0.1.4 grows a celebrating city only as v474.05 does: under a
Republic or Democracy, from its second turn of celebration, with food to spare
after its Settlers are fed, and past size 10 only with an Aqueduct, leaving its
food store alone. The growth rule, already counted under `TurnStart`, now has an
id, `civ1-city-happiness:player/turn-start/celebration-growth`. No city
celebrates under Anarchy, and `civ1-city-happiness:city/captured/forget-status`
is new: a captured or incited city loses its celebration and disorder records.
The rule totals at turns 1, 10 and 50 rise from 1126 to 1127 (`Captured` 18 → 19)
and nothing else moves: the engine-state checksums (`a7518c6d / d3c8debf /
a12b897c`), the random-call counts and the DTO hashes are unchanged, so the
conformance game's 50 turns play as before. `client-transcript.json` passes
unchanged and is not re-recorded.

## Accepted change: rule counts, a converted square's special and yields (#1038)

civ1-world 0.1.11 fixes what follows a square when Settlers clear Forest, Jungle
or Swamp or plant Forest: the features the new terrain rolled as it was made are
taken off before the old terrain's special is carried over, so a square without
a special stays without one and a square with one keeps exactly one, and
Grassland made from Jungle or Swamp rolls its Shield once, at 50%. The new
`civ1-world:terrain-changed/clear-yield-cache` rule makes the square work out
its yields again after any terrain change. The rule totals at turns 1, 10 and 50
rise from 1165 to 1166 (`TerrainChanged` 3 → 4) and nothing else moves: the
engine-state checksums (`a7518c6d / d3c8debf / a12b897c`), the random-call
counts and the DTO hashes are unchanged, as no terrain is converted in this
game's 50 turns. Longer games do change: of seeds 1–8 and 41–48, all 16 are
unchanged at turn 150, and at turn 300 seeds 43 and 44 move. Each has one
conversion in 300 turns, a Forest without a special cleared to Plains that used
to keep the Horse the new Plains rolled: in turn 286 in seed 43, whose state
first differs at turn 289, and in turn 204 in seed 44, first differing at turn 232. Before those turns every turn's checksum is identical. The other 14 games
convert no terrain in 300 turns. `client-transcript.json`
passes unchanged and is not re-recorded.

## Accepted change: rule counts, which revolution the ruleset plays

base-government-change 0.1.1 adds the `RevolutionTerms` rule: which handler key
and interim government a ruleset's revolutions use, so a computer player can
start and finish a revolution as the loaded ruleset does rather than through
civ1-government directly (in Civ2 they started Civ1's revolution and stayed in
Anarchy for good). civ1-government 0.1.5 registers
`civ1-government:player/revolution-terms`, naming its own key and Anarchy, and
simple-ai-client 0.1.30 revolts through it. The rule totals at turns 1, 10 and
50 rise from 1166 to 1167 (`RevolutionTerms` 0 → 1) and nothing else moves: the
engine-state checksums (`a7518c6d / d3c8debf / a12b897c`), the random-call
counts and the DTO hashes are unchanged, and the 16 seeds (1–8, 41–48) are
identical at turns 150 and 300. `client-transcript.json` passes unchanged and is
not re-recorded.

## Accepted change: starting advances are saved, and how advances are counted is a rule (#973)

core-science 0.1.10 keeps the advances each player started with
(`PlayerResearch#startingAdvances()`, saved as the `_starting` field), and adds
the `AdvanceCount` rule. civ1-science 0.1.12 registers v474.05's count of only
the advances gained in play (`tech_count`), and civ1-enhanced 0.1.11's
`starting-advances-count` set, on to start with, takes its place with every
advance known, as before. So the rule totals at turns 1, 10 and 50 rise from
1178 to 1180 (`AdvanceCount` 0 → 2), and the state gains one field for each
`PlayerResearch` (9734 → 9738, 9822 → 9826, 10036 → 10041: four players, then
five), which moves the checksums (`a7518c6d / d3c8debf / a12b897c` →
`99a58e61 / e7ec61bb / 781cb858`) and state hashes.

Play is unchanged. With `_starting` left out of `stateDigest`, all three
checksums are main's, and nothing else differs: the DTO hashes, the random-call
counts and the registries are as before. The conformance game plays with
civ1-enhanced, so it counts every advance; v474.05's count (the set off) is
tested in civ1-science, civ1-power, civ1-city-improvement and civ1-enhanced
themselves, and `tests/engine/respawn.ts` checks that a civilization coming back
starts with what it inherits (base-game-end 0.1.2, through civ1-game-end
0.1.6). `client-transcript.json` passes unchanged and is not re-recorded.

## Accepted change: rule counts, a defeat announced once and a Civ1 pillage target (#1000, #1061)

civ1-city 0.1.22 drops its own `unit/defeated/emit`, because civ1-unit's
`unit/defeated/emit-and-destroy` already raises `unit:defeated` (`Defeated`
14 → 13). civ1-unit 0.1.45 registers `civ1-unit:unit/pillage-target`, v474.05's
pillage order (`PillageTarget` 0 → 1). The rule totals at turns 1, 10 and 50
stay at 1180.

The checksums, state counts, DTO hashes and random-call counts are unchanged:
in these 50 turns no defender is beaten in a city of size 1, nothing is
pillaged, and no unit is lost twice, so the fixes for #1000 (civ1-unit 0.1.44,
civ1-city 0.1.22, base-city-lifecycle 0.1.3), #1061, #1018 (civ1-government
0.1.6) and #956 (civ1-score 0.1.2) don't show here. They are tested in those
packages. `client-transcript.json` passes unchanged and is not re-recorded.

## Accepted change: rule counts, a dropped build's event, a captured city's disorder, cargo at sea and a city's irrigation (#978, #1014, #1031, #1029)

The rule totals at turns 1, 10 and 50 rise from 1180 to 1184:

- civ1-city 0.1.23 registers `city/building-cancelled/emit`, which raises the new `city:building-cancelled` (core-city-build 0.1.24, base-city-lifecycle 0.1.4) (`BuildingCancelled` 1 → 2).
- civ1-city-happiness 0.1.9 records the disorder of a city the human captures below a Republic (`Captured` 19 → 20), holds it until the city's next production (`CivilDisorder` 1 → 2) and then settles it (`ProcessYield` 9 → 10).

The checksums, state counts, DTO hashes and random-call counts are unchanged: in these 50 turns the human captures no city, no build is dropped, no land unit is carried at sea (civ1-unit 0.1.46, #1031), and no city is founded on terrain that can't be irrigated (civ1-city 0.1.24, #1029). They are tested in those packages and, for the dropped build, in `tests/engine/obsoleteBuilds.ts`. `client-transcript.json` passes unchanged and is not re-recorded.

## Accepted change: rule counts, the barbarians' activity (#1008)

civ1-barbarians reads the barbarians' numbers through an `Activity` rule, and
registers none itself. civ1-enhanced's `barbarian-activity` set, off to start
with, registers the rule that answers it with the level chosen and one
`BarbarianActivityLevel` rule for each of the five choices. So the rule totals
at turns 1, 10 and 50 rise from 1184 to 1190 (`Activity` 0 → 1,
`BarbarianActivityLevel` 0 → 5), and nothing else in the fixture changes.

The checksums (`99a58e61 / e7ec61bb / 781cb858`), state counts, DTO hashes and
random-call counts are unchanged. So are the 16 seeds (1–8, 41–48) at 150
turns, with the set off and with it switched on at Active, v474.05's numbers.

## Accepted change: rule counts, railroads and cities (#1029)

civ1-unit 0.1.47 follows v474.05: Settlers build no Railroad on a city's square,
and a land unit moves for nothing from a square with a Railroad and a Road to
one with a Road. The refusal is a new `BuildOnCitySquare` rule. civ1-enhanced
0.1.13's `railroads-in-cities` set, on to start with, supersedes both of
civ1-unit's rules with today's: a city may have a Railroad, and a unit moves
for nothing only between two Railroads. So the rule totals at turns 1, 10 and
50 rise from 1190 to 1193 (`BuildOnCitySquare` 0 → 2, `MovementCost` 18 → 19),
and nothing else in the fixture changes.

The checksums (`99a58e61 / e7ec61bb / 781cb858`), state counts, DTO hashes and
random-call counts are unchanged, as the set is on. No one knows Railroad by
turn 50, so these turns can't show the railroad's movement: the set's movement
rule has the criteria of civ1-unit 0.1.46's exactly (a land unit's move, a
Railroad on both squares, no cost). With the set off (`--set civ1`), 8 seeds
played to turn 500 end clean, with up to 348 Railroads a game and none built on
a city's square.

## Accepted change: DTO bytes, walled cities (#688)

Civ1's worker rules now send whether each city is walled (`walled`, City Walls,
as v474.05 draws them on the map), on your own cities and on the stand-ins of
rivals' cities. The DTO the harness serialises carries the new field: its bytes
at turn 10 rise from 412288 to 412468, and at turn 50 from 10968102 to
10969827, and its hashes change with them. The client transcript's messages
change the same way, with as many messages as before.

The checksums (`99a58e61 / e7ec61bb / 781cb858`), state counts, rule totals and
random-call counts are unchanged: nothing in the engine changes.

## Accepted change: the world records which generator made it (#175)

core-world 0.1.25 saves which generator made the world (`World._generatorId`,
from core-world-generator 0.1.9's `Generator#id()`: `'earth'` for the Earth,
`null` here). Nothing else changed. `state.fields` rises by one at every
checkpoint (9,738 → 9,739, 9,826 → 9,827, 10,041 → 10,042), so `state.hash`
moves, and the three checksums move with it (`99a58e61 / e7ec61bb / 781cb858`
→ `3fa76a42 / 5c342a72 / e8cd02b7`). The DTO, rule totals, registries and
random-call counts are unchanged: the field isn't sent to the client. Run again
with `_generatorId` made transient, the result is byte-identical to the
previous `baseline.json`.

## Accepted change: DTO bytes, each player's age (D9)

The worker rules now send each player's age (`era`, which the 3D map will draw
their cities in): on your own player, and on the stand-ins of rivals. Civ1's is
the latest of civ1-enhanced's research tiers the player knows an advance of,
folded into six eras; Civ2's is its citizens' row. The DTO the harness
serialises carries the new field: its bytes at turn 1 rise from 140771 to
140907, at turn 10 from 412468 to 412672, and at turn 50 from 10969827 to
10971459, and its hashes change with them. The client transcript's messages
change the same way, with as many messages as before: with the 63 `era` values
taken out, it is the same as before. Nobody gains an advance in its 20 turns,
so no square is sent again for one.

The checksums (`3fa76a42 / 5c342a72 / e8cd02b7`), state counts, rule totals and
random-call counts are unchanged: nothing in the engine changes.

## Accepted change: the Wonders of the sea need a coastal city (#847)

civ1-enhanced's new `coastal-wonders` set, on to start with, adds four `Build`
rules (rule totals 1198 → 1202, `Build` 107 → 111 at every checkpoint), one each
refusing the Colossus, the Lighthouse, Magellan's Expedition and Darwin's Voyage
to a city that isn't on the coast. Play doesn't change: every city chooses what it
chose before. But an inland
city's list of what it can build now holds fewer items, and each of those takes
an id, so the entities made after them are numbered differently. The turn 1
checksum holds (`3fa76a42`); turns 10 and 50 move (`5c342a72 / e8cd02b7` →
`64f1d95e / 0add7c7c`), with the state hashes and the DTO's object counts, bytes
and hashes (turn 10: 2342 → 2336 objects, 412672 → 411667 bytes; turn 50:
62493 → 62439, 10971459 → 10962156). The state's entity and field counts and the
random-call counts are unchanged. Run again with the rules' coast check made to
pass, only the rule totals differ from the previous `baseline.json`.

## Accepted change: the research sets start on (#1597)

civ1-enhanced's fixed research costs, ages and research cost by age are now on
to start with. The rule totals don't move, as they count every rule registered,
on or off. But research costs change: each advance costs what its tier says
rather than what the advances known say, without the human player's floor of
11 − advances, and in the Ancient age research cost by age halves the rate
where the original's is ×1 before AD. So research goes another way, and play
follows it. The ages
themselves only add fields to the DTO and `age-reached` events.

The turn 1 and turn 10 checksums hold (`3fa76a42 / 64f1d95e`), and at turn 10
only the DTO's hash moves (`87977085` → `5cf7e56d`; objects and bytes
unchanged), from the costs and ages it carries. By turn 50 play has parted:
the barbarians (`Player-5`) haven't appeared, so there are four players rather
than five, and the checksum moves (`0add7c7c` → `6b7fc403`), with the state
(2512 → 2502 entities, 10042 → 10005 fields), the DTO (62439 → 59907 objects,
10962156 → 10573634 bytes), the registries, the units and cities, and the
random calls (8902 → 8771).

The client transcript (`client-transcript.json`) changes too, with 305 messages
as before. The game data and many of the per-turn patches (turn, year, players,
their research and some of their squares) carry the new costs and ages. Near
the end of its 20 turns Diplomat-3's moves come in another order: one of its
map events drops out, and one more patch is sent (121 rather than 120).

## Accepted change: the Nuclear Plant's meltdown (#1280), and City Walls keep a city's size (#1279)

civ1-city-improvement adds one `ProcessYield` rule, the Nuclear Plant's meltdown
(rule totals 1202 → 1203, `ProcessYield` 10 → 11, at every checkpoint). It runs
only for the human's cities, and the conformance game has none, so nothing it
does shows. civ1-city's defender-loss rule gains three conditions (City Walls,
an attacker at sea, the human's city at Chieftain) but is still one rule, and no
city in the 50 turns meets one of them when its defender loses. The checksums
(`3fa76a42 / 64f1d95e / 6b7fc403`), state, DTO and random-call counts are
unchanged.

## Accepted change: spare shields, captures, terrain changes and pillage (#1065, #1004, #1112, #1113, #1109)

Three rules join the game, at every checkpoint (rule totals 1203 → 1206):

- civ1-city's `BuildOverflow` (0 → 1): a computer player's city keeps the shields
  left over once it completes a unit or an improvement, as v474.05 (#1065);
- civ1-city's plunder (`Captured` 20 → 21): a captured city's loser gives up the
  city's share of its gold (#1004);
- civ1-world's terrain-change rule (`TerrainChanged` 4 → 5): Settlers changing a
  square's terrain take off its Irrigation and Mine (#1112).

civ1-city-improvement's capture rule now loses what v474.05 loses (#1004), and
civ1-unit refuses Pillage on a city's square (#1113) and wakes a unit asleep
aboard when it disembarks (#1109). These change no rule count.

The checksums (`3fa76a42 / 64f1d95e / 6b7fc403`), state counts and random-call
counts are unchanged. The DTO is not, from turn 10 (2336 → 2335 objects,
411667 → 411494 bytes; at turn 50 59907 → 59803 objects, 10573634 → 10555375
bytes): the computer players' cities carry their spare shields into their next
builds, so their production and what they hold differ.

The 80 seeds (1–40, 41–80) at 150 turns play cleanly before and after (`npm run
soak`, 80 of 80 each). Per seed, the computer players together build a few more
units (+0.4 and +3.1 a game, |t| < 2) and Wonders (+0.33 and 0), and lose fewer
cities to the barbarians (−1.1 and −0.5), with their spare shields carried over.

## Accepted change: the Courthouse, a Mine under a new city, and attacks from ships (#1278, #1350, #1606)

civ1-city-improvement's Courthouse moves from a `YieldModifier` to a `Yield` rule (`Yield` 189 → 190,
`YieldModifier` 25 → 24, at every checkpoint; the rule total is unchanged): it halves corruption before
civ1-trade-rate splits the trade, as v474.05, so the trade it saves goes into luxuries, taxes and science (#1278).

civ1-city's rule that took a Fortress off a new city's square takes a Mine too (#1350), and civ1-unit refuses an
attack by a land unit aboard a ship (#1606). These change no rule count.

The checksums (`3fa76a42 / 64f1d95e / 6b7fc403`), state, DTO and random-call counts are unchanged: no city in the
50 turns has a Courthouse, is founded on a Mine, or is attacked from a ship.

## Accepted change: corruption, ships and treaty partners, railroads by hand, a new city's square, and Diplomats (#1617, #1619, #1134, #1135, #972)

- **New rules (1206 → 1210 at every checkpoint):** two `FreeRailroadMove`, civ1-unit's by-hand rule and civ1-enhanced's "Railroads for everyone", which supersedes it (#1134). One `Created`: civ1-unit stops work a new city's square may not have (#1135). One `TechnologyStolen`: civ1-unit reports a theft that finds nothing (#972).
- **The game itself changes from turn 10:** corruption uses v474.05's divisors and the 32-square cap, and the trade split rounds as v474.05 (#1617). That moves every city's trade, and so the checksums (`3fa76a42 / ce1d4375 / 7e91fe4f`), the state and the DTO. The turn-1 checksum is unchanged.
- **Random calls by turn 50:** 8771 → 8756, as the changed trade sends the game down another path. The ship captures (#1619) and the Diplomats' changes (#972) aren't separated out here: the soak covers them.

## Accepted change: special resources by position, and the world's seed (#1307)

- **New rules (1210 → 1212 at every checkpoint):** one `Built`, civ1-world laying each square's special resource and
  Grassland or River shield by its position, as v474.05. One `TerrainChanged`, civ1-world laying them again when a
  square's terrain changes. civ1-enhanced's "Special resources at random" is on to start with. It supersedes both and
  keeps today's random rolls, which still run as each terrain is made, so play doesn't change.
- **One field more (9739 → 9740, and likewise at turns 10 and 50):** core-world's `World` saves its seed, `null` until a
  rule asks for it, which none does with the set on. That alone moves the checksums (`35706cc2 / 2ce99f8b / 0e36833e`)
  and the state hashes. With the field taken out of the run by hand, every checksum and state hash matched the old
  fixture, so no roll was added or moved. The DTO and the random-call counts are unchanged.

## Accepted change: huts by position, and v474.05's four hut outcomes (#1630, #655)

- **New rules (1212 → 1217 at every checkpoint):** one `Built`, civ1-goody-hut putting a hut on each land square that
  v474.05's pattern picks from the world's seed, and four `Action`s, v474.05's four slots with their fallbacks.
  civ1-enhanced's "Huts are placed at random" and "A hut gives any of its outcomes, each as likely" are on to start with.
  They supersede those rules and keep today's placement and odds, which civ1-goody-hut no longer registers itself, so
  play doesn't change. Today's random placement still runs at its old place among the `Built` rules, as the unchanged
  checksums show.
- **Mercenaries are homed** in the nearest city when it's their player's own, as v474.05 homes every unit it makes.
  This applies with either set. No hut gave mercenaries near a city in this game, so nothing else moved: the checksums,
  state hashes, DTO and random-call counts are all as they were.

## Accepted change: v474.05's start squares, and huts scattered by barbarians and aircraft (#289, #1638)

- **Start squares move.** civ1-world now picks each civilization's start as v474.05 does: land worth 12 or more by
  `score_sites`, 10 squares from the others, on a continent with room, never on a hut and away from the edges of the
  map, relaxing step by step. Every civilization starts somewhere else, so the cities, units, checksums and state and
  DTO hashes move from turn 1. The random-call count at turn 1 is unchanged (8600), as the picker still rolls once per
  civilization. It moves at turns 10 and 50 (8643 → 8630, 8756 → 8867), as play differs from the new starts.
- **New rule (1217 → 1218 at every checkpoint):** one `Moved`, civ1-goody-hut scattering a hut that a barbarian or an
  aircraft enters, with nothing given. Every hut `Action` also needs a unit that opens huts, which changes no count.
- **A hut's tribe** settles only on a site worth 13 or more by `score_sites`, otherwise it gives gold. Civ1 Enhanced's
  "A hut gives any of its outcomes" is on in this game, so its own check still applies and this doesn't show here.

## Accepted change: barbarians and the difficulty levels fight as in v474.05 (#170, #174)

- **New rules (1228 → 1231 at every checkpoint):** a `Strength` rule from civ1-barbarians (its multipliers against
  people, computer players, a last city and a Palace), an `AttackRolls` rule from civ1-barbarians (two rolls against a
  city), and a `BattleStrength` rule from civ1-unit (Chieftain's and Warlord's handicaps, which never apply at King).
- **Turn 50 moves.** This game is King with all computer players, and barbarians from huts are about by turn 50. They
  now attack computer players at half strength, so their battles end differently and play differs from there. At turn
  50 the checksum moves (`fc68c6d8` → `c817efd1`), with the state and DTO hashes, the units (28 → 25), a city changing
  hands, and the random-call count (8867 → 8811). The DTO is also much smaller (82300 → 45404 objects). Turns 1 and 10
  are unchanged: checksums, hashes and random-call counts alike.

## Accepted change: research and Barracks by difficulty level (#174)

- **New rules (1231 → 1233 at every checkpoint):** a `Withheld` rule from civ1-science (on Chieftain, half of a computer
  player's advances that a person lacks are withheld) and an `Offered` rule from civ1-science (from Warlord up, a
  person's research menu leaves some advances out). civ1-science's rule that adds a city's research now has an id and
  doubles a person's research on Chieftain, and civ1-city-improvement's Barracks `Cost` adds a person's upkeep from
  Prince. Neither changes a count.
- **The DTO grows** (turn 1 144977 → 148305 bytes, turn 10 446707 → 452213, turn 50 7888896 → 7912368), and its hashes
  move, because every player's research now sends `offered` alongside `available`. This game is King with only
  computer players, so none of the new rules applies. The checksums, state hashes and random-call counts are unchanged
  at every checkpoint.
- **The client transcript** is recorded again: research sends `offered`, and Civ1's cities and research send
  `extraResearch` and `extraResearchFor` (what the research estimates add on Chieftain). Both are empty at King, so they
  add nothing to the conformance DTO.

## Accepted change: the last rules by difficulty level (#174)

- **New rules (1233 → 1239 at every checkpoint):** two `Start` rules (civ1-wonder's, which gives the computer players
  their Wonders, and civ1-enhanced's, which holds its set in force), a `Build` rule from civ1-wonder (a computer
  player builds no Wonder while a person plays), a `KnowsCity` rule from simple-ai-client (the computer players come to
  know a person's unseen cities) and two `SettlesHere` rules (a computer player's Settlers settling up against a
  person's city: simple-ai-client's, and the one civ1-enhanced registers in its place).
- Nothing else moves. This game has only computer players, and each of these rules asks for a person: the checksums,
  state hashes, DTO sizes and random-call counts are unchanged at every checkpoint, and the client transcript is as it
  was.

## Accepted change: who pays upkeep (#1670)

- **New rules (1255 → 1257 at every checkpoint):** two `PaysUpkeep` rules, a new type: civ1-city-improvement's (the
  person playing pays) and civ1-enhanced's (everyone pays, under its set, which starts on).
- Nothing else moves. With the set on, every player pays upkeep as before: the checksums, state hashes, DTO sizes and
  random-call counts are unchanged at every checkpoint.

## Accepted change: cities that add no research say so (#1680)

- **Turn 50's checksum, state hash and DTO, and turn 10's DTO hash, move; play does not.** rules-civ1's new
  `addsNoResearch` asks each city for its yields while the turn-10 DTO is built, and those yields take ids, so entities
  created after it are numbered differently (as with #31's sale values and #965). The turn-50 DTO is 12 bytes longer
  for the longer ids.
- Random-call counts, entity and field counts and rule counts are unchanged at every checkpoint, and turn 1 and turn 10's
  checksums and state hashes are as they were.

## Accepted change: computer players know where each other's cities are (#1687)

- **New rule (1257 → 1258 at every checkpoint):** a second `KnowsCity` rule, simple-ai-client's
  `simple-ai-client:player/knows-city/computer-players`.
- **Turn 1 is otherwise as it was** (checksum `fffab976`, state, 8600 random calls).
- **Turn 10: the checksum (`ad1fdaf7` → `b1745cfa`), state hash and DTO hash move; nothing counted does.** Entity,
  field and DTO sizes, random calls (8630) and the unit and city listings are the same: the computer players have
  each other's unseen cities on their boards, and haven't yet acted differently for it.
- **Turn 50: play has moved** (checksum `4147fb6e` → `c21a0a31`). Random calls 8811 → 8836, units 25 → 28, tile
  improvements 13 → 10, fields 10046 → 10070, and different units stand in different places: the computer players
  build attackers and march sooner.
- The client transcript first differs around turn 13 of its 20, and is one message longer (341).

## Accepted change: the original's start handicap, and random starting advances as a rule set (#1646)

- **New rule (1258 → 1259 at every checkpoint):** civ1-player's `Seated` rule,
  `civ1-player:players/seated/start-handicap`. The conformance game is played with the Enhanced rules as they start,
  where `civ1-enhanced:random-starting-advances` supersedes it, so it never runs here.
- **Nothing else moves:** every checksum, state hash, DTO hash, count and random-call count is as it was. The random
  starting advances are the same rule under the same id, now registered by civ1-enhanced rather than civ1-science, and
  run at a low priority, after a player's other `Added` rules: none of those draws a random number, so the draws come
  in the same order. `client-transcript.json` passes unchanged and is not re-recorded.
- The handicap itself is tested in civ1-player and, through a whole game start under each rule set, in
  `tests/engine/startHandicap.ts`.

## Accepted change: a city's builds as rules, and every enhanced rule on as a game starts (#1813, #1814)

- **New rules (1274 → 1276 at every checkpoint):** civ1-enhanced's `city/created/no-first-build` (a `Created` rule)
  and `city/building-complete/no-repeat` (a `BuildingComplete` rule), the enhanced sides of civ1-unit's first-build
  defender and repeated unit. Only a person's cities use them, and the conformance game has none, so neither changes
  what is built.
- **A new field:** core-city-build 0.1.25 adds `locked` (#1815) to each city's build, which adds fields to every
  checkpoint after turn 1 (9837 → 9841 at turn 10, 10070 → 10075 at turn 50) and moves its state and DTO hashes and
  checksums. Turn 1, before any city exists, is unchanged, and so are the random-call counts.
- **The enhanced rules that now start on** (the Hydro Plant site, SDI Defense sparing its city, defectors staying
  veteran, the Barbarians' activity) are not seen by turn 50 of this game.
- `client-transcript.json` is re-recorded: the human's first city now starts on Warriors rather than asking, so the
  script answers one city-build question fewer (333 messages, from 342).

## Accepted change: one `Lost` rule for each city a player loses (#627)

- **Rules (1287 → 1286 at every checkpoint):** core-city 0.1.27 adds `Lost`, processed once for each city a player
  loses. civ1-player's and simple-ai-client's captured and destroyed pairs become one `Lost` rule each, civ1-city
  adds `city/lost/emit`, and civ1-city's `city/destroyed/destroy-ships-and-aircraft` becomes the Low
  `city/lost/destroy-ships-and-aircraft`: `Captured` 23 → 21, `Destroyed` 21 → 18, `Lost` 2 → 6.
- **Nothing else moves:** every checksum, state hash, DTO hash, count and random-call count is as it was. No city
  is lost in the first 50 turns of the conformance game. `client-transcript.json` passes unchanged and isn't
  re-recorded.

## Accepted change: one event for each change of a civilization's capital (#460)

- **Rules (1286 → 1288 at every checkpoint):** civ1-city-improvement 0.1.21 adds
  `city-improvement/destroyed/palace-changed` (core-city-improvement 0.1.9's improvement `Destroyed` rule, counted
  with core-city's `Destroyed` by class name) and `city/lost/palace-changed`, from base-city-improvement-rules 0.1.1's
  `capitalChanged`: `Destroyed` 18 → 19, `Lost` 6 → 7. The move-capital rule now emits `palace:changed` too, in place.
- **Nothing else moves:** every checksum, state hash, DTO hash, count and random-call count is as it was. Each
  player's first Palace now raises `palace:changed`, which only sends cities, and the patches aren't in the
  checksums. `client-transcript.json` passes unchanged and isn't re-recorded.

## Accepted change: a person's routes go only by what they have discovered (#396)

- **Rules (1296 → 1297 at every checkpoint):** simple-world-path 0.1.5 adds `RouteKnowledge`, with one rule,
  `simple-world-path:route-knowledge/discovered`, for players with a person's client.
- **Nothing else moves:** every checksum, state hash, DTO hash, count and random-call count is as it was. Every seat
  here is a computer player, whose routes still know the whole map, and a search asks the rule once, so their play is
  unchanged.

## Accepted change: Civ1's build items in the original game's order (#1968)

- **What moves:** the turn-10 and turn-50 checksums, and the state and DTO hashes at both. civ1-unit 0.1.62,
  civ1-city-improvement 0.1.22, civ1-wonder 0.1.20 and civ1-spaceship 0.1.8 register their build items in the
  original's order rather than alphabetically, so each city's `BuildItem`s and `BuildCost`s are made in another order
  and take other ids.
- **The game is the same:** simple-ai-client 0.1.54 breaks a tie between build items by name, as the old order did. I
  compared turn-50 dumps of the two: every object other than the build items is identical, each city has the same
  items to choose from, and each is building the same item at the same cost. The counts, rules and random calls are as
  they were, and so is the DTO's size.
- `client-transcript.json` is re-recorded: the build lists it records (`cityBuildAvailable`) come in the new order,
  and three of its game data patches carry the new ids.

## Accepted change: same-named rule classes are counted apart (#1111)

- **What moves:** only `rules.byType`. Classes from different packages that share a name (several `Yield`s, `Created`s,
  `Cost`s, core-city's and core-unit's `Transferred`) are each counted on their own: the first registered under its
  name keeps it, the others are `<name> #2`, `#3`, in the order they first appear.
- **Nothing else moves:** the counts are outside the checksum, so every checksum, state hash, DTO hash, total and
  random-call count is as it was (`43e80fad` and `58688990` at turns 10 and 50).

## Accepted change: the Civilization talks put deals (#2133)

- **Rules (1305 → 1324 at every checkpoint):** core-deal and the four base-deal-term-\* packages the talks use add 19:
  `TermCarriedOut` 5, `TermInRules` 4, and 3 each of `TermChoices`, `TermOrder` and `TermValid`, and `TermPicked` 1.
- **Nothing else moves:** every checksum, state hash, DTO hash, count and random-call count is as it was.
- `client-transcript.json` is re-recorded: eight of its messages show a proposal, which now has `about`, `deal`,
  `manner` and `settled`, and the deal itself. With those taken out again, the first to change hashes as it did before.

## Accepted change: what a treasury gains each turn, as the rules count it (#2280)

- **Rules (1333 → 1334 at every checkpoint):** civ1-treasury's `Income` (`treasury/income/cities`, core-treasury 0.1.11).
- **The DTO grows:** each treasury carries its `income`, the parts of what it gains each turn.
- **What else moves:** turn 50's checksum and state hash. Working out `income` for the turn-10 DTO reads the cities'
  yields, and those yields take ids, so entities made after it are numbered differently, as with the sale values in
  #31. Play is the same: the random calls and the entity and field counts are as they were.
- `client-transcript.json` is re-recorded: the treasuries in it carry `income`, and a city's patch takes its player's
  treasury with it, as the cities of a capture do. The messages and their order are as they were.

## Accepted change: the twelve extra civilizations come from the Civilizations add-on (#2298)

- **The game is played as before:** civ1-enhanced ticks the add-on for a new game, and the run composes the set as a
  new game does (`plugins.compose`). The players, their civilizations, every state hash and checksum, the counts and
  the random calls are as they were.
- **The DTO moves by a few bytes:** the add-on registers its civilizations' attributes after Civ1's rules, where
  civ1-enhanced loaded the old package before them, so Civ1's civilizations' later attributes (`nationalTheme`,
  `buildingStyle`) take other ids. Only the DTO's bytes and hash change.
- `client-transcript.json` is re-recorded for the same reason: 68 of its 338 messages carry a civilization's
  attributes. With the `Attribute` ids taken out, every message is as it was.

## Accepted change: Civilization II's four join the Civilizations add-on (#2298)

- **The seats are drawn from 30 civilizations, not 26:** the add-on now brings the Carthaginians, Celts, Persians and
  Spanish to Civilization's rules too, so the seeded draw seats others. In `baseline.json` the Spanish (Philip II) and
  the Germans (Frederick the Great) play where the Chukchi and the French did, with their cities' names, and the
  states, DTOs and their hashes follow from that.
- **One more rule:** the add-on registers `CivilizationAllowed`, which keeps two civilizations whose Earth starts are
  too near off the same Earth map. The conformance game is played on a random map, where it allows everything, so the
  rule only adds one to the counts.
- `client-transcript.json` is re-recorded for the same reason: its rival is now the Greeks, not the Germans, and the
  game that follows differs (331 messages, not 337).

## Accepted change: base-civilizations' 34 join the Civilizations add-on (#2298)

- **The seats are drawn from 64 civilizations, not 30:** the add-on now brings base-civilizations' 34 (the Afghans to
  the Yoruba), so the seeded draw seats others. In `baseline.json` the Russians (Stalin), English (Elizabeth I), Irish
  (Éamon de Valera) and Sioux (Sitting Bull) play where the English, Babylonians, Spanish and Germans did, with their
  cities' names, and the states, DTOs and their hashes follow from that.
- **City names move:** the new civilizations take the names they share with Civilization's spare names (Dublin,
  Prague, Lisbon…) out of the spares, and Sumer takes its cities from the Babylonian list, which gains 14 of its own.
- `client-transcript.json` is re-recorded for the same reason: its rival is now the Malians, not the Greeks (331
  messages, as before).

## Accepted change: computer players' costs follow the difficulty, and the lead from AD

- **Play doesn't change:** every checksum, state hash, count and random call is as it was, at turns 1, 10 and 50. The
  game is on King, where a computer player's food box is the same as a person's, it has no person to lead, and it ends
  in BC. `computerCosts` checks the costs themselves, on four levels, before and after AD.
- **Three more rules:** `civ1-difficulty:turn/start/rank-leader`, `civ1-difficulty:player/turn-start/city-costs` and
  `civ1-city:city/captured/set-growth-cost`.
- **The DTO's bytes and hash move at turn 50:** a grown or shrunk city's food box is now set by its cost rules, so the
  change recorded on its cost is named `setCost` where it was `city-grow` or `city-shrink`. Nothing else in it differs.
- `client-transcript.json` is re-recorded for the same reason: 11 of its 331 messages carry a food box's cost. With
  those names made one, every message is as it was.

## Accepted change: city states (#2299)

- **The game is played as before:** no seat is a city state's, so the players, every state hash and checksum, the
  counts and the random calls are as they were.
- **Seven more rules** in the counts: the City states add-on registers `base-city-limit`'s and `base-city-state`'s six as
  it loads, which change nothing for a player without a limit on its cities, and its own `CivilizationAllowed`, beside
  the Civilizations add-on's, which allows everything on a random map.
- **The DTO's hash moves,** and not its size: the add-on's eight civilizations, which only ever play as city states, have
  attributes too, and it loads before the Civilizations add-on, so attributes made after theirs take other ids.
- `client-transcript.json` is re-recorded for the same reason. The messages and their order are as they were.

## Accepted change: influence with city states (#2299)

- **The game is played as before:** no seat is a city state's, so the players, every state hash and checksum and the
  random calls are as they were.
- **36 more rules** in the counts: `base-city-state-influence`'s and the City states add-on's, for influence, gifts, what
  each type gives, and peace and war with city states. They change nothing for a player who has met none.
- **The DTO grows by 16 bytes a player:** each says which city states it has met, `"cityStates":[]` here.
- `client-transcript.json` is re-recorded for the same reason. The messages and their order are as they were.

## Accepted change: entering a city state's land (#2299)

- **The game is played as before:** no seat is a city state's, so the players, every state hash and checksum, the DTO
  and the random calls are as they were.
- **Five more rules** in the counts: the City states add-on's `MayEnterLand`, `OnLand` and `Moved`, and two more of its
  numbers, for what each turn on a city state's land costs and how low it takes influence. They change nothing for a
  player who has met none.

## Accepted change: military units on a city state's land (#2299)

- **The game is played as before:** no seat is a city state's, so the players, every state hash and checksum, the DTO
  and the random calls are as they were.
- **Two more rules** in the counts: the City states add-on's `Impassable`, which has computer players' military units go
  round a city state's land, and the `Priority` of the strategy that has them leave it.

## Accepted change: meeting a city state, its welcome gold, and religions (#2299)

- **The game is played as before:** no seat is a city state's, so the players, every state hash and checksum, the DTO
  and the random calls are as they were.
- **Four more rules** in the counts: the City states add-on's `VisibilityChanged` and `TurnStart`, by which seeing a city
  state's city or borders meets it, its `Present`, the gold it welcomes a player with, and its `FoundsReligions`.

## Accepted change: what computer players pay for gifts (#2299)

- **The game is played as before:** no seat is a city state's, so the players, every state hash and checksum, the DTO
  and the random calls are as they were.
- **One more rule** in the counts: `city-states-civ1:gift-price/difficulty`, a `GiftPrice`.

## Accepted change: tiles sent without `rubble` where there's none (#1671)

- **The game is played as before:** only what the client sends changes, so the conformance fixture is as it was.
- `client-transcript.json` is re-recorded: 90 of its 331 messages leave out `"rubble":null`, on 1,431 tiles the player
  knows. With it put back, every message and their order are as they were.
- **24 are still sent,** on the stand-ins for tiles the player hasn't discovered, where the engine's serialiser adds it.

## Accepted change: a world says whether it goes round (core-world 0.1.28, #2354)

- **Two fields more on every world, and no play changed:** a world keeps whether it goes round east to west and north
  to south (`wrapsX`, `wrapsY`), for worlds with edges. In `baseline.json` each checkpoint has two fields more (9740 to
  9742, 9841 to 9843, 10058 to 10060) and its checksum, state hash and DTO move, the DTO by the two values each world
  is sent with. Entity, object and registry counts are unchanged.
- `client-transcript.json` moves for the same reason: the first `gameData` carries the two values, so its hash and
  the transcript's do (331 messages, as before).

## Accepted change: the Wonder that shortens Anarchy is sent (#2439)

- **The game is played as before:** only what the client sends changes, so the conformance fixture is as it was.
- `client-transcript.json` is re-recorded: a player's government has `shorterAnarchy`, the Pyramids under Civ1's rules.
  Without it, every message and their order are as they were.

## Workers sharing a job added two rules (#1059)

`civ1-enhanced`'s "Settlers work together" set registers one `SharedJob` and one `SharedWork` rule, so `rules.total`
goes from 1383 to 1385 at each checkpoint. No checksum and no `dto` moved.

## Accepted change: computer players pay no upkeep by default (#1670)

`civ1-enhanced`'s `computer-players-pay-upkeep` set starts off, and this game has only computer players. Their cities no
longer have upkeep among the yields sent, so turn 10's and turn 50's `dto` are smaller. No checksum moved, and none could:
by turn 50 the only improvements they have are Palaces, which cost nothing to keep, so this game doesn't exercise the
gold it leaves them. The client transcript moves for the same reason: an investigated city has one upkeep yield fewer,
and ids after it move.

## Accepted change: fewer yields worked out in computer players' turns (#2493)

- **The game is played as before:** no checksum, state hash or count moved.
- **Ids move:** computer players work out fewer yields to reach the same decisions, and each `Yield` takes an id, so
  those made later have lower ones. Turn 50's `dto` hash and `client-transcript.json` move for that alone: with ids
  numbered in the order they appear, both are the same before and after, line for line.

## Accepted change: seven more rules for what a leader does (#2361)

`civ1-civilization` 0.1.9 registers `HomeGuard`, `LandCare`, `MarchCaution`, `OverseasReach`, `SeaAmbition` and
`WarStrain`, and a second `BuildWeight`, so each turn's rule count goes from 1385 to 1392. Nothing else moved: no checksum,
state hash or `dto`. This game's four leaders play its 50 turns the same with them, so it says nothing about what they do.

## Accepted change: nine more civilizations under More civilizations

The add-on is on in this game, and its civilizations go from 64 to 73. The same draws pick from a longer list, so the four
computer players are others (the Sioux, French, Ottomans and Brazilians, where they were the Russians, English, Irish and
Sioux), with other leaders and so other choices, and everything after follows from that: every checksum, state hash, `dto`
and the client transcript. No rule changed: each turn's rule count is as it was.
