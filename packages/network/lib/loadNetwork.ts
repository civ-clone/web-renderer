import build from '@civ-clone/ui-client/lib/build';
import { NETWORK_GLOBAL, Network } from '../types';

// The connecting code is a script of its own, `dist/network.js` (#162), fetched the first time it is asked for: a
//  page that never asks never has it, and opens no connection to anything.

let loading: Promise<Network> | null = null;

export const loadNetwork = (): Promise<Network> =>
  (loading ??= new Promise<Network>((resolve, reject) => {
    const script = document.createElement('script'),
      loaded = (): Network | undefined =>
        (window as unknown as { [NETWORK_GLOBAL]?: Network })[NETWORK_GLOBAL];

    // There already, where something put it on the page first (the suites do).
    const already = loaded();

    if (already !== undefined) {
      resolve(already);

      return;
    }

    script.src = `dist/network.js?v=${encodeURIComponent(build.version)}`;
    script.async = true;
    script.addEventListener('load', () => {
      const network = loaded();

      if (network === undefined) {
        loading = null;
        reject(new Error('dist/network.js put nothing on the page'));

        return;
      }

      resolve(network);
    });
    script.addEventListener('error', () => {
      loading = null;
      reject(new Error('dist/network.js could not be fetched'));
    });

    document.head.append(script);
  }));

export default loadNetwork;
