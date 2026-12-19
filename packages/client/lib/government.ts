import { Player } from '@civ-clone/ui-protocol/types';

// Under Anarchy a city still shows the research it makes, but none of it goes to the research under way. Whether its gold
//  reaches the treasury is the rules' to say (`empireTotals`'s `collectsNoGold`).
export const isAnarchy = (player: Player): boolean =>
  player.government?.current?._ === 'Anarchy';

export default isAnarchy;
