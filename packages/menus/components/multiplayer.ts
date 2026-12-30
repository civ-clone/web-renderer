import Transport from '@civ-clone/ui-client/Transport';
import { MainMenuExtra, SetUpGame } from '@civ-clone/ui-client/lib/mainMenu';
import { openChoice } from '@civ-clone/ui-client/lib/choiceList';
import { t } from 'i18next';
import { chooseSaveFile } from '../lib/savedGame';
import ResumeGameWindow from './ResumeGameWindow';
import askToRepair from './repairSave';

// Multiplayer, from the main menu (#162, #2128, #165): the ways there are to play with other people, each said for what
//  it asks of them. Not offered yet: the page adds it only where its address asks (`multiplayerAsked`).

/** What the page does for the menu: the connecting code is the network package's, which the menus don't know. */
export type MultiplayerWays = {
  /** Hosts a game from this page, and shows the link to it. */
  host: () => void;
  /** Asks which server to make a game on (#165), and goes to it. */
  server: () => void;
  /** Asks for the link to somebody's game, and goes to it. */
  join: () => void;
};

/** How many people a game set up here starts with: the setup can make more of its seats a person's. */
const PEOPLE = 2;

/** Which way to play with others. */
export const askMultiplayer = (
  transport: Transport,
  { host, server, join }: MultiplayerWays,
  setUp: SetUpGame
): void => {
  const ways: { [way: string]: () => void } = {
    host,
    server,
    // The same game either way (#2128): whether it is passed on as a file is asked as each turn ends.
    turns: () => setUp({ people: PEOPLE }),
    join,
    file: () =>
      chooseSaveFile(
        (save) => ResumeGameWindow.ask(transport, save),
        () => askToRepair()
      ),
  };

  openChoice(
    t('Multiplayer.title'),
    Object.keys(ways).map((way) => ({
      value: way,
      label: t(`Multiplayer.${way}.label`),
      meta: t(`Multiplayer.${way}.about`),
      primary: t(`Multiplayer.${way}.primary`),
    })),
    (way) => ways[way]?.(),
    { modal: true, plainIntro: t('MandatorySelection.default-body') }
  );
};

/** Multiplayer, as the main menu's item in either interface, with its key. */
export const multiplayerMenuExtra = (
  transport: () => Transport,
  ways: MultiplayerWays
): MainMenuExtra => ({
  name: 'multiplayer',
  label: () => t('Multiplayer.menu'),
  hotkey: () => t('Multiplayer.key'),
  action: (_finished, setUp) => askMultiplayer(transport(), ways, setUp),
});

export default askMultiplayer;
