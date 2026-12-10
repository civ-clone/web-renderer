import {
  LandmarkLook,
  checkLandmarkLook,
} from '@civ-clone/ui-models-builtin/landmarks';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

/**
 * What a game's plugins' city buildings are drawn as on the 3D map, among a city's houses, by their class names: as one
 *  of the built-in landmarks, scaled, `{ like: 'Temple', scale: 0.6 }` for a shrine, say. Each is found room for after
 *  every built-in one, so none of those moves for it. A building the map draws already can't be given another look.
 *  Kept here, on the page, and handed to the 3D map, whose script has no state of its own, as `unitLooks` is.
 */
export const landmarkLooks = new Registry<LandmarkLook>(
  'landmark look',
  checkLandmarkLook
);

export default landmarkLooks;
