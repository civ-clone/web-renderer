import Action from './Action';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { s } from '@dom111/element';
import { t } from 'i18next';

// Its window is `openSpaceship` in `@civ-clone/ui-client/lib/spaceship`.
export class Spaceship extends Action {
  override build(): void {
    this.append(
      s(
        `<button class="btn-bare spaceship" title="${t(
          'Actions.Spaceship.title'
        )}">${glyph('globe')}</button>`
      )
    );
  }
}

export default Spaceship;
