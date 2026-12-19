import Action from './Action';
import { PutOffer, offerText } from '@civ-clone/ui-client/lib/offerText';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { interfaceSpriteKey } from '@civ-clone/ui-assets/lib/interfaceArt';
import { s } from '@dom111/element';

/** What another person offers the player (#1835): somebody come to see them, and what they offer. */
export class AnswerOffer extends Action {
  override build(): void {
    const title = offerText(this.value() as unknown as PutOffer);

    assetStore
      .spriteURL(interfaceSpriteKey('city/people_content_m'))
      .then((url) => {
        const button = s<HTMLButtonElement>(
          `<button type="button" class="btn-bare answerOffer"><img src="${url}"></button>`
        );

        button.title = title;
        this.append(button);
      });
  }
}

export default AnswerOffer;
