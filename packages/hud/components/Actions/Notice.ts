import Action from './Action';
import { Notice as NoticeData } from '@civ-clone/ui-client/game/Notices';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { currentOrderIcons } from '@civ-clone/ui-assets/lib/orderIcons';
import { noticeText } from '@civ-clone/ui-client/lib/noticeText';
import { s } from '@dom111/element';
import {
  followInterfaceArt,
  interfaceSpriteKey,
} from '@civ-clone/ui-assets/lib/interfaceArt';

const cityNotices = [
  'City.abandoned',
  'City.captured-from-us',
  'City.destroyed',
  'City.destroyed-by',
  'Diplomat.incited.independence',
];

export class Notice extends Action {
  override build(): void {
    const { civilization, colours, notification } =
      this.value() as unknown as NoticeData;

    // A city we've lost is one of our cities on the map, with no size (#420).
    if (cityNotices.includes(notification.key)) {
      const button = s(
        '<button class="btn-bare notice"><canvas width="16" height="16"></canvas></button>'
      ) as HTMLElement;

      // As text, never as markup: what a notice says can have come from a save file (#2128).
      button.title = noticeText(notification, 'title', true);

      this.append(button);

      // Not in the page yet, so drawn for the 16px the stylesheet shows it at, on this screen.
      const icons = currentOrderIcons(),
        canvas = button.querySelector('canvas')!,
        drawCity = (): void =>
          icons.draw(canvas, icons.lostCity(colours, civilization));

      drawCity();
      // Again as the sprites change, in a game with art of its own (`followInterfaceArt`).
      followInterfaceArt(canvas, drawCity);

      return;
    }

    // TODO: an icon per notice, e.g. the Wonder's own, once those are extracted (#64).
    assetStore.spriteURL(interfaceSpriteKey('city/luxury')).then((url) => {
      const button = s(
        `<button class="btn-bare notice"><img src="${url}"></button>`
      ) as HTMLElement;

      button.title = noticeText(notification, 'title', true);

      this.append(button);
    });
  }
}

export default Notice;
