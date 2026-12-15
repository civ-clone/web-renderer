import Action from './Action';
import ActionWindow from '@civ-clone/ui-component-window/ActionWindow';
import { Notice as NoticeData, noticeOrder } from '../Notices';
import { PlayerAction } from '@civ-clone/ui-protocol/types';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import Transport from '@civ-clone/ui-client/Transport';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { heldNoticeData } from '@civ-clone/ui-client/components/lib/cityBuild';
import { currentOrderIcons } from '@civ-clone/ui-assets/lib/orderIcons';
import { s } from '@dom111/element';
import showCityAction from '../lib/showCityAction';
import showCityOnMapAction from '../lib/showCityOnMap';
import { t } from 'i18next';
import {
  followInterfaceArt,
  interfaceSpriteKey,
} from '@civ-clone/ui-assets/lib/interfaceArt';

const cityNotices = [
  'City.abandoned',
  'City.captured-from-us',
  'City.destroyed',
  'City.destroyed-by',
];

/**
 * A notice's title or body, as its window shows them: for the Next Turn button and the notification rows (#702, #416).
 *  As HTML, for the window, or as text for a text node (`asText`), where an escaped name would show as "O&#39;Brien"
 *  (#472, #855).
 */
export const noticeText = (
  notification: NoticeData['notification'],
  part: 'body' | 'title',
  asText = false
): string =>
  t(`${notification.key}.${part}`, {
    ...notification.data,
    ...heldNoticeData(notification),
    defaultValue: part === 'title' ? t('Notification.title') : undefined,
    ns: 'notification',
    skipOnVariables: false,
    ...(asText ? { interpolation: { escapeValue: false } } : {}),
  }) as unknown as string;

export class Notice extends Action {
  #portal: MapPortal;

  constructor(action: PlayerAction, portal: MapPortal, transport: Transport) {
    super(action, transport);

    this.#portal = portal;
  }

  override activate(): void {
    const notice = this.value() as unknown as NoticeData,
      { city, dismiss, unit } = notice,
      order = noticeOrder(notice);

    dismiss();

    // A notice that gives its unit an order (a promotion to choose): the unit is made active and given it, rather than
    //  a window saying so, woken first if it's sleeping or fortified, as choosing it from a stack does
    //  (`UnitStackChoice`, #482). Only a unit that can still move this turn: the worker takes orders only for those,
    //  and one without moves left isn't kept active. That one, and a unit that's gone since, have the window.
    if (order !== null && unit !== null && unit.moves.value > 0) {
      if (!unit.active) {
        this.transport().send('action', { name: 'InactiveUnit', id: unit.id });
      }

      this.#portal.emit('activate-unit', unit, order);

      this.complete();

      return;
    }

    new ActionWindow(this.text('title'), this.text('body'), {
      actions: city
        ? {
            showCity: showCityAction(city, this.#portal, this.transport()),
            showCityOnMap: showCityOnMapAction(city, this.#portal),
          }
        : {},
    });

    this.complete();
  }

  override build(): void {
    const { civilization, colours, notification } =
      this.value() as unknown as NoticeData;

    // A city we've lost is one of our cities on the map, with no size (#420).
    if (cityNotices.includes(notification.key)) {
      const button = s(
        `<button class="btn-bare notice" title="${this.text(
          'title'
        )}"><canvas width="16" height="16"></canvas></button>`
      );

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
    assetStore
      .spriteURL(interfaceSpriteKey('city/luxury'))
      .then((url) =>
        this.append(
          s(
            `<button class="btn-bare notice" title="${this.text(
              'title'
            )}"><img src="${url}"></button>`
          )
        )
      );
  }

  // Its title and body, as the notice's window shows them, or as text: the Next Turn button names it by its title (#702).
  text(part: 'body' | 'title', asText = false): string {
    return noticeText(
      (this.value() as unknown as NoticeData).notification,
      part,
      asText
    );
  }
}

export default Notice;
