import Action from './Action';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { interfaceSpriteKey } from '@civ-clone/ui-assets/lib/interfaceArt';
import { s } from '@dom111/element';
import { t } from 'i18next';

// Its window is `openTradeRates` in `@civ-clone/ui-client/lib/tradeRates`.
export class AdjustTradeRates extends Action {
  override build(): void {
    // `Plus` is `tradeRatesKey` as `aria-keyshortcuts` writes it, where `+` joins keys.
    assetStore
      .spriteURL(interfaceSpriteKey('city/trade'))
      .then((url) =>
        this.append(
          s(
            `<button class="btn-bare adjustTradeRates small" aria-keyshortcuts="Plus" title="${t(
              'Actions.AdjustTradeRates.title'
            )}"><img src="${url}"></button>`
          )
        )
      );
  }
}

export default AdjustTradeRates;
