// A server for games between people (#165): `npm run server`. docs/dedicated-host.md says how it is run.
import Rooms from './Rooms';
import Store from './Store';
import config from './config';
import serve from './serve';
import { version } from '../../../build.json';

const settings = config(),
  rooms = new Rooms(new Store(settings.data), settings),
  server = serve(rooms, settings, version);

let stopping = false;

// Every game is saved before the server goes: whoever is playing is back in it once it has started again.
const stop = (): void => {
  if (stopping) {
    return;
  }

  stopping = true;
  server.close();
  void rooms.close().then(
    (): never => process.exit(0),
    (error: unknown): never => {
      console.error(error);
      process.exit(1);
    }
  );
};

// A promise nobody waited for, in one game's part of this: said, and the other games go on.
process.on('unhandledRejection', (reason): void => console.error(reason));

process.on('SIGTERM', stop);
process.on('SIGINT', stop);

if (settings.createKey === '') {
  console.warn(
    'CREATE_KEY isn’t set, so nobody can make a game here: only those there already can be played.'
  );
}

server.listen(settings.port, settings.host, (): void =>
  console.info(
    `civ-clone ${version} at ${settings.address} (${settings.host}:${settings.port}): up to ${settings.games} games at once, ${settings.heap} MB each.`
  )
);
