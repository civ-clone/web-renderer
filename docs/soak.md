# Soak runs

`tools/soak.js` plays whole headless games of any plugin set, on any grid, with
either kind of player, several seeds at once, and fails if any game went wrong
(#1008). The conformance suite proves one game of the default set plays exactly
as before; a soak shows a set can play a game at all, start to finish, without
errors. It is how a new rule set (Civ2's, first) is shown to run before the
renderer offers it.

```sh
npm run soak -- --set civ1 --clients end-turn --games 8 --until-game-over
npm run soak -- --grid staggered-iso --games 8 --turns 150
npm run soak -- --set civ2 --clients end-turn --forbid-prefix civ1- --until-game-over
```

`npm run soak` regenerates `src/js/pluginSets.ts` first, as `test:conformance`
does. `node tools/soak.js --help` lists every option.

## Options

| Option                                                   | Default           |                                                                                                                                                                                                                                      |
| -------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--set <id>`                                             | the default set   | A set from `src/js/pluginSets.ts`, loaded as the worker loads it.                                                                                                                                                                    |
| `--add-ons <a,b,…>`                                      | those ticked      | The add-ons ticked, by id (`religion,culture`), or `none` for the set alone. Each game says how many of their rules ran, and which never did.                                                                                        |
| `--grid <topology>`                                      | `square`          | `square`, `staggered-iso` or `hex-odd-r`. The last two need an even `--height`.                                                                                                                                                      |
| `--clients <kind>`                                       | `simple-ai`       | `simple-ai`, civ.one's computer players, or `end-turn`, players that end every turn without doing anything, so the set's own rules play the game alone. Players spawned during the game, the barbarians included, get the same kind. |
| `--games <n>` / `--seeds <a,b,…>`                        | 4                 | Seeds 1 to n, or these.                                                                                                                                                                                                              |
| `--turns <n>`                                            | 50                | Play to turn n. With `--until-game-over`, the limit: 1000 unless given.                                                                                                                                                              |
| `--until-game-over`                                      |                   | Play until the game has a result (core-turn-based-game's `GameResultRegistry`). A game still going at the limit fails.                                                                                                               |
| `--forbid-prefix <p>`                                    |                   | The isolation probe: once the set has loaded, list every rule id starting with `p`, and fail the game, before it starts, if there are any. Repeatable.                                                                               |
| `--city-states <n>`                                      | none              | City states played beside the players (#2299). Needs the City states add-on, whose rules have nothing to do without any.                                                                                                             |
| `--players`, `--width`, `--height`, `--difficulty`       | 4, 60, 40, `King` | As the conformance game.                                                                                                                                                                                                             |
| `--jobs <n>`                                             | half the CPUs     | Games at once, each a process of its own.                                                                                                                                                                                            |
| `--people <n>`                                           | none              | The first n players are people to the rules, though computer players play them (#1133): Civ2 prices research against the leading person, and its space race answers one.                                                             |
| `--person-level <level>`, `--research-reference <level>` | none              | With `--people`: `median` or `leader`. See "The pace of research" below. Civ2 only.                                                                                                                                                  |
| `--without <id>`                                         | none              | Switches a rule set off before the game starts, as `civ2-enhanced:ages`, to see what it changes. Repeatable.                                                                                                                         |
| `--pace <file>`                                          |                   | Measure the pace of research, as below, adding each sample to the file as a line of JSON.                                                                                                                                            |
| `--pace-every <n>`                                       | 25                | Turns between samples. 1 follows an opening closely.                                                                                                                                                                                 |
| `--min-advances <n>`                                     |                   | Fail unless the players know n advances each, on average, at the end. Needs `--pace`.                                                                                                                                                |
| `--min-bulbs <n>`                                        |                   | Fail unless the players make n bulbs a turn each, on average since the last sample, at the end. Needs `--pace`.                                                                                                                      |
| `--grant-advances-at <n>`                                |                   | At turn n every player learns every advance and the one with the most citizens has the Apollo Program: a late game brought forward.                                                                                                  |
| `--save-at <n>`                                          |                   | Save each game as turn n starts, one file a seed in `--saves`.                                                                                                                                                                       |
| `--from-saves`                                           |                   | Play each seed on from its file in `--saves`, as below.                                                                                                                                                                              |
| `--saves <directory>`                                    |                   | Where the saved games are.                                                                                                                                                                                                           |
| `--checkpoint <n>`                                       |                   | Hash the whole game at turn n, kept in the JSON as `checksums`, to compare two runs. Repeatable.                                                                                                                                     |
| `--timeout <seconds>`                                    | 1800              | Per game.                                                                                                                                                                                                                            |
| `--allow-errors`                                         |                   | Don't fail a game for errors it logged and carried on from.                                                                                                                                                                          |
| `--json <file>`                                          |                   | Every game's report, as below.                                                                                                                                                                                                       |

## Proving a leader scale

`--scale <a,b,…>` (#2361) plays every seed twice for each scale named, by class name (`MilitarismScale`): once with
one player at -1 on it and once at 1, everything else the same. `--subject <n>` says which player, counted from 1 in
the order they're made (default 1). The same seed gives that player the same leader and start both times, so what
differs is the scale.

After the games it prints, for each scale, that player's counters at each end, the mean change from -1 to 1, and how
many standard errors that is from none (a paired t over the seeds). A change that would come about by chance less than
5% of the time, for that many seeds, is marked `*`, and less than 0.5% `**`. Twenty measures are compared, so a scale
that does nothing still shows a `*` about two times in three: `**`, or the same measure marked under both rule sets, is the
safer sign. With fewer than six seeds played at both ends nothing is marked and the scale is called too few to say.
The JSON report carries the same under `scales`, with each measure's `t` and its chance `p`; a `t` with no spread at
all is written `"Infinity"` or `"-Infinity"`.

`--subject` has to be one of the game's players, and a scale with no seed played cleanly at both ends fails the soak.
Each game's report says under `personality` where the player stands as the game has it (`stands`) and its turn among
the players (`order`).

A scale nobody stands on stops each game before it starts, as it does a seat in the setup.

## What it reports

One line per game, with the counts of what happened in it under it (below),
then the counts for all the games together, and `PASS` or `FAIL` and the wall
time:

```
seed 1     ok     retirement turn 421 (2020)    last turn 422  (2021 )  282.9   ms/turn  0   errors  119.4s
           governments (player turns): Despotism 896, Anarchy 19, Monarchy 466, Communism 13, Republic 290; changes 14, revolutions 7
           treaties: ceasefire 0, peace 11, alliance 3, war 14
           units built 713: air 0, naval 47, missile 0, nuclear 0, trade 92, agent 14
           space: Apollo 0, parts 0, launched 0, arrived 0
           barbarians: raids at sea 0, uprisings 0, from huts 0, landings 0, cities taken 0, ransoms 0, advances known 0
           civil wars 0, global warmings 0, meltdowns 0, respawns 0
```

- **The ending**: its route (`retirement` for the calendar's end or a player
  retiring, `conquest`, `spaceship`, `destroyed`), turn and year, or how the
  run stopped without one: `turns` (it reached `--turns`), `turn-limit` (it
  reached the limit while playing until game over) or `isolation`. The JSON
  keeps the result's own reason (`date`, `retired`, …) and its winner beside
  the route.
- **The last turn** started, and its year. The run stops as a turn starts, so
  the turns played are one fewer. A game that ends with nobody to keep playing
  carries on, so the last turn is the one after the ending.
- **Milliseconds per turn**, the mean over the turns played, the set's loading
  left out.
- **Errors**: everything written to `console.error`, which is where the engine
  and the AI report the failures they catch and carry on from. Any error fails
  the game unless `--allow-errors`. The JSON keeps the first five, and counts
  the AI's failed actions and action-limit hits besides.

A game also fails if its process exits with an error (the last lines of its
stderr are printed), produces no report or runs out of time.

The **counts** under each game's line (M2e) are summed over its players. The
JSON's `run.counters` has them per player (`players`, barbarians and
civilizations that came back included) and for the game (`game`).
`tests/engine/lib/counters.ts` counts them from the engine's events and
state, by mechanism, never by a rule set's name, so they mean the same under
any set:

| Count                                                                                                 | From                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `governmentTurns`                                                                                     | Each player's government, by class, at every turn's start.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `governmentChanges`, `revolutions`, `governmentCollapses`                                             | `player:government:changed` after the player's first turn, those into Anarchy, and `player:government:collapsed`.                                                                                                                                                                                                                                                                                                                                                                                             |
| `treaties`                                                                                            | Each ceasefire, peace, alliance and war declaration as it is made (the `InteractionRegistry`'s `register`, watched), for each of its players and once for the game. An alliance counts as an alliance only, though its class extends `Peace`, and so does the peace made with it in the same call, where there was none (`makeAlliance` makes peace first): a peace is counted only once the call that made it is over, unless an alliance between the same players came with it. A sham peace isn't counted. |
| `unitsBuilt`, `unitsBuiltByKind`                                                                      | Units a city finished (`city:building-complete`), and of those: `air` and `naval` by type; `missile`, a unit spent by its own attack (`SingleUse`: Civ2's Cruise Missile and Nuclear Missile, not Civ1's Nuclear); `nuclear`, a unit that detonates (`Detonates`, Civ1's Nuclear too); `trade` (`TradeMissions`) and `agent` (`DiplomaticMissions`). A unit can be of several kinds.                                                                                                                          |
| `apolloBuilt`, `wondersBuilt`                                                                         | `wonder:built`; Apollo by its class, `ApolloProgram`.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `improvementsBuilt`                                                                                   | `city-improvement:created`, for an improvement that is not a Wonder or the Palace: built, bought or given.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `battlesWon`, `unitsLost`                                                                             | `unit:defeated`: for the player whose unit won, and against the player whose unit it was.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `disorders`, `pollutions`                                                                             | `city:civil-disorder` and `city:polluted`, for the city's player.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `spaceshipParts`, `spaceshipArrivals`                                                                 | `player:spaceship:part-built`, `player:spaceship:landed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `spaceshipsLaunched`, `spaceshipsArrived`                                                             | The player's spaceships at the end: launched, and landed successfully.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `barbarianRaidsAtSea`, `barbarianUprisings`, `barbarianLandings`, `barbarianRansoms`, `barbarianHuts` | The `barbarians:*` events, and huts whose action was `Barbarians`.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `citiesTakenByBarbarians`                                                                             | `city:captured` by a barbarian player.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `advancesKnown`                                                                                       | The advances the player knows at the end (its `PlayerResearch`). The console sums the Barbarians', which should be 0, as v474.05's (#972).                                                                                                                                                                                                                                                                                                                                                                    |
| `civilWars`, `globalWarmings`, `nuclearMeltdowns`, `respawns`                                         | `player:civil-war`, `world:global-warming`, `city:nuclear-meltdown`, `player:respawned`.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `citiesFounded`, `citiesCaptured`, `citiesLost`                                                       | `city:created`, and `city:captured` for the player who took the city and the one who lost it, whoever they are and however it was taken (in battle, incited, or in a revolt), including a city the capture itself destroyed. A city handed over in a deal or lost to a civil war is counted on neither side, so these needn't add up to `cities`. In the JSON, and in the arena's table; not in the soak's console summary.                                                                                   |
| `cities`, `population`                                                                                | At the end: the cities the player holds that still stand, and the citizens in them. In the JSON and the arena's table, as above.                                                                                                                                                                                                                                                                                                                                                                              |
| `pollutedTiles`                                                                                       | At the end: the tiles around the player's cities that are still polluted, each once. A leader's Stewardship shows here, not in `pollutions`, as it changes how keenly pollution is cleaned up and not how much appears.                                                                                                                                                                                                                                                                                       |
| `improvedTiles`                                                                                       | At the end: the tiles around the player's cities that are irrigated, mined, farmed or otherwise put to use (not only roaded), each once, whoever did it, but none a city of its own stands on, which founding it irrigates for nothing. More cities reach more tiles, so read it beside `cities`. A leader's Stewardship shows here too, as it sets how many workers it keeps.                                                                                                                                                                        |
| `turnsAtWar`                                                                                          | The turns that started with the player at war with somebody still in the game: a war declared, with no treaty in force over it (base-diplomacy's `treatyLevel`). Undeclared fighting between players who have met with no peace, as Civilization's rules allow, isn't counted. A leader's Boldness changes how readily a war is declared or ended; how it guards its cities and whom it marches on show better in `unitsLost`.                                                                                |
| `attackerTurns`                                                                                       | The player's attackers (land units with more attack than defence) added up over each turn's start: the army it keeps. A leader's Army scale shows here, where `unitsBuilt` also counts what replaces losses.                                                                                                                                                                                                                                                                                                  |
| `attackersOutTurns`                                                                                   | Of those attackers, the ones not in a city of the player's own, added up the same way. A leader's War weariness shows in their share of `attackerTurns`; the count alone follows the size of its empire.                                                                                                                                                                                                                                                                                                      |
| `citiesOverseas`                                                                                      | At the end: the player's cities on another landmass than the first city it founded. In a game played on from a save, the first city is the first founded after the save. A leader's Seafaring shows here.                                                                                                                                                                                                                                                                                                     |
| `leader`, `traits`                                                                                    | The player's leader by class, and each of its traits as `Kind:Trait` by class (`Aggression:Friendly`), read from the `TraitRegistry` by the leader's class when asked, as the personality rules read them (#2361). In the JSON only: they say who played, and nothing sums them.                                                                                                                                                                                                                              |

Each event-driven count is one line of a table in `counters.ts`. Civil war
(#125) and global warming (#365) are in no rule set yet, so nothing emits
their events and they count 0; when the engine gains one, its event goes in
its line. The counts only listen and read, so a counted game plays as one that
isn't, and they are imported only once the set has loaded, so the conformance
run never has them.

## Playing on from a save

A change to the late game can be tried without playing the early one again: `--save-at 320 --saves <directory>` saves
every seed, and `--from-saves --saves <directory>` plays them on (#1133). A save doesn't hold what the computer players
remember, so a game played on isn't the one that carried on: compare it only with another played from the same save.
`--without` still switches a rule set off. The players, the map, the difficulty and the city states are the save's,
whatever the options say, and `--people` counts seats as the game started, so one lost since is still counted.

## The pace of research

`--pace` (#1133) shows how fast computer players learn, and why. It only
listens and reads, so a measured game plays as one that isn't; the self-test
compares the two.

```sh
# A few minutes: enough to compare two builds' openings.
npm run soak -- --set civ2 --grid staggered-iso --add-ons none --allow-errors \
  --seeds 1,2,3 --turns 150 --jobs 3 --pace /tmp/pace.jsonl
# To the end: when each game reached the space race, and whether it was won.
npm run soak -- --set civ2 --grid staggered-iso --add-ons none --allow-errors \
  --seeds 1,2,3,4 --until-game-over --timeout 7200 --jobs 2 --pace /tmp/pace.jsonl
# Whether the race can be won once research doesn't hold the players back.
npm run soak -- --set civ2 --grid staggered-iso --add-ons none --allow-errors \
  --seeds 1,2 --until-game-over --grant-advances-at 300 --pace /tmp/pace.jsonl
```

`npm run test:civ2-pace` (part of `npm test`) is the cheap check: one Civ2 game
to turn 200, which fails if the players make fewer than 25 bulbs a turn each
(`--min-bulbs`). It doesn't show the race can be won. After a change to how
computer players settle, build or research, play the whole of it, which takes
half an hour to an hour and a half with three jobs:

```sh
npm run soak -- --set civ2 --grid staggered-iso --add-ons none --difficulty King \
  --seeds 1,2,3,4,5,6,7,8 --until-game-over --timeout 7200 --jobs 3 --pace /tmp/race.jsonl
```

Aim for a ship arriving in at least two of the eight games. Compare bulbs and
cities too: which game is won turns on chance, and they show a change sooner.

`--people` makes the rules treat a seat as a person's while a computer player
plays it, as Automate does. Some of their rules differ, so compare such a game
only with another.

Civ2 prices a computer player's research by how far it leads the best-informed person, and that seat is played weakly,
so `--people 1` alone shows a race slower than one against somebody who keeps up. `--person-level leader` (or
`median`) gives the person advances every 10 turns to keep level, and `--research-reference leader` only prices
research as if it were level, to tell the price from what else a person changes. The second is for
plain Civ2 only.

With the person level with the leader, at King over seeds 1 to 8, a computer player's ship arrived by 2020 in 7 games of
plain Civ2, and in 6 of the default set, `civ2-enhanced`, as it is with computer players paying no upkeep, its default
(`--without civ2-enhanced:computer-players-pay-upkeep` in a build where they still do). With them paying it was 2: it
takes most of their gold. A game swings by 30 turns or more on chance, so compare eight, not four.

It prints a player's mean at each sample (advances, cities, citizens, trade and
bulbs a turn, science rate, Settlers, Libraries and Universities), then for each
game when Space Flight was learnt, Apollo and the first part built, and a ship
launched and arrived, and how many advances came by each route: researched,
swapped between computer players, agreed in talks, stolen, captured with a
city, found in a hut, given by a Wonder, or known at the start.

The file has more. Each line names its `seed`. A sample has `turn`, `players`
and `events` (treaties, captures and trade routes so far); each player has its
government, rates, gold, improvements, Wonders, worked tiles, units, each city
(`each`), and `period`, the sums since the last sample. The last line of a game
has `end`, `milestones`, every advance with its turn, route and source file
(`advances`), and each turn two computer players swapped advances with how often
their units had met and what each could still have learnt from the other
(`swaps`).

## How it works

Each game is `tests/engine/run.ts`, the conformance game, bundled once and run
in a process per seed with `CONFORMANCE_CONFIG` set. `run.ts` takes these
options beside the conformance game's own (`tests/engine/lib/seed.ts`'s
`Options`):

| Key               |                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------- |
| `set`             | The set's id, or the default. An unknown id fails, naming the sets there are.                                 |
| `grid`            | A topology id, set as the engine's `topologyId` option. Unset, the engine's default.                          |
| `clients`         | `simple-ai` or `end-turn` (`tests/engine/lib/EndTurnClient.ts`, an `AIClient` whose `takeTurn` does nothing). |
| `untilGameOver`   | Play until the game has a result, with `turns` as the limit.                                                  |
| `pace`            | `{ every, file }`: the pace of research, measured by `tests/engine/lib/pace.ts`.                              |
| `people`          | How many players the rules take for people (`tests/engine/lib/personSeats.ts`).                               |
| `grantAdvancesAt` | The turn of the late game brought forward (`tests/engine/lib/staged.ts`).                                     |
| `forbidPrefixes`  | Rule id prefixes the isolation probe looks for.                                                               |
| `report`          | Add the `run` report to the result document. Any of these options turns it on.                                |

With none of them the run is exactly the conformance game: the same imports in
the same order, no topology option set, and a result document without a `run`
report, so the fixture still matches it. The report's modules are imported
only after the set has loaded, for the same reason.

The self-test, `npm run test:soak` (part of `npm test`), plays Civ1 with
end-turn players to turn 20 and to the game's end, checks a forbidden
prefix fails the game, that a game's counts are reported, and that measuring the
pace leaves a Civ2 game as it was.
