import { ChildProcess } from 'child_process';
import RemoteSeatTransport from '@civ-clone/ui-worker-client/RemoteSeatTransport';
import type Transport from '@civ-clone/ui-client/Transport';

/** The game's process ended, or said nothing, before it had answered. */
export class NoAnswer extends Error {}

/**
 * Asks something of a game's process that is started for it alone, and ended once it has answered, or hasn't `within`
 * so many ms.
 */
export const askGame = <T>(
  start: () => ChildProcess,
  ask: (transport: Transport) => Promise<T>,
  within: number
): Promise<T> => {
  const child = start(),
    transport = new RemoteSeatTransport((message): void => {
      if (child.connected) {
        child.send(message);
      }
    });

  return new Promise<T>((resolve, reject) => {
    const late = setTimeout(
      () => reject(new NoAnswer('The game took too long to answer.')),
      within
    );

    child.on('error', (error) => {
      clearTimeout(late);
      reject(error);
    });
    child.on('exit', () => {
      clearTimeout(late);
      reject(new NoAnswer('The game stopped before it had answered.'));
    });
    child.on('message', (message: { channel?: unknown } | null): void => {
      transport.deliver(message);

      if (message?.channel === 'ready') {
        ask(transport as unknown as Transport)
          .then(resolve, reject)
          .finally(() => clearTimeout(late));
      }
    });
  }).finally(() => child.kill('SIGKILL'));
};

export default askGame;
