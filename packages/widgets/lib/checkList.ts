import { s } from '@dom111/element';
import { t } from 'i18next';

/** One thing of several to do, and whether it's done. */
export type Check = { text: string; done: boolean };

/**
 * What there is to do, a line each with a box that is ticked once it's done. It is read and not pressed, so the boxes
 *  are drawn as the checkboxes are (`_controls.scss`) and are none: a screen reader is told Done or To do. What each
 *  says is set as text. Its `role` is said, as Safari takes a list with no bullets for none.
 */
export const checkList = (checks: Check[]): HTMLElement =>
  s(
    '<ul class="check-list" role="list"></ul>',
    ...checks.map(({ text, done }) => {
      const mark = s('<span class="check-mark" role="img"></span>');

      mark.setAttribute(
        'aria-label',
        t(done ? 'CheckList.done' : 'CheckList.to-do')
      );
      mark.classList.toggle('checked', done);

      return s('<li></li>', mark, s('<span></span>', text));
    })
  );

export default checkList;
