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
export const noticeText = (
  notification: Notification,
  part: 'body' | 'title',
  asText = false
): string =>
  (asText ? plainText : t)(`${notification.key}.${part}`, {
    ...notification.data,
    ...heldNoticeData(notification),
    ...offeredNoticeData(notification),
    defaultValue: part === 'title' ? t('Notification.title') : undefined,
    ns: 'notification',
    skipOnVariables: false,
  }) as unknown as string;

export default noticeText;
