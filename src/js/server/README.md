The server for games between people (#165): how it fits together and is run is in
[docs/dedicated-host.md](../../../docs/dedicated-host.md).

- `server.ts` starts it: the settings (`config.ts`), the rooms and the HTTP and WebSocket server (`serve.ts`).
- `Rooms.ts` is every room and how many may be played at once; `Room.ts` one game's life: its process, its people, its
  saves (`Store.ts`).
- `game.ts` is the other process: the worker's `Game`, with the plugin sets `backend.ts` gives it.
- `setup.ts` is what a new game may be asked to be. `settleSetup.ts` has a game's own process (`askGame.ts`) say whether
  there is such a game, and how it is started, with New Game's own code (`GameSetup`).
