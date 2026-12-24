// What civ.one is made of (#825): the art packs it draws with, the interfaces it offers, and the grids its map draws.
//  The interface's art pack first: everything drawn takes its art from it (#97). Then the isometric map's, and then the
//  pixel art that ships with civ.one (#1063), the square map's and the interface's where Civ1's isn't imported.
import '@civ-clone/ui-tileset-civ1';
import '@civ-clone/ui-tileset-civ2';
import '@civ-clone/ui-tileset-pixelart';
import './interfaces.ts';
import '@civ-clone/ui-map-square';
// Isometric is drawable, and offered while an isometric tileset is installed: the pixel art's, or Civ2's (#97).
import '@civ-clone/ui-map-isometric';
// Hex is drawable too, and offered while a hex tileset is installed: the pixel art's (#94).
import '@civ-clone/ui-map-hex';
import Renderer from '@civ-clone/ui-game/bootstrap';
import ReplaceableTransport from '@civ-clone/ui-client/ReplaceableTransport';
import WorkerTransport from '@civ-clone/worker-transport/WorkerTransport';
import { setBuild } from '@civ-clone/ui-client/lib/build';
import {
  setInstalledAddOns,
  setUnofferedSets,
} from '@civ-clone/ui-menus/lib/pluginSets';
import { hasScenarios, setScenarios } from '@civ-clone/ui-menus/lib/scenarios';
import askScenario from '@civ-clone/ui-menus/components/scenarios';
import { installedAddOns, scenarios, unofferedSets } from './addOns';
import { setUiPageParts } from '@civ-clone/ui-game/lib/uiPackages';
import uiPageParts from './uiPackages';
import GuestWorker from '@civ-clone/ui-network/GuestWorker';
import { NotificationWindow } from '@civ-clone/ui-component-window/NotificationWindow';
import HostWindow from '@civ-clone/ui-network/components/HostWindow';
import hostGames from '@civ-clone/ui-network/hostGames';
import joinGame from '@civ-clone/ui-network/joinGame';
import {
  hasGameLink,
  networkAsked,
} from '@civ-clone/ui-network/lib/networkAsked';
import prepareStart from '@civ-clone/ui-client/lib/startPreparation';
import showStartFailure from '@civ-clone/ui-game/app/startFailure';
import {
  addMainMenuExtra,
  canOpenNewGame,
  onNewGameWay,
} from '@civ-clone/ui-client/lib/mainMenu';
import { t } from 'i18next';
import { version } from '../../build.json';

// The build's version on the URLs of its own files, as on the page's own script and stylesheet (#476): a
//  `frontend.js` and a `backend.js` (or `musicWorklet.js`) from different deploys can't work together. The packages
//  are told it, and where the files are, rather than reading the build themselves (#866).
const versioned = (file: string) =>
  `dist/${file}?v=${encodeURIComponent(version)}`;

setBuild({
  version,
  musicWorkletUrl: versioned('musicWorklet.js'),
});

// The add-ons the build has (#1817), which New Game and the setup are to ask the worker about: there is a choice to make
//  once one is installed. And the sets New Game doesn't offer (#2352): the worker is asked what it has while there is
//  one, as it may have played it.
setInstalledAddOns(installedAddOns);
setUnofferedSets(unofferedSets);
// And the scenarios among those (#2353): the main menu offers Scenarios while there is one this page can draw.
setScenarios(scenarios);
// What the UI packages bring to the page (#1823), started in each game that has them.
setUiPageParts(uiPageParts);

// One worker plays one set of plugins (#668): a new game with another set gets a new worker, in this one's place, and
//  is told again what the page told this one (`setOption`: the debug panel's automation).
const local = () =>
  new ReplaceableTransport(
    () => {
      const worker = new Worker(versioned('backend.js'));

      return {
        transport: new WorkerTransport(
          worker,
          // The game data is rebuilt incrementally by the page itself (#333).
          { rawChannels: ['gameData'] }
        ),
        end: () => worker.terminate(),
      };
    },
    { replay: ['setOption'] }
  );

// A game played from more than one page (#162), not offered yet: only under `?p2p=1`. Without it nothing here runs,
//  and the connecting code is never fetched.
const network = networkAsked(window.location.search),
  joining = network && hasGameLink(window.location.hash);

if (joining) {
  // A link to somebody's game: it is played in their page, so this one has no worker. What stands in for it passes
  //  the page's messages to the host, and holds the game as it arrives until its map's art is ready.
  const worker = new GuestWorker(prepareStart);

  worker.onFailed = (): void => {
    showStartFailure(new Error(t('Network.noArt')));
  };

  new Renderer(
    new WorkerTransport(worker as unknown as Worker, {
      rawChannels: ['gameData'],
      // What it asks is answered between the other players' turns, however long those take.
      silenceTimeout: null,
    }),
    { guest: true }
  )
    .init()
    .then(() =>
      joinGame(worker, window.location.href, {
        lost: () => showStartFailure(new Error(t('Network.lost'))),
      })
    )
    .catch((error) => showStartFailure(error));
} else {
  const transport = local(),
    // The room, and the link to it: begun at once, and shown once the menu is up.
    hosting = network ? hostGames(transport, window.location.href) : null,
    invite = (): void =>
      void hosting
        ?.then((hosted) => HostWindow.show(hosted))
        .catch((error): void => {
          // Said, where the menu's item would otherwise do nothing: no room could be opened, so there is no link.
          console.error(error);

          new NotificationWindow(
            t('Network.Host.title'),
            t('Network.Host.failed')
          );
        });

  // Scenarios (#2353), beside New Game in either interface's menu, while there is one to play here.
  addMainMenuExtra({
    name: 'scenarios',
    label: () => t('Scenarios.menu'),
    hotkey: () => t('Scenarios.key'),
    shown: hasScenarios,
    action: (finished) => askScenario(transport, finished),
  });

  if (hosting !== null) {
    // The way back to the link, from the menu, for as long as it offers a new game.
    addMainMenuExtra({
      name: 'network-host',
      label: () => t('Network.Menu.invite'),
      hotkey: () => t('Network.Menu.key.invite'),
      action: invite,
    });
  }

  new Renderer(transport).init().then((): void => {
    if (hosting === null) {
      return;
    }

    // Shown over the menu that can start a game, as soon as there is one: not over a save that loaded as the
    //  page opened.
    if (canOpenNewGame()) {
      invite();

      return;
    }

    const stop = onNewGameWay((): void => {
      if (canOpenNewGame()) {
        stop();
        invite();
      }
    });
  });
}
