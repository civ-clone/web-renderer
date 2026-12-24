import { Notification } from '../game/NotificationQueue';
import { heldNoticeData } from '../components/lib/cityBuild';
import { offeredNoticeData } from './offerText';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';

/**
 * A notice's title or body, as its window shows them: for the Next Turn button and the notification rows (#702, #416).
 *  As HTML, for the window, or as text for a text node (`asText`), where an escaped name would show as "O&#39;Brien"
 *  (#472, #855).
 */
// What i18next reads as how to fill the text in, which a notice's data is never to say: it comes from the worker, and
//  through it from a save file or another person's page (#2128), and the title goes into markup.
const withoutOptions = (data: unknown): { [name: string]: unknown } => {
  const {
    interpolation,
    lng,
    lngs,
    fallbackLng,
    replace,
    postProcess,
    returnObjects,
    returnDetails,
    keySeparator,
    nsSeparator,
    ...rest
  } = (typeof data === 'object' && data !== null ? data : {}) as {
    [name: string]: unknown;
  };

  return rest;
};

export const noticeText = (
  notification: Notification,
  part: 'body' | 'title',
  asText = false
): string =>
  (asText ? plainText : t)(`${notification.key}.${part}`, {
    ...withoutOptions(notification.data),
    ...heldNoticeData(notification),
    ...offeredNoticeData(notification),
    defaultValue: part === 'title' ? t('Notification.title') : undefined,
    ns: 'notification',
    skipOnVariables: false,
  }) as unknown as string;

export default noticeText;
