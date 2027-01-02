// What civ.one is made of (#825): the art packs it draws with, the interfaces it offers, and the grids its map draws.
//  The interface's art pack first: everything drawn takes its art from it (#97). Then the isometric map's, and then the
//  pixel art that ships with civ.one (#1063), the square map's and the interface's where Civ1's isn't imported.
import '@civ-clone/ui-tileset-civ1';
import '@civ-clone/ui-tileset-civ2';
import '@civ-clone/ui-tileset-civ3';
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
  setDefaultPluginSet,
  setInstalledAddOns,
  setAskedForSets,
  setUnofferedSets,
} from '@civ-clone/ui-menus/lib/pluginSets';
import { setScenarios } from '@civ-clone/ui-menus/lib/scenarios';
import { multiplayerMenuExtra } from '@civ-clone/ui-menus/components/multiplayer';
import {
  campaignsMenuExtra,
  followCampaigns,
} from '@civ-clone/ui-menus/components/campaigns';
import { scenariosMenuExtra } from '@civ-clone/ui-menus/components/scenarios';
import {
  campaignsAsked,
  setCampaigns,
} from '@civ-clone/ui-client/lib/campaigns';
import { councilAsked } from '@civ-clone/ui-reports/components/lib/council';
import { offerCouncil } from '@civ-clone/ui-reports/components/CouncilReport';
import useCampaignLooks from '@civ-clone/ui-client/lib/campaignLooks';
import {
  campaigns,
  defaultSet,
  installedAddOns,
  scenarios,
  unofferedSets,
} from './addOns';
import { setUiPageParts } from '@civ-clone/ui-game/lib/uiPackages';
import uiPageParts, { uiCampaignLooks } from './uiPackages';
import GuestWorker from '@civ-clone/ui-network/GuestWorker';
import { NotificationWindow } from '@civ-clone/ui-component-window/NotificationWindow';
import HostWindow from '@civ-clone/ui-network/components/HostWindow';
import JoinLinkWindow from '@civ-clone/ui-network/components/JoinLinkWindow';
import ServerWindow from '@civ-clone/ui-network/components/ServerWindow';
import NameWindow from '@civ-clone/ui-network/components/NameWindow';
import hostGames from '@civ-clone/ui-network/hostGames';
import hostWhenAsked from '@civ-clone/ui-network/lib/hostWhenAsked';
import makeOnServer from '@civ-clone/ui-network/lib/makeOnServer';
import { makesServerGame } from '@civ-clone/ui-network/lib/serverGame';
import joinGame from '@civ-clone/ui-network/joinGame';
import hostLost, { CopyUses } from '@civ-clone/ui-network/hostLost';
import {
  downloadFile,
  handOverSave,
  saveFile,
} from '@civ-clone/ui-menus/lib/savedGame';
import { hasGameLink, openGameLink } from '@civ-clone/ui-network/lib/gameLink';
import civ3Asked from '@civ-clone/ui-client/lib/civ3';
import civ4Asked from '@civ-clone/ui-client/lib/civ4';
import multiplayerAsked from '@civ-clone/ui-client/lib/multiplayer';
import { refusalIn } from '@civ-clone/ui-network/lib/refusals';
import prepareStart from '@civ-clone/ui-client/lib/startPreparation';
import showStartFailure from '@civ-clone/ui-game/app/startFailure';
import {
  addMainMenuExtra,
  canOpenNewGame,
  onNewGameWay,
} from '@civ-clone/ui-client/lib/mainMenu';
import { beginProgress } from '@civ-clone/ui-platform/lib/progress';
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
// And which game a save is of when it needs no art of its own (#1193).
setDefaultPluginSet(defaultSet);
setUnofferedSets(unofferedSets);

setAskedForSets([
  ...(civ3Asked(window.location.search) ? ['civ3'] : []),
  ...(civ4Asked(window.location.search) ? ['civ4'] : []),
]);
// And the scenarios among those (#2353): the main menu offers Scenarios while there is one this page can draw.
setScenarios(scenarios);
// What the UI packages bring to the page (#1823), started in each game that has them.
setUiPageParts(uiPageParts);

// Campaigns, scenarios played one after another, not offered yet: only under `?campaigns=1`. Without it the page has none,
//  so nothing shows one, and a chapter's game that is loaded ends as any scenario does.
const campaigning = campaignsAsked(window.location.search);

if (campaigning) {
  setCampaigns(campaigns);
  useCampaignLooks(uiCampaignLooks);
}

// The High Council (#2122), not offered yet: only under `?council=1`, which puts it among the reports.
if (councilAsked(window.location.search)) {
  offerCouncil();
}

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

