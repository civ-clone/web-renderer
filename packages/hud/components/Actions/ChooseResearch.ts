import Action from './Action';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { interfaceSpriteKey } from '@civ-clone/ui-assets/lib/interfaceArt';
import { s } from '@dom111/element';
import { t } from 'i18next';

export class ChooseResearch extends Action {
  override build(): void {
    assetStore
      .spriteURL(interfaceSpriteKey('city/bulb'))
      .then((url) =>
        this.append(
          s(
            `<button class="btn-bare large chooseResearch" title="${t(
              'Actions.ChooseResearch.title'
            )}"><img src="${url}"></button>`
          )
        )
      );
  }
}

export default ChooseResearch;
