import { h } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';

/** A tab: its name, and its rows. */
export interface OptionTab {
  id: string;
  label: string;
  rows: HTMLElement[];
}

// The tab last chosen, for the page: Options opens on it again.
let chosen: string | null = null;

/** Forgets the tab last chosen, for tests. */
export const forgetOptionTab = (): void => {
  chosen = null;
};

/**
 * Tabs, each showing its rows: a tab with none isn't shown. The panels share one place, so the window keeps the size
 *  of the largest rather than jumping as tabs are chosen. A tab is chosen by a click, or the arrow keys, Home and End
 *  in the tab list, as a tab list's keys go, and Options opens on the tab last chosen while the page lasts.
 */
export const optionTabs = (name: string, tabs: OptionTab[]): HTMLElement[] => {
  const shown = tabs.filter(({ rows }) => rows.length > 0),
    list = s(
      `<div class="option-tabs" role="tablist" aria-label="${name}"></div>`
    ),
    panels = s('<div class="option-panels"></div>'),
    buttons: HTMLButtonElement[] = [],
    sections: HTMLElement[] = [],
    choose = (index: number, focus: boolean = false): void => {
      buttons.forEach((button, i): void => {
        const on = i === index;

        button.setAttribute('aria-selected', String(on));
        button.setAttribute('tabindex', on ? '0' : '-1');
        sections[i].toggleAttribute('hidden', !on);
      });

      chosen = shown[index].id;

      if (focus) {
        buttons[index].focus();
      }
    };

  shown.forEach(({ id, label, rows }, index): void => {
    const button = s<HTMLButtonElement>(
        `<button type="button" class="btn-bare" role="tab" id="option-tab-${id}" aria-controls="option-panel-${id}">${label}</button>`
      ),
      section = s(
        `<div class="option-panel" role="tabpanel" id="option-panel-${id}" aria-labelledby="option-tab-${id}"></div>`,
        ...rows
      );

    list.append(h(button, { click: () => choose(index) }));
    panels.append(section);
    buttons.push(button);
    sections.push(section);
  });

  h(list, {
    keydown: (event: KeyboardEvent): void => {
      const at = buttons.findIndex(
          (button) => button.getAttribute('aria-selected') === 'true'
        ),
        to =
          event.key === 'ArrowRight'
            ? (at + 1) % buttons.length
            : event.key === 'ArrowLeft'
            ? (at - 1 + buttons.length) % buttons.length
            : event.key === 'Home'
            ? 0
            : event.key === 'End'
            ? buttons.length - 1
            : null;

      if (to === null) {
        return;
      }

      event.preventDefault();
      choose(to, true);
    },
  });

  if (shown.length === 0) {
    return [];
  }

  const last = shown.findIndex(({ id }) => id === chosen);

  choose(last === -1 ? 0 : last);

  return [list, panels];
};

export default optionTabs;
