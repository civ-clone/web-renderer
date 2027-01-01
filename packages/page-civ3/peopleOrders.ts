import type {
  CitySectionContext,
  CitySectionEntry,
} from '@civ-clone/ui-client/lib/citySections';
import type { City } from '@civ-clone/ui-protocol/types';
import type { ShownLine } from '@civ-clone/ui-client/lib/shownLines';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';

// As `@civ-clone/ui-rules-civ3` sends it with each of the player's cities (`peopleOrders`).
type PeopleOrders = {
  hurry: number | null;
  draft: { _: string } | null;
  raze?: boolean;
  abandon?: boolean;
};

const ordersOf = (city: City): PeopleOrders | null =>
  (city as { peopleOrders?: PeopleOrders | null }).peopleOrders ?? null;

/** The orders themselves, each asked about first, as neither a citizen spent nor a city comes back. */
export const peopleOrderLines = (
  city: City,
  { transport }: Pick<CitySectionContext, 'transport'>
): ShownLine[] => {
  const {
      hurry = null,
      draft = null,
      raze = false,
      abandon = false,
    } = ordersOf(city) ?? {},
    // The rules' own actions, which the page's list of actions hasn't.
    send = (name: string): void =>
      transport.send('action', { name, id: city.id } as never),
    unit =
      draft === null
        ? ''
        : plainText(`${draft._}.name`, { defaultValue: draft._, ns: 'unit' });

  return [
    ...(hurry === null
      ? []
      : [
          {
            kind: 'command' as const,
            label: plainText('City.people.hurry', { count: hurry }),
            confirm: {
              title: plainText('City.people.hurry-title'),
              body: plainText('City.people.hurry-body', { count: hurry }),
            },
            run: () => send('HurryWithCitizens'),
          },
        ]),
    ...(draft === null
      ? []
      : [
          {
            kind: 'command' as const,
            label: plainText('City.people.draft', { unit }),
            confirm: {
              title: plainText('City.people.draft-title'),
              body: plainText('City.people.draft-body', { unit }),
            },
            run: () => send('DraftCitizen'),
          },
        ]),
    ...(
      [
        [raze, 'raze', 'RazeCity'],
        [abandon, 'abandon', 'AbandonCity'],
      ] as const
    )
      .filter(([offered]) => offered)
      .map(([, key, action]) => ({
        kind: 'command' as const,
        label: plainText(`City.people.${key}`),
        confirm: {
          title: plainText(`City.people.${key}`),
          body: plainText(`City.people.${key}-body`),
        },
        run: () => send(action),
      })),
  ];
};

/** The city screen's section for what its people can be ordered to do: there only while there's something. */
export const peopleOrdersSection: Omit<CitySectionEntry, 'render'> = {
  column: 'production',
  order: 20,
  title: () => t('City.people.title'),
  lines: peopleOrderLines,
};

export default peopleOrdersSection;
