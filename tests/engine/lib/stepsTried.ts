import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

/**
 * The same step tried 60 times over, each by a new unit with `moves` left: what the page is told of it (`certain`, each
 *  answer given), and whether the rules made it or refused it (#968).
 */
export const stepsTried = (
  UnitType: typeof Unit,
  player: Player,
  from: Tile,
  to: Tile,
  moves: number
): { certain: unknown[]; made: boolean; refused: boolean } => {
  const certain = new Set<unknown>();
  let made = false,
    refused = false;

  for (let i = 0; i < 60; i++) {
    const unit = new (UnitType as any)(
      null,
      player,
      from,
      defaultGame.rules
    ) as Unit;

    unit.moves().set(moves);

    const move = unit
      .actions(to)
      .find((action) => action.sourceClass().name === 'Move');

    if (!move) {
      throw new Error(`${UnitType.name} is offered no Move`);
    }

    certain.add(
      additionalDataRegistryInstance
        .getByType(move.sourceClass())
        .find((additionalData) => additionalData.key() === 'certain')
        ?.data(move)
    );

    move.perform();

    if (unit.tile() === to) {
      made = true;
    } else {
      refused = true;
    }

    unit.destroy();
  }

  return { certain: [...certain], made, refused };
};

export default stepsTried;
