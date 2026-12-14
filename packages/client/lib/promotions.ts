import { Entity } from '@civ-clone/ui-protocol/types';

/**
 * Whether a unit improvement is a promotion: its class chain (`__`) includes core-unit-promotion's `Promotion`, as
 *  `Veteran`'s does (base-unit-improvement-veteran 0.2), and as an add-on's promotions do. Read from the chain rather
 *  than the name, so a promotion the page has never heard of is still one.
 */
export const isPromotion = (improvement: Partial<Entity>): boolean =>
  (improvement.__ ?? []).includes('Promotion');

/** A unit's promotions, in the order the engine sends its improvements. Another player's unit has none (#1233). */
export const promotionsOf = <T extends Partial<Entity>>(unit: {
  improvements?: T[];
}): T[] => (unit.improvements ?? []).filter(isPromotion);

export default promotionsOf;
