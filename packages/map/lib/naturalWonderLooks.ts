import {
  NaturalWonderLook,
  checkNaturalWonderLook,
} from '@civ-clone/ui-models-builtin/naturalWonders';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

/**
 * What a game's plugins' natural wonders are drawn as, by the class names of their terrain features: one of a few
 *  shapes of the land, scaled, `{ shape: 'peak' }` for Mount Fuji, say. A feature with a look is a natural wonder: the
 *  3D map draws it filling its square, in place of a special, and the 2D map draws it from its pack's sprite where the
 *  pack has one, and says nothing where it hasn't. A feature the map draws already can't be given a look. Kept here, on
 *  the page, and handed to the 3D map, whose script has no state of its own, as `improvementLooks` is.
 */
export const naturalWonderLooks = new Registry<NaturalWonderLook>(
  'natural wonder look',
  checkNaturalWonderLook
);

export default naturalWonderLooks;
