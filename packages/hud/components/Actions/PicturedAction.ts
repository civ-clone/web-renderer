import { PlayerAction } from '@civ-clone/ui-protocol/types';
import playerActions, {
  actionTitle,
} from '@civ-clone/ui-client/lib/playerActions';
import Action from './Action';
import Transport from '@civ-clone/ui-client/Transport';
import { drawPicture } from '@civ-clone/ui-city/components/lib/drawnLines';
import {
  initialIcon,
  initialOf,
} from '@civ-clone/ui-city/components/lib/cityYields';
import { s } from '@dom111/element';

/** The orb of an action a plugin says the picture and title of, and draws nothing for (#2184). */
export class PicturedAction extends Action {
  constructor(action: PlayerAction, transport: Transport) {
    super(action, transport);

    const { panel, picture } = playerActions.get(action._) ?? {},
      title = actionTitle(action),
      // As the built-in ones' are, in the end-turn area and beside it.
      orb = s<HTMLButtonElement>(
        `<button type="button" class="btn-bare ${
          panel === 'primary' ? 'large' : 'small'
        }"></button>`,
        // With no picture, or one the art in use hasn't, its name's first letter, so there's something to see.
        picture === undefined
          ? initialIcon(title)
          : drawPicture(
              'sprite' in picture
                ? { initial: initialOf(title), ...picture }
                : picture
            )
      );

    orb.title = title;
    this.append(orb);
  }
}

export default PicturedAction;
