import Action from './Action';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { interfaceSpriteKey } from '@civ-clone/ui-assets/lib/interfaceArt';

export class Revolution extends Action {
  override build(): void {
    assetStore
      .spriteURL(interfaceSpriteKey('city/sad'))
      .then((url) =>
        this.append(
          s(
            `<button class="btn-bare revolution small" title="${t(
              'Actions.Revolution.title'
            )}"><img src="${url}"></button>`
          )
        )
      );
  }
}

export default Revolution;