// A game played from more than one page (#162), not offered yet: only under `?multiplayer=1`. Without it nothing here
//  runs, and with it the connecting code is fetched once a game is hosted or joined.
const network = multiplayerAsked(window.location.search),
  joining = network && hasGameLink(window.location.hash);

// What a server (#165) said when it wouldn't have this page, in words; and any other error as it is.
const whyRefused = (error: unknown): unknown => {
  const refusal = refusalIn(error);

  return refusal === null ? error : new Error(t(`Network.Server.${refusal}`));
};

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
    // Everybody in such a game says what they are called, before anything is connected.
    .then(() => NameWindow.ask())
    .then((name) => {
      worker.name = name;

      // What a copy of the game is used for once the host has gone (#2128).
      let offered: { close: () => void } | null = null;

      const copyUses: CopyUses = {
        download: async (name, file): Promise<void> =>
          downloadFile(name, await saveFile(file)),
        carryOn: async (file): Promise<void> => {
          const guest = window.location.href;

          window.history.replaceState(
            null,
            '',
            window.location.pathname + window.location.search
          );

          try {
            await handOverSave(file);
          } catch (error) {
            window.history.replaceState(null, '', guest);

            throw error;
          }
        },
        // `handOverSave` and a download that fails have said so themselves.
        failed: (error): void => console.error(error),
      };

      return joinGame(worker, window.location.href, {
        rename: (taken) => NameWindow.askAnother(taken),
        // The game is still theirs, as of the copy of it they hold: to keep, or to carry on from at this page, which
        //  is then nobody's guest, so its address no longer names the host's game.
        lost: (error): void => {
          offered?.close();
          offered = null;

          // A server (#165) has said why it let this page go.
          if (refusalIn(error) !== null) {
            showStartFailure(whyRefused(error));

            return;
          }

          offered = hostLost(worker.kept, copyUses);

          if (offered === null) {
            showStartFailure(new Error(t('Network.lost')));
          }
        },
        // Before that is sure, which takes minutes: the copy is offered while the host is looked for, and the offer
        //  goes if they are found.
        looking: (still): void => {
          offered?.close();
          offered = still ? hostLost(worker.kept, copyUses, true) : null;
        },
      });
    })
    .catch((error) => showStartFailure(whyRefused(error)));
} else {
  const transport = local(),
    // The room, and the link to it: opened the first time it is asked for.
    host = hostWhenAsked({
      open: async () => {
        const opening = beginProgress('Network.Host.opening');

        try {
          return await hostGames(transport, window.location.href);
        } finally {
          opening.end();
        }
      },
      // The menu is still there, and nothing has been opened over it.
      mayShow: () =>
        canOpenNewGame() &&
        document.querySelector('dialog[open]:not(.loading)') === null,
      show: (hosted) => HostWindow.show(hosted),
      // Said, where the menu's item would otherwise do nothing: no room could be opened, so there is no link.
      failed: (error): void => {
        console.error(error);

        new NotificationWindow(
          t('Network.Host.title'),
          t('Network.Host.failed')
        );
      },
    });

  // Scenarios (#2353), beside New Game in either interface's menu, while there is one to play here.
  addMainMenuExtra(scenariosMenuExtra(() => transport));

  if (campaigning) {
    addMainMenuExtra(campaignsMenuExtra(() => transport));
    // And what a chapter's ending leads to, once the menu is back.
    followCampaigns(() => transport);
  }

  if (network) {
    addMainMenuExtra(
      multiplayerMenuExtra(() => transport, {
        host: () => void host(),
        server: () => void new ServerWindow((page) => openGameLink(page)),
        join: () => void new JoinLinkWindow((link) => openGameLink(link)),
      })
    );
  }

  // The game behind the menu has a worker of its own, which the page's game never hears.
  new Renderer(transport, {
    menuWorker: () => {
      const worker = new Worker(versioned('backend.js'));

      return {
        transport: new WorkerTransport(worker, {
          rawChannels: ['gameData'],
          silenceTimeout: null,
        }),
        end: () => worker.terminate(),
      };
    },
  }).init();

  // Sent here to make a game on this page's server (#165): once the menu is up, whose setup it is. Said only once, so
  //  loading the page again is only that.
  if (makesServerGame(window.location)) {
    window.history.replaceState(
      null,
      '',
      window.location.pathname + window.location.search
    );

    const stop = onNewGameWay((): void => {
      if (canOpenNewGame()) {
        stop();
        // Over the menu, which is being built.
        setTimeout(() => makeOnServer(), 0);
      }
    });
  }
}
