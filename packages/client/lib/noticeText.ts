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
//  through it from a save file or another person's page (#2128). A count is a notice's to give, as a number: the
//  words to use for it, and the text to fall back to, are not. Nor is a context, but as plain words: letters, joined
//  by hyphens (`done`, `war-by-us`, `Gold`). All that can do is pick another of the notice's own texts
//  (`Deals.ended.title_done`), or of a text that one names (`$t(…)`), which is the page's own too.
const options = new Set([
    'fallbackLng',
    'interpolation',
    'joinArrays',
    'keySeparator',
    'lng',
    'lngs',
    'ns',
    'nsSeparator',
    'ordinal',
    'postProcess',
    'replace',
    'returnDetails',
    'returnObjects',
  ]),
  withoutOptions = (data: unknown): { [name: string]: unknown } =>
    Object.fromEntries(
      Object.entries(
        typeof data === 'object' && data !== null ? data : {}
      ).filter(
        ([name, value]) =>
          !options.has(name) &&
          !name.startsWith('defaultValue') &&
          (name !== 'count' || typeof value === 'number') &&
          (name !== 'context' ||
            (typeof value === 'string' &&
              /^[A-Za-z]+(-[A-Za-z]+)*$/.test(value)))
      )
    );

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

/**
 * A text's paragraphs: what a blank line parts, each as its own. A text without one is given back as a text, for whatever
 *  shows it to set as it always has.
 */
export const paragraphs = (text: string): string | string[] => {
  const parts = text
    .split(/\n[^\S\n]*\n\s*/)
    .map((part) => part.trim())
    .filter((part) => part !== '');

  return parts.length > 1 ? parts : parts[0] ?? '';
};

/** A notice's body, in its paragraphs (`paragraphs`): a story told over several is shown as it was written (#2124). */
export const noticeBody = (notification: Notification): string | string[] =>
  paragraphs(noticeText(notification, 'body', true));

export default noticeText;
