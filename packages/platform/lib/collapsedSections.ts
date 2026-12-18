// Which titled sections the player has collapsed (#697), kept with the options like the others (#343), apart from how a
//  section is drawn (#2183).

import GameOptionsRegistry, {
  instance as defaultOptions,
} from '../GameOptionsRegistry';

// The option holding the keys of the collapsed sections, and the one holding the keys of the sections that start
//  collapsed but have been opened (#700, #701). Apart, as players already have the first stored, so neither changes what
//  the other means.
const COLLAPSED = 'sidebarCollapsed',
  EXPANDED = 'sidebarExpanded';

type Options = Pick<GameOptionsRegistry, 'get' | 'set'>;

const keysIn = (option: string, options: Options): string[] => {
  const kept = options.get(option, []);

  return Array.isArray(kept) ? kept : [];
};

/** Whether the section `key` is collapsed. One collapsed `byDefault` is until the player opens it. */
export const sectionCollapsed = (
  key: string,
  byDefault: boolean,
  options: Options = defaultOptions
): boolean =>
  byDefault
    ? !keysIn(EXPANDED, options).includes(key)
    : keysIn(COLLAPSED, options).includes(key);

/** Keeps whether it is. One that starts collapsed keeps being open; any other, being collapsed. */
export const keepSectionCollapsed = (
  key: string,
  byDefault: boolean,
  collapsed: boolean,
  options: Options = defaultOptions
): void => {
  const [option, listed] = byDefault
      ? [EXPANDED, !collapsed]
      : [COLLAPSED, collapsed],
    others = keysIn(option, options).filter((other) => other !== key);

  options.set(option, listed ? [...others, key] : others);
};
