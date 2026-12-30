# A server for games between people

The design and the running of a dedicated host ([#165](https://github.com/civ-clone/web-renderer/issues/165)): the
engine on a machine no player controls. It is a first version. Nothing in the game offers it, and a page joins one only
with `?multiplayer=1`, which its links carry (`?p2p=1` in those made before 2026-12-30, which still work).

Next to hosting in a player's browser ([network-play.md](network-play.md)):

|                          | In a browser (P2P)                    | On a server                        |
| ------------------------ | ------------------------------------- | ---------------------------------- |
| Who can read the map     | anybody in the game: each has a copy  | nobody: each is sent what they see |
| The game goes on without | anybody but the host                  | anybody                            |
| Networks                 | some pairs never connect without TURN | all, as each page only calls out   |
| Costs                    | nothing                               | a machine                          |

## Trying it

```sh
npm run build
CREATE_KEY=anything npm run server
```

```sh
curl -H 'Authorization: Bearer anything' -d '{ "people": 2, "computers": 2 }' http://localhost:8090/rooms
```

It answers with a link. Open it in two tabs, which are two players: the game starts once everybody it is for has joined.
The same link takes each of them back to their own seat, days later as well, in the same browser.

Only `people` has to be said. The rest is as New Game would have it, by the same names and with the same limits, as the
game itself is asked (`settleSetup.ts`):

|                   |                                                                                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `people`          | 1 to 6                                                                                                                                                                                     |
| `computers`       | 3 unless said, or fewer where they don't fit. With the people, as many as the map has room for: up to 14 on a huge one                                                                     |
| `set`             | `civ1`, `civ1-enhanced` (the usual one), `civ2` or `civ2-enhanced`                                                                                                                         |
| `addOns`          | A list, such as `["city-states", "religion"]`, in place of the usual ones. `[]` is none                                                                                                    |
| `cityStates`      | How many, up to twice the size's usual number, which is what there are unless it is said                                                                                                   |
| `size`            | `tiny`, `small`, `normal` (the usual one), `large` or `huge`. Civ2 has `small`, `normal` and `large`                                                                                       |
| `width`, `height` | A size of your own instead: 20 to 250 each and 10,240 tiles at most, with 8 tiles of land for each player and city state, the usual ones too. The height is even except on the square grid |
| `topology`        | The grid: `square`, `staggered-iso` or `hex-odd-r`                                                                                                                                         |
| `earth`           | `true` for Earth, on the square or the hex grid                                                                                                                                            |
| `world`           | What the land is like. Civ2 has choices, such as `{"climate": "wet"}`. Civ1 has numbers: `landCoverage`, `landSize` and `maxIterations`                                                    |
| `difficulty`      | Such as `King`. `Prince` unless said                                                                                                                                                       |
| `map`             | `3d` has the link start its players on the 3D map, unless they have chosen a map before                                                                                                    |

```bash
curl -H 'Authorization: Bearer anything' -d '{ "people": 2, "computers": 8, "size": "large", "topology": "hex-odd-r", "cityStates": 9, "map": "3d" }' http://localhost:8090/rooms
```

The answer has the link, and the `game` as it turned out. What there isn't is refused with what there is instead, before
there is a link. One game is made at a time, as asking takes a game's process of its own for a second or so (about 190 MB, beside the games being played). The server's
address by itself says only that a link is needed.

### From the page

**Multiplayer**, then **Make a game on a server**, asks for the server's address and goes to that server's own page
(`https://<address>/?multiplayer=1#make=1`), which asks for the key, then opens the game setup, and then shows the link.
So any server can be used from any page, no server lets another site's page in to make games, and the page and the
server are always one version.

- **The key is kept in that browser, for that server's page alone,** once the server has taken it, and is there the next
  time. It is sent as `Authorization: Bearer`, never in an address, and forgotten when the server no longer takes it.
- **The setup asks what a server takes.** Who plays each seat isn't asked, as everybody chooses as they join, nor are the
  rules one by one.
- **Who may make games is one function,** `MayMake` in `src/js/server/mayMake.ts`, which is given the request and says
  yes or no. The key is one of these; accounts would be another, given to `serve` in its place.

## How it fits together

```
page ── WebSocket ──┐            ┌── process: one game (dist/server/game.js)
page ── WebSocket ──┤  server.js ├── process: one game
page ── WebSocket ──┘            └── a room on disk: its record and its save
```

- **The engine is the worker's own `Game`,** told it is `dedicated`: nobody plays at its page, so everybody who isn't
  connected is away, and nobody is sent a copy of the whole game.
- **The server does what a host's page does,** with the same code (`hostGames`): who is here, who has gone, how much each
  may send. A room adds what a page has a person for: starting the game, saying whose seat is whose, saving.
- **A page joins as a guest does,** over a WebSocket in place of a connection between browsers (`joinServer.ts`).
- **The server serves the page too,** so that the page and the engine are one version. A page of another version is
  refused, and says so. `ORIGINS` lets another site's page join, whose version then has to match.

## Orchestration

There is no orchestrator, only one process that owns its rooms. Each game is a process of its own, as the engine holds
one game to a process ([#17](https://github.com/civ-clone/web-renderer/issues/17)), and that also means a game that runs
out of memory, or gets stuck, is the only one that does.

| When                                                               | What happens                                                                                                                                     |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Somebody opens a link, and the game isn't being played             | a process is started and the save loaded                                                                                                         |
| As many games as `MAX_GAMES` are being played                      | one nobody is in is put away for it, and the page tries again by itself; with none, they are told the server is busy                             |
| It is somebody's turn, or the game ends                            | the game is saved, and again 20 seconds after anything they do                                                                                   |
| Somebody leaves before the game has started                        | their place is anybody's after 30 seconds. Once it has started it stays theirs, even while people are choosing their civilizations               |
| Everybody leaves while they choose their civilizations             | it is ended after five seconds, and starts over once they are back                                                                               |
| Nobody has been connected for `EMPTY_MINUTES` (2)                  | saved, and its process ended: it costs its save from then on. One that can't be saved goes on, and is tried again                                |
| Nobody has done anything for `IDLE_MINUTES` (45)                   | the pages left open are let go, and say so, and it is put away as above                                                                          |
| A game's process ends, or doesn't answer for `STUCK_SECONDS` (120) | the pages connect again and it is put back from its save, or starts over if it has none yet                                                      |
| Its turns stop, though its process still answers                   | the same, after `STUCK_SECONDS`                                                                                                                  |
| Somebody's civilization is destroyed                               | they are told as it happens. Once the game has been put back from a save there is nothing to show them, and their page says so                   |
| Its last save doesn't load                                         | the one before it is tried, and also where the process has ended twice while it loaded. The one that didn't is put aside as `….failed.gz`        |
| It stops twice in five minutes, or neither save loads              | the room is marked broken and isn't tried again; its saves are kept until `FORGET_DAYS`                                                          |
| The server is told to stop (`SIGTERM`)                             | every game that waits for somebody is saved first, and the computer's turns are given a minute to get there; pages connect again once it is back |
| Nobody has opened a room for `FORGET_DAYS` (90)                    | it is deleted                                                                                                                                    |

What can be lost is what was done since the last save: up to 20 seconds of a turn if a process dies, and the end of a turn if the server is stopped while the computer takes more than a minute over its own.

**More than one machine** needs nothing more: a link says which server its room is on, so a second server is a second
address, and rooms are made on whichever has space (`GET /status` says how many are being played).

## What it costs

Measured on my own saves, the engine alone, one seat's traffic, on an M2 Pro. A small server's processor is slower: I'd
guess three times.

|                                         | Turn 74    | Turns 271 to 280 (about 950 units) |
| --------------------------------------- | ---------- | ---------------------------------- |
| Processor, a round                      | 0.1 s      | 1 to 1.5 s                         |
| The engine's live memory                | 57 MB      | 104 to 122 MB (turns 280 to 305)   |
| Sent to each player a round, compressed | 7 to 17 KB | about 190 to 450 KB                |

- **Memory is what runs out.** Two late games (turns 280 and 406) were played on for five turns, saved at each. With the
  heap held to 192 MB each took about 400 MB of the machine at its most, which is as it saves or loads, and with 256 MB,
  530 to 580 MB. At 160 MB the later one crashed. So `GAME_HEAP_MB` is 256 unless said, and `MAX_GAMES` what fits in
  three quarters of the machine at twice that: 5 on a machine sold as 4 GB, and 2 on one sold as 2 GB, as the system
  keeps some of it back. Games aren't all at their most
  at once, but the machine should have some swap.
- **The bill is the machine's.** Nothing here grows with use: past `MAX_GAMES` people are told the server is busy.

## Running it on a server

Two scripts in `tools/play-server/` do it, for an Ubuntu or Debian machine with nginx, certbot and Node 22 or later,
whose address is already in the DNS.

Once, on the machine, with a copy of `setup.sh`:

```sh
sudo bash setup.sh play.example.com
```

From a shell that is root's already, say who will upload: `UPLOADER=me bash setup.sh play.example.com`.

Then from a checkout, for the first version and each one after it:

```sh
tools/play-server/deploy.sh me@machine play.example.com
```

And on the machine, to make a game for two people and three computer players, which answers with its link:

```sh
sudo civ-play-room 2 3
```

`setup.sh` can be run again to change `MAX_GAMES` (2), `MEMORY_MAX` (1500M), `PORT` (8090) or `WEB_ROOMS` (0), given after `sudo`:
`sudo MAX_GAMES=3 MEMORY_MAX=2G bash setup.sh …`. What isn't given goes back to what is in brackets. It sets up:

- **a user of its own,** `civ-play`, which can write to `/var/lib/civ-play` and nowhere else. That folder has the rooms
  and their saves, and is what to back up;
- **limits, as the machine has other things to do:** the memory for the whole of it, and it is what the system stops
  first when the machine runs out. A game stopped for its memory doesn't take the server with it;
- **no way out:** the service speaks only to its own machine, where nginx is what passes players on;
- **the key,** in `/etc/civ-play.env`, which only root reads. Rooms are made on the machine, and nginx answers 404 to
  `/rooms`, unless it is run with `WEB_ROOMS=1`: then whoever has the key can make them from the page as well;
- **HTTPS,** as `wss:` is all a page will use but for `localhost`, and `X-Forwarded-For` for `PROXIED=1`;
- **2 GB of swap,** where there is none and the disk has room. It is the whole machine's, so its other services may use
  it too.

It checks first, and changes nothing where the address has an IPv6 one too, another site has its name, or something other
than nginx is on its ports, or nginx listens on them in a way this site can't share.

Each version is a folder in `/srv/civ-play/releases`, about 100 MB, and `current` leads to the one that runs. Nothing
deletes the old ones. To go back to one, point `current` at it and restart: `sudo systemctl restart civ-play`. Its log is
`sudo journalctl -u civ-play`.

An update ends every connection for as long as it takes to start again. Pages open then are of the old version, and say
to load the page again.

## What it is safe against, and isn't

- **Making a room takes the server's key.** With no `CREATE_KEY` nobody can. An address that is wrong ten times is let
  try no more for ten minutes, and a browser is only listened to from the server's own page. There is one key: whoever
  is given it can make as many games as there is room for, and changing it (in `/etc/civ-play.env`, then a restart)
  changes it for everybody.
- **Joining takes the link.** Its key is in the fragment and is the first thing said on the connection, never in an
  address, so it isn't in anybody's log. Rooms and players are kept by a hash of theirs.
- **A seat is its browser's.** Each browser makes a key for a room on a server, and only that key gets the seat back: a player who
  clears their browser's storage, or moves to another, has lost it. There is no way to give a seat to somebody else yet.
- **What a page sends is limited** in size and number, as a host's page limits it; only a page of this server's, or of
  `ORIGINS`, may connect; one address, or one IPv6 network, has 12 players' connections and 256 requests at most, or 64 connections of any kind with nothing in front, and the server 500 players' connections and 1,000 of all kinds. A request that stands still is ended within
  about a minute.
- **Saves aren't taken from players, nor given to them,** and that isn't planned. The server is the only one with the
  whole of a game, and a copy would tell a player what the others have. A file to load is anybody's to have written, and
  two of my largest old saves stopped the engine for more than 40 seconds when I measured them, for a reason I haven't
  found.

## What is still to come

- Moving a seat to another browser.
- Leaving a page open without holding the game's memory: put away while everybody thinks, and back as somebody moves.
- New art that needs a new page, such as the 3D map's, without loading the page again.
