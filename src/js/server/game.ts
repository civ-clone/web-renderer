// One game on a server (#165), in a process of its own: the engine is one game to a process, and what it takes, or how
//  it fails, is then nobody else's. It is what `backend.ts` is to a page, over the messages between processes.
import Game from '@civ-clone/ui-worker-client/Game';
import RemoteSeatTransport from '@civ-clone/ui-worker-client/RemoteSeatTransport';
import { describeError } from '@civ-clone/ui-worker-client/answer';
import pluginSets from '../pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';

const send = (message: unknown): void => void process.send?.(message),
  transport = new RemoteSeatTransport(send);

process.on('message', (message: { ping?: unknown } | null): void => {
  // Whether the game is still answering, which one that has got stuck isn't.
  if (message?.ping !== undefined) {
    send({ pong: message.ping });

    return;
  }

  transport.deliver(message);
});

// Told to stop with the server, as everything is that systemd or Ctrl+C stops: it is the server's to say when, once the
//  game is saved.
process.on('SIGTERM', (): void => {});
process.on('SIGINT', (): void => {});

// The server has gone: so does the game, which it saved.
process.on('disconnect', (): never => process.exit(0));

process.on('unhandledRejection', (reason): void =>
  transport.send('workerError', { message: describeError(reason) })
);

new Game(transport as any, pluginsFrom(pluginSets), { dedicated: true });

transport.send('ready', null);
