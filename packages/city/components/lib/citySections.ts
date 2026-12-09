import type { CityScreenContext } from '../City';
import { City as CityData } from '@civ-clone/ui-protocol/types';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

/** Which side of the city screen a section goes on: with the city's yields, or with what it builds. */
export type CitySectionColumn = 'yields' | 'production';

/**
 * A section a game's plugin adds to the city screen (#166), such as a city's faith. Each interface draws it its own
 *  way, with `title` as its heading, after its own sections in that `column`, in `order`, lowest first. `render` draws
 *  what goes under the heading, or nothing for a city it has nothing to show for.
 */
export type CitySection = {
  column: CitySectionColumn;
  order: number;
  render: (city: CityData, context: CityScreenContext) => Node | null;
  title: (city: CityData) => string;
};

const columns: CitySectionColumn[] = ['yields', 'production'];

export const citySections = new Registry<CitySection>(
  'city screen section',
  (section, id): void => {
    const { column, order, render, title } = (section ??
      {}) as Partial<CitySection>;

    if (!columns.includes(column as CitySectionColumn)) {
      throw new TypeError(`${id}'s column must be one of ${columns}.`);
    }

    if (!Number.isFinite(order)) {
      throw new TypeError(`${id}'s order must be a number.`);
    }

    if (typeof render !== 'function' || typeof title !== 'function') {
      throw new TypeError(`${id} must have a render and a title function.`);
    }
  }
);

/** A section as drawn for one city: its heading and what goes under it. */
export type DrawnCitySection = {
  content: Node;
  id: string;
  title: string;
};

/**
 * The plugins' sections for a city in one column (or both), in order. One that fails is logged and left out, so the
 *  rest of the screen is drawn.
 */
export const drawCitySections = (
  city: CityData,
  context: CityScreenContext,
  column: CitySectionColumn | null = null
): DrawnCitySection[] =>
  citySections
    .entries()
    .filter(([, section]) => column === null || section.column === column)
    .sort(([, a], [, b]) => a.order - b.order)
    .flatMap(([id, section]): DrawnCitySection[] => {
      try {
        const content = section.render(city, context);

        if (content === null) {
          return [];
        }

        if (!(content instanceof Node)) {
          throw new TypeError(`${String(content)} is no node.`);
        }

        const title = section.title(city);

        if (typeof title !== 'string') {
          throw new TypeError(`${String(title)} is no title.`);
        }

        return [{ content, id, title }];
      } catch (error) {
        console.error(`The ${id} city section couldn't be drawn:`, error);

        return [];
      }
    });

export default citySections;
