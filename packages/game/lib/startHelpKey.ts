import { GameData } from '@civ-clone/ui-protocol/types';

// The welcome's line for what a poor start was given (#1781): a second Settlers, advances, or both.
export const startHelpKey = ({
  settlers,
  advances,
}: NonNullable<GameData['startHelp']>): string =>
  `Welcome.start-helped.${
    !settlers ? 'advances' : advances.length > 0 ? 'both' : 'settlers'
  }`;

export default startHelpKey;
