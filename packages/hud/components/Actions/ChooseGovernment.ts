import Action from './Action';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { interfaceSpriteKey } from '@civ-clone/ui-assets/lib/interfaceArt';

export class ChooseGovernment extends Action {
  override build(): void {
    assetStore
      .spriteURL(interfaceSpriteKey('city/people_content_m'))
      .then((url) =>
        this.append(
          s(
            `<button class="btn-bare large chooseGovernment" title="${t(
              'Actions.ChooseGovernment.title'
            )}"><img src="${url}"></button>`
          )
        )
      );
  }
}

export default ChooseGovernment;
