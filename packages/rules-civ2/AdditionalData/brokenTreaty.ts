import {
  InteractionRegistry,
  instance as interactionRegistryInstance,
} from '@civ-clone/core-diplomacy/InteractionRegistry';
import {
  SneakAttack,
  SneakCaptureCity,
  SneakNuclearAttack,
} from '@civ-clone/civ2-unit/Actions';
import {
  TreatyLevel,
  treatyLevel,
  treatyName,
} from '@civ-clone/base-diplomacy/lib/treatyLevel';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';

/**
 * The treaty an attack would break, by name (#2439): a ceasefire as well as a peace, so the window that asks can say
 *  which. (Never an alliance: Civ2 offers no attack on an ally.) `null` for one that breaks none, as an attack on a
 *  player met and not at war with.
 */
export const brokenTreaty = (
  interactionRegistry: InteractionRegistry = interactionRegistryInstance
): AdditionalData[] =>
  [SneakAttack, SneakCaptureCity, SneakNuclearAttack].map(
    (Type) =>
      new AdditionalData(
        Type,
        'treaty',
        (
          action: SneakAttack | SneakCaptureCity | SneakNuclearAttack
        ): string | null => {
          const level = treatyLevel(
            { interactionRegistry },
            action.unit().player(),
            action.enemy()
          );

          return level >= TreatyLevel.Ceasefire ? treatyName(level) : null;
        }
      )
  );

export default brokenTreaty;
