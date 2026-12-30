import { Notification } from '../game/NotificationQueue';
import { PluginReportContext } from './pluginReports';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { Story } from './stories';

// Which held notices are stories (#2475), and what goes with each. Worked out on the page as the notice is opened, as
//  where it leads is (`noticeLinks`), and never sent with it: a notice's data can come from another person's page.

/** A notice as a story, with the text to tell it in where that isn't the notice's own. */
export type ToldNotice = Story & { text?: string };

/** What `notification` is as a story, or null where it isn't one of this teller's. */
export type NoticeStory = (
  notification: Notification,
  context: PluginReportContext
) => ToldNotice | null;

export const noticeStories = new Registry<NoticeStory>(
  'notice story',
  (story, id): void => {
    if (typeof story !== 'function') {
      throw new TypeError(`${id} must be a function.`);
    }
  }
);

/** The first story there is for `notification`, or null: a plain notice. One that fails is logged and passed over. */
export const storyOf = (
  notification: Notification,
  context: PluginReportContext
): ToldNotice | null => {
  for (const [id, tell] of noticeStories.entries()) {
    try {
      const story = tell(notification, context);

      if (story !== null) {
        return story;
      }
    } catch (error) {
      console.error(`${id} couldn't tell a notice as a story:`, error);
    }
  }

  return null;
};

export default noticeStories;
