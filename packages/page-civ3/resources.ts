import {
  closeWithView,
  registerReport,
  reports,
} from '@civ-clone/ui-client/lib/reports';
import { Opened, closesWithGame } from '@civ-clone/ui-platform/lib/opened';
import type { GameScope } from '@civ-clone/ui-platform/lib/registry';
import PluginRequest from '@civ-clone/ui-protocol/Requests/PluginRequest';
import type {
  PicturedText,
  ShownLine,
} from '@civ-clone/ui-client/lib/shownLines';
import type Transport from '@civ-clone/ui-client/Transport';
import noticeLinks from '@civ-clone/ui-client/lib/noticeLinks';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import { whileOpen } from '@civ-clone/ui-client/lib/mainMenu';

// As `@civ-clone/ui-rules-civ3` answers `civ3:resources` (its `resources.ts`).
export type ToldResource = {
  name: string;
  kind: 'luxury' | 'strategic';
  held: number;
  lent: number;
  borrowed: number;
  unjoined: number;
  ranOut: number;
};

export type ToldResources = { resources: ToldResource[] };

const words = (key: string, data: Record<string, unknown> = {}): string =>
    plainText(`Resources.${key}`, data),
  kinds = ['strategic', 'luxury'] as const;

// What there is to say of a resource beyond how many sources of it there are: nothing, mostly.
const remarks = (resource: ToldResource): PicturedText[] =>
  (['ranOut', 'unjoined', 'lent', 'borrowed'] as const)
    .filter((what) => resource[what] > 0)
    .map((what) => ({
      text: words(what, { count: resource[what] }),
      tone: what === 'ranOut' || what === 'unjoined' ? 'negative' : null,
    }));

/** What the player has of each resource they know of: the strategic ones, then the luxuries. */
export const resourceLines = ({ resources }: ToldResources): ShownLine[] => {
  const tables = kinds.flatMap((kind): ShownLine[] => {
    const ofKind = resources.filter((resource) => resource.kind === kind);

    return ofKind.length === 0
      ? []
      : [
          { kind: 'heading', text: words(kind) },
          {
            kind: 'table',
            label: words(kind),
            columns: [words('resource'), words('sources'), words('remarks')],
            rows: ofKind.map((resource) => ({
              cells: [
                t(`Feature.${resource.name}.name`, { ns: 'world' }),
                // None left of what they had, or have with nothing joining it, is bad news: none of what they never had isn't.
                {
                  amount: resource.held,
                  tone:
                    resource.held === 0 &&
                    resource.ranOut + resource.unjoined > 0
                      ? 'negative'
                      : null,
                },
                remarks(resource),
              ],
            })),
          },
        ];
  });

  return [
    { kind: 'text', text: words(tables.length === 0 ? 'none' : 'about') },
    ...tables,
  ];
};

// The report, which makes way for it opened again, as what it says may be old by then.
let shown: Opened | null = null;

/** The Resources report, which asks for what it says as it's opened. */
export const openResources = async (transport: Transport): Promise<void> => {
  const stillInGame = whileOpen(),
    told = await transport
      .request(new PluginRequest<ToldResources>('civ3:resources', null))
      .catch((error) => {
        console.error(error);

        return null;
      });

  // The game was left meanwhile, or a watcher asked, who isn't answered.
  if (!stillInGame() || told === null) {
    return;
  }

  shown?.close();
  shown = reports.current().lines({
    id: 'resourcesReport',
    title: words('title'),
    lines: resourceLines(told),
    transport,
  });
  closesWithGame(shown);
  closeWithView(shown);
};

export default (scope: GameScope): void => {
  registerReport(scope, 'resourcesReport', {
    label: 'Resources.title',
    group: 'reports',
    // It's asked for first, so there's nothing open yet.
    open: ({ transport }) => {
      void openResources(transport);

      return null;
    },
  });
  // From the notice that a deposit has run out.
  scope.register(noticeLinks, 'resourcesReport', ({ key }, { transport }) =>
    key.startsWith('Civ3.ran-out')
      ? {
          label: words('title'),
          does: () => void openResources(transport),
        }
      : null
  );
};
