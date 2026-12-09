import { UnitLook, checkUnitLook } from '@civ-clone/ui-models-builtin/units';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

/**
 * What a game's plugins' units are drawn as on the 3D map (#1822), by their class names, built from the built-in
 *  figures' parts: `{ shape: 'foot', era: 'medieval', gear: 'case', squad: 1 }` for a missionary, say. A unit with
 *  none is drawn by its kind, as any unit the built-in table doesn't know is; a type the table has can't be given
 *  another look. Kept here, on the page, and handed to the 3D map, whose script has no state of its own.
 */
export const unitLooks = new Registry<UnitLook>('unit look', checkUnitLook);

export default unitLooks;
