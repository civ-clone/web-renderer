import { NoticeAnswer } from './messages';
import { Notification } from '../game/NotificationQueue';
import { PluginReportContext } from './pluginReports';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

// Where a held notice can lead, as a game's plugin has it: a button beside its OK, as a notice about a city state has one
//  that opens that city state's window.

/**
 * A plugin's button for `notification`, or null where it has none for it: what it's called, as text in the player's
 *  language, and what it does once the notice has gone.
 */
export type NoticeLink = (
  notification: Notification,
  context: PluginReportContext
) => Required<Pick<NoticeAnswer, 'label' | 'does'>> | null;

export const noticeLinks = new Registry<NoticeLink>(
  'notice link',
  (link, id): void => {
    if (typeof link !== 'function') {
      throw new TypeError(`${id} must be a function.`);
    }
  }
);

/** Every plugin's button for `notification`. One that fails is logged, and left out: the notice is still to be read. */
export const linksFrom = (
  notification: Notification,
  context: PluginReportContext
): NoticeAnswer[] =>
  noticeLinks.entries().flatMap(([id, link]) => {
    try {
      return link(notification, context) ?? [];
    } catch (error) {
      console.error(`${id} couldn't say where a notice leads:`, error);

      return [];
    }
  });

export default noticeLinks;
