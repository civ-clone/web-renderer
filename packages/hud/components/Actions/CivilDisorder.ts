import { City } from '@civ-clone/ui-protocol/types';
import Action from './Action';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { interfaceSpriteKey } from '@civ-clone/ui-assets/lib/interfaceArt';

export class CivilDisorder extends Action {
  override build() {
    const city = this.value() as City;

    assetStore
      .spriteURL(interfaceSpriteKey('city/people_unhappy_m'))
      .then((url) =>
        this.append(
          s(
            `<button class="btn-bare civilDisorder" title="${t(
              'Actions.CivilDisorder.title',
              {
                city,
              }
            )}"><img src="${url}"></button>`
          )
        )
      );
  }
}

export default CivilDisorder;
