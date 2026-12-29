import { beginProgress } from '@civ-clone/ui-platform/lib/progress';
import GuestWorker from './GuestWorker';
import build from '@civ-clone/ui-client/lib/build';
import loadNetwork from './lib/loadNetwork';
import { JoinProgress, NetworkPipe } from './types';

// How often a connection that has gone is looked for again before the page says it has gone.
const TRIES = 5;

/**
 * Joins the game `link` is for, as the page of a player somewhere else (#162), and keeps `worker` connected to its
 * host: a connection that goes is made again, and the host's page then sends the game as it stands.
 *
 * Resolves once first connected. Rejects when the host can't be found or reached, and calls `lost` when a connection
 * that was made has gone and couldn't be made again. That takes minutes to be sure of, so `looking` is called before
 * it: with `true` once the host hasn't been found again at the first try, and with `false` if they then are.
 */
export const joinGame = async (
  worker: GuestWorker,
  link: string,
  {
    lost,
    looking = (): void => {},
  }: { lost: (error: unknown) => void; looking?: (still: boolean) => void }
): Promise<void> => {
  const network = await loadNetwork(),
    stages: { [Stage in JoinProgress]: string } = {
      finding: 'Network.finding',
      connecting: 'Network.connecting',
      connected: 'Network.waiting',
    },
    connect = async (): Promise<NetworkPipe> => {
      let stage = beginProgress(stages.finding);

      try {
        return await network.join(link, {
          version: build.version,
          onProgress: (progress) => {
            stage.end();
            stage = beginProgress(stages[progress]);
          },
        });
      } finally {
        stage.end();
      }
    },
    keep = (pipe: NetworkPipe): void => {
      // The game turned out to be one this page can't draw while this connection was being made: not kept.
      if (worker.failed) {
        pipe.close();

        return;
      }

      // Said until the host starts a game, or sends the one there is.
      let waiting = beginProgress(stages.connected),
        over = false;

      // The host has pressed start, and is choosing the game: said until the game sends something.
      worker.onHost = (said): void => {
        const stage =
          said === 'setup'
            ? 'Network.settingUp'
            : said === 'waiting'
            ? stages.connected
            : said === 'gathering'
            ? 'Network.Server.gathering'
            : null;

        if (stage !== null && !over) {
          waiting.end();
          waiting = beginProgress(stage);
        }
      };

      // Whatever the host's page sends first is the game's: a choice to make as it starts, or the game as it stands.
      const first = (): void => {
        over = true;
        waiting.end();
      };

      worker.addEventListener('message', first, { once: true });

      // Says this page is here, and so asks for the game as it stands.
      worker.attach(pipe);

      pipe.onClose((): void => {
        over = true;
        waiting.end();
        worker.removeEventListener('message', first);

        // Let go on purpose, the game not being one this page can draw: not looked for again.
        if (worker.failed) {
          return;
        }

        void (async (): Promise<void> => {
          let last: unknown = null;

          for (let attempt = 0; attempt < TRIES; attempt++) {
            if (worker.failed) {
              return;
            }

            try {
              keep(await connect());

              if (attempt > 0) {
                looking(false);
              }

              return;
            } catch (error) {
              last = error;

              if (attempt === 0 && !worker.failed) {
                looking(true);
              }
            }
          }

          if (!worker.failed) {
            lost(last);
          }
        })();
      });
    };

  keep(await connect());
};

export default joinGame;
