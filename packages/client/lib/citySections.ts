import { City } from '@civ-clone/ui-protocol/types';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { ShownLine } from './shownLines';
import Transport from '../Transport';

// The sections a game's plugins add to the city screen (#166): what each says, as data an interface draws (#2184).

/** Which side of the city screen a section goes on: with the city's yields, or with what it builds. */
export type CitySectionColumn = 'yields' | 'production';

/** What a section is worked out with: `readOnly`, as for a rival's city, where nothing can be changed. */
export type CitySectionContext = {
  readOnly: boolean;
  transport: Transport;
};

/**
 * A section of the city screen, such as a city's faith. Each interface draws it its own way, with `title` as its
 *  heading, after its own sections in that `column`, in `order`, lowest first. `lines` says what goes under the
 *  heading, or nothing for a city it has nothing to show for; a city that can't be changed shows none of its commands.
 *  Or a DOM page's plugin draws that itself (`render`), given the city screen's own context.
 */
export type CitySectionEntry = {
  column: CitySectionColumn;
  order: number;
  title: (city: City) => string;
  lines?: (city: City, context: CitySectionContext) => ShownLine[] | null;
  // A method, so that one which asks for more of the city screen's context (`CitySection`) is still one of these.
  render?(city: City, context: CitySectionContext): object | null;
};

const columns: CitySectionColumn[] = ['yields', 'production'];

export const citySections = new Registry<CitySectionEntry>(
  'city screen section',
  (section, id): void => {
    const { column, lines, order, render, title } = (section ??
      {}) as Partial<CitySectionEntry>;

    if (!columns.includes(column as CitySectionColumn)) {
      throw new TypeError(`${id}'s column must be one of ${columns}.`);
    }

    if (!Number.isFinite(order)) {
      throw new TypeError(`${id}'s order must be a number.`);
    }

    if (typeof title !== 'function') {
      throw new TypeError(`${id} must have a title function.`);
    }

    if (
      (lines === undefined) === (render === undefined) ||
      typeof (lines ?? render) !== 'function'
    ) {
      throw new TypeError(
        `${id} must have a lines or a render function, and not both.`
      );
    }
  }
);

/** The sections there are, in one column (or both), in order. */
export const citySectionsIn = (
  column: CitySectionColumn | null = null
): [string, CitySectionEntry][] =>
  citySections
    .entries()
    .filter(([, section]) => column === null || section.column === column)
    .sort(([, a], [, b]) => a.order - b.order);

/** What a section that gives its lines says of `city`, or null where there's nothing to show. */
export const citySectionLines = (
  { lines }: Pick<CitySectionEntry, 'lines'>,
  city: City,
  { readOnly, transport }: CitySectionContext
): ShownLine[] | null => {
  const shown = (lines?.(city, { readOnly, transport }) ?? []).filter(
    ({ kind }) => !readOnly || kind !== 'command'
  );

  return shown.length > 0 ? shown : null;
};

export default citySections;
