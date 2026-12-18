import { Element, s } from '@dom111/element';
import GameOptionsRegistry, {
  instance as defaultOptions,
} from '@civ-clone/ui-platform/GameOptionsRegistry';
import {
  keepSectionCollapsed,
  sectionCollapsed,
} from '@civ-clone/ui-platform/lib/collapsedSections';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';

// Fired on the section when it's collapsed or expanded, for content that waits to be seen (the Power list, #701).
export const toggleEvent = 'sidebar-section-toggle';

export type SidebarSectionSettings = {
  // Collapsed until the player opens it, as the Cities and Power sections are (#700, #701).
  collapsedByDefault?: boolean;
};

/**
 * A titled part of the sidebar that can be collapsed (#697). The heading is a button, so a click, Enter or Space
 *  toggles it, and the choice outlives a reload. One collapsed by default stays so until the player opens it.
 */
export class SidebarSection extends Element {
  #body: HTMLElement;
  #collapsedByDefault: boolean;
  #key: string;
  #options: GameOptionsRegistry;
  #toggle: HTMLButtonElement;

  constructor(
    key: string,
    title: string,
    content: Node[],
    options: GameOptionsRegistry = defaultOptions,
    { collapsedByDefault = false }: SidebarSectionSettings = {}
  ) {
    const bodyId = `sidebar-section-${key}`;

    super(
      s(
        `<section class="sidebar-section" data-section="${key}"><h2><button type="button" class="btn-bare" aria-controls="${bodyId}"></button></h2><div class="body" id="${bodyId}"></div></section>`
      )
    );

    this.#collapsedByDefault = collapsedByDefault;
    this.#key = key;
    this.#options = options;
    this.#toggle = this.element().querySelector('button') as HTMLButtonElement;
    this.#body = this.element().querySelector('.body') as HTMLElement;

    // As text: a heading is a translation, not markup.
    this.#toggle.textContent = title;
    this.#toggle.insertAdjacentHTML('afterbegin', glyph('disclosure'));
    this.#body.append(...content);

    this.#toggle.addEventListener('click', () =>
      this.setCollapsed(!this.collapsed())
    );

    this.#show(sectionCollapsed(key, collapsedByDefault, options));
  }

  body(): HTMLElement {
    return this.#body;
  }

  collapsed(): boolean {
    return this.#toggle.getAttribute('aria-expanded') === 'false';
  }

  setCollapsed(collapsed: boolean): void {
    this.#show(collapsed);

    keepSectionCollapsed(
      this.#key,
      this.#collapsedByDefault,
      collapsed,
      this.#options
    );

    this.element().dispatchEvent(new Event(toggleEvent));
  }

  #show(collapsed: boolean): void {
    this.#toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    this.#body.hidden = collapsed;
  }
}

export default SidebarSection;
