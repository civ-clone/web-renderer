import {
  CitySectionColumn,
  CitySectionEntry,
  citySectionLines,
  citySections as shownCitySections,
  citySectionsIn,
} from '@civ-clone/ui-client/lib/citySections';
import { DrawEntry, drawLines } from './drawnLines';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import type { CityScreenContext } from '../City';
import { City as CityData } from '@civ-clone/ui-protocol/types';

// The plugins' sections (`client/lib/citySections`) drawn, for the interfaces' city screens.

export type { CitySectionColumn };

/** A section whose plugin draws it, given all the city screen's own context. */
export type CitySection = Pick<
  CitySectionEntry,
  'column' | 'order' | 'title'
> & {
  render: (city: CityData, context: CityScreenContext) => Node | null;
};

/** The plugins' sections, as this page has them: one that draws its own is given all the city screen's context. */
export const citySections = shownCitySections as Registry<
  Omit<CitySectionEntry, 'render'> & Partial<Pick<CitySection, 'render'>>
>;

/** A section as drawn for one city: its heading and what goes under it. */
export type DrawnCitySection = {
  content: Node;
  id: string;
  title: string;
};

/**
 * The plugins' sections for a city in one column (or both), in order, a name with a Civilopedia entry drawn by
 *  `drawEntry`. One that fails is logged and left out, so the rest of the screen is drawn.
 */
export const drawCitySections = (
  city: CityData,
  context: CityScreenContext,
  column: CitySectionColumn | null,
  drawEntry: DrawEntry
): DrawnCitySection[] =>
  citySectionsIn(column).flatMap(([id, section]): DrawnCitySection[] => {
    try {
      const lines = citySectionLines(section, city, context),
        content =
          lines === null
            ? section.render?.(city, context) ?? null
            : drawLines(lines, drawEntry, context.closesWithScreen);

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
