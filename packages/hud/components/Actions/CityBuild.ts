import { CityBuild as CityBuildObject } from '@civ-clone/ui-protocol/types';
import Action from './Action';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { interfaceSpriteKey } from '@civ-clone/ui-assets/lib/interfaceArt';

export class CityBuild extends Action {
  override build(): void {
    const cityBuild = this.value();

    assetStore.spriteURL(interfaceSpriteKey('city/production')).then((url) =>
      this.append(
        s(
          `<button class="btn-bare large cityBuild" title="${t(
            'Actions.CityBuildSelectionWindow.title',
            {
              city: cityBuild.city,
            }
          )}"><img src="${url}"></button>`
        )
      )
    );
  }

  override value(): CityBuildObject {
    return super.value() as CityBuildObject;
  }
}

export default CityBuild;
