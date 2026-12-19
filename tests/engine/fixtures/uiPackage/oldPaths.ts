// Where a plugin made before #2238 and #2175 finds what it uses: each is in `@civ-clone/ui-client` now, and has to go on being
//  found here too, as the same one. Nothing of ours imports these any more.

import * as carriedOrder from '@civ-clone/ui-hud/lib/carriedOrder';
import * as choiceList from '@civ-clone/ui-hud/components/choiceList';
import * as cityMapTiles from '@civ-clone/ui-city/components/lib/cityMapTiles';
import * as cityPlateBadges from '@civ-clone/ui-map/lib/cityPlateBadges';
import * as civilopediaKinds from '@civ-clone/ui-reports/components/lib/civilopediaKinds';
import * as reports from '@civ-clone/ui-reports/components/reports';
import * as squareTooltipRows from '@civ-clone/ui-hud/components/Map/squareTooltipRows';
import * as unitActionPrompts from '@civ-clone/ui-hud/lib/unitActionPrompts';
import * as watchPlayer from '@civ-clone/ui-reports/components/lib/watchPlayer';

export {
  carriedOrder,
  choiceList,
  cityMapTiles,
  cityPlateBadges,
  civilopediaKinds,
  reports,
  squareTooltipRows,
  unitActionPrompts,
  watchPlayer,
};
