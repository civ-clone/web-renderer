import {
  ImprovementLook,
  checkImprovementLook,
} from '@civ-clone/ui-models-builtin/improvements';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

/**
 * What a game's plugins' tile improvements are drawn as on the 3D map, on their squares, by their class names: as one
 *  of the built-in landmarks, or a shape of its own (`IMPROVEMENT_SHAPES`), scaled, and whether each clears its ground
 *  of what grows there (in woods, a glade round it) and takes it from a city's houses and a Wonder: `{ like: 'Temple',
 *  scale: 1, clears: true, takes: true }` for a holy site, say. An improvement the map draws already can't be given
 *  another look. Kept here, on the page, and handed to the 3D map, whose script has no state of its own, as
 *  `landmarkLooks` is.
 */
export const improvementLooks = new Registry<ImprovementLook>(
  'improvement look',
  checkImprovementLook
);

export default improvementLooks;
