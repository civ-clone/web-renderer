// About civ.one: what the project is, what it's for, how it got here, and where to find it. Opened from the main
//  menu's footer, beside the release notes. The history is told by period, as civ-clone's HISTORY.md tells it at
//  length; it gives no counts, which would go stale between releases.

import Window from '@civ-clone/ui-component-window/Window';
import { s } from '@dom111/element';
import { t } from 'i18next';

// The aims, as the project's README has them.
const AIMS = ['clone', 'extensible', 'renderer', 'plugins'] as const;

// The periods of the history, oldest first, each a translation key under `About.history`.
const HISTORY = [
  '2016',
  '2017',
  '2018',
  '2020',
  '2021',
  '2022',
  '2023',
  '2026-spring',
  '2026-autumn',
  '2026-november',
  '2026-december',
] as const;

// Where to find out more, or get involved.
const LINKS: [key: string, href: string][] = [
  ['source', 'https://github.com/civ-clone/civ-clone'],
  ['history', 'https://github.com/civ-clone/civ-clone/blob/master/HISTORY.md'],
  ['issues', 'https://github.com/civ-clone/web-renderer/issues'],
  ['discussions', 'https://github.com/civ-clone/civ-clone/discussions'],
  [
    'forum',
    'https://forums.civfanatics.com/threads/yet-anther-clone.680494/latest',
  ],
];

const text = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  content: string
): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);

  element.textContent = content;

  return element;
};

const list = (items: Node[]): HTMLUListElement => {
  const element = document.createElement('ul');

  element.append(
    ...items.map((item) => {
      const entry = document.createElement('li');

      entry.append(item);

      return entry;
    })
  );

  return element;
};

const section = (heading: string, ...content: Node[]): HTMLElement =>
  s(
    '<section class="about-section"></section>',
    text('h4', heading),
    ...content
  );

const link = (key: string, href: string): HTMLAnchorElement => {
  const element = text('a', t(`About.link.${key}`));

  element.href = href;
  element.target = '_blank';
  element.rel = 'noopener noreferrer';
  element.append(
    ' ',
    s(`<span class="visually-hidden">${t('About.new-tab')}</span>`)
  );

  return element;
};

let open: AboutWindow | null = null;

export class AboutWindow extends Window {
  constructor() {
    super(
      t('About.title'),
      s(
        '<div class="about-body"></div>',
        text('p', t('About.intro')),
        section(
          t('About.heading.aims'),
          list(AIMS.map((aim) => text('span', t(`About.aim.${aim}`))))
        ),
        section(
          t('About.heading.history'),
          s(
            '<dl class="about-history"></dl>',
            ...HISTORY.flatMap((period) => [
              text('dt', t(`About.history.${period}.when`)),
              text('dd', t(`About.history.${period}.what`)),
            ])
          )
        ),
        section(
          t('About.heading.links'),
          list(LINKS.map(([key, href]) => link(key, href)))
        )
      ),
      { classes: 'about' }
    );

    open = this;

    this.on('close', () => {
      if (open === this) {
        open = null;
      }
    });
  }

  /** Opens About, or brings the one open to the front. */
  static open(): AboutWindow {
    if (open !== null && open.element().isConnected) {
      open.element().focus();

      return open;
    }

    return new AboutWindow();
  }
}

export default AboutWindow;
