import { Opened, closesWithGame } from '@civ-clone/ui-platform/lib/opened';
import {
  closeWithView,
  registerReport,
  reports,
} from '@civ-clone/ui-client/lib/reports';
import type { GameScope } from '@civ-clone/ui-platform/lib/registry';
import PluginRequest from '@civ-clone/ui-protocol/Requests/PluginRequest';
import type { ShownLine } from '@civ-clone/ui-client/lib/shownLines';
import type Transport from '@civ-clone/ui-client/Transport';
import { cityNameText } from '@civ-clone/ui-client/components/lib/city';
import { civilizationPlural } from '@civ-clone/ui-client/lib/names';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { playerActions } from '@civ-clone/ui-client/lib/playerActions';
import { whileOpen } from '@civ-clone/ui-client/lib/mainMenu';

// As `@civ-clone/ui-rules-civ3` answers `civ3:agents` (its `espionage.ts`).
type ToldOption = { caution: string; gold: number; chance: number | null };

type ToldCity = { id: string; name: string; civilization: string };

export type ToldMission = {
  name: string;
  /** The city it's done in, where that's picked: the rest are done in the capital, which the player may not have seen. */
  city: ToldCity | null;
  options: ToldOption[];
};

export type ToldRival = {
  id: string;
  civilization: string;
  agent: string | null;
  isWatching: boolean;
  missions: ToldMission[];
};

/** What the page asks for: the rules check it again. */
export type AgentOrder = {
  name: 'SendAgent';
  id: string;
  mission: string;
  city: string | null;
  caution: string;
  /** What it was said to cost: it isn't done for more. */
  gold: number;
  /** The chance it was said to have, where that's known. */
  chance: number | null;
};

/** What the worker part answers: whom there is somebody to send against, what gold there is, and whether they'd go now. */
export type ToldAgents = {
  rivals: ToldRival[];
  gold: number;
  isOnTurn: boolean;
};

const nameOf = ({ name, civilization }: ToldCity): string =>
    cityNameText({
      name,
      originalPlayer: { civilization: { _: civilization } },
    } as never),
  words = (key: string, data: Record<string, unknown> = {}): string =>
    plainText(`Agents.${key}`, data);

// Each way of doing a mission: how carefully, where that's a choice, for how much and with what chance.
const optionLabel = (
    { name, options }: ToldMission,
    { caution, chance, gold }: ToldOption
  ): string =>
    words(
      `option-${
        options.length === 1
          ? chance === null || chance === 100
            ? 'sure'
            : 'chance'
          : 'careful'
      }`,
      {
        does: words(`mission.${name}.does`),
        caution: words(`caution.${caution}`),
        gold,
        chance,
      }
    ),
  missionLines = (
    rival: ToldRival,
    mission: ToldMission,
    { gold, isOnTurn }: ToldAgents,
    order: (order: AgentOrder) => void
  ): ShownLine[] => [
    { kind: 'heading', text: words(`mission.${mission.name}.title`) },
    { kind: 'text', text: words(`mission.${mission.name}.about`) },
    ...mission.options.map(
      (option): ShownLine => ({
        kind: 'command',
        label: optionLabel(mission, option),
        disabled: !isOnTurn || option.gold > gold,
        run: () =>
          order({
            name: 'SendAgent',
            id: rival.id,
            mission: mission.name,
            city: mission.city?.id ?? null,
            caution: option.caution,
            gold: option.gold,
            chance: option.chance,
          }),
      })
    ),
  ];

const standing = (told: ToldAgents): ShownLine[] => [
  ...(told.isOnTurn
    ? []
    : [{ kind: 'text', text: words('not-now') } as ShownLine]),
  {
    kind: 'fact',
    label: words('treasury'),
    value: words('gold', { gold: told.gold }),
  },
];

/** What can be done in one of a civilization's cities. */
export const cityLines = (
  rival: ToldRival,
  city: string,
  told: ToldAgents,
  order: (order: AgentOrder) => void
): ShownLine[] => [
  ...standing(told),
  ...rival.missions
    .filter((mission) => mission.city?.id === city)
    .flatMap((mission) => missionLines(rival, mission, told, order)),
];

/** What can be done against a civilization: what is done in its capital, then its cities, each of which opens its own. */
export const rivalLines = (
  rival: ToldRival,
  told: ToldAgents,
  order: (order: AgentOrder) => void,
  openCity: (city: string, name: string) => void
): ShownLine[] => {
  const inCities = rival.missions.flatMap(({ name, city }) =>
      city === null ? [] : [{ name, city }]
    ),
    cities = [...new Map(inCities.map(({ city }) => [city.id, city]))];

  return [
    ...standing(told),
    {
      kind: 'fact',
      label: words('agent'),
      value: words(`agent-${rival.agent ?? 'none'}`),
    },
    ...(rival.isWatching
      ? [{ kind: 'text', text: words('watching') } as ShownLine]
      : []),
    ...rival.missions
      .filter(({ city }) => city === null)
      .flatMap((mission) => missionLines(rival, mission, told, order)),
    ...(cities.length === 0
      ? []
      : ([
          { kind: 'heading', text: words('cities') },
          {
            kind: 'table',
            label: words('cities'),
            columns: [words('city'), words('city-missions')],
            rows: cities.map(([id, city]) => ({
              cells: [
                nameOf(city),
                inCities
                  .filter(({ city }) => city.id === id)
                  .map(({ name }) => words(`mission.${name}.title`))
                  .join(', '),
              ],
              open: () => openCity(id, nameOf(city)),
            })),
          },
        ] as ShownLine[])),
  ];
};

/** Everybody there is somebody to send against. */
export const rivalTable = (
  { rivals }: ToldAgents,
  open: (rival: ToldRival) => void
): ShownLine[] =>
  rivals.length === 0
    ? [{ kind: 'text', text: words('nobody') }]
    : [
        {
          kind: 'table',
          label: words('title'),
          columns: [words('civilization'), words('agent')],
          rows: rivals.map((rival) => ({
            cells: [
              civilizationPlural(rival.civilization),
              words(`agent-${rival.agent ?? 'none'}`),
            ],
            open: () => open(rival),
          })),
        },
      ];

const asked = (transport: Transport): Promise<ToldAgents | null> =>
  transport
    .request(new PluginRequest<ToldAgents>('civ3:agents', null))
    .catch((error) => {
      console.error(error);

      return null;
    });

/** Whether what `order` asks for can still be done and paid for, for no more than it was said to cost and with no less of a chance. */
export const stillStands = (told: ToldAgents, order: AgentOrder): boolean =>
  told.isOnTurn &&
  told.rivals
    .filter(({ id }) => id === order.id)
    .flatMap(({ missions }) => missions)
    .filter(
      ({ city, name }) =>
        name === order.mission && (city?.id ?? null) === order.city
    )
    .flatMap(({ options }) => options)
    .some(
      ({ caution, chance, gold }) =>
        caution === order.caution &&
        gold <= Math.min(order.gold, told.gold) &&
        (chance ?? 0) >= (order.chance ?? 0)
    );

// The report's windows, which make way for it opened again, as what they say may be old by then.
let windows: Opened[] = [];

const closeWindows = (): void => {
  windows.forEach((opened) => opened.close());
  windows = [];
};

/**
 * The Embassies and spies report, which asks for what it says as it's opened. The windows stay open over a turn, so it's
 *  asked again before an order is given: one that no longer stands opens the report afresh, saying so.
 */
export const openEspionage = async (
  transport: Transport,
  hasChanged = false
): Promise<void> => {
  const stillInGame = whileOpen(),
    told = await asked(transport);

  // The game was left meanwhile, or a watcher asked, who isn't answered.
  if (!stillInGame() || told === null) {
    return;
  }

  closeWindows();

  const show = (id: string, title: string, lines: ShownLine[]): void => {
      const opened = reports.current().lines({ id, title, lines, transport });

      closesWithGame(opened);
      closeWithView(opened);
      windows.push(opened);
    },
    // What they all say is about to change, so they make way for the notice of what came of it.
    order = async (order: AgentOrder): Promise<void> => {
      const stillInGame = whileOpen();

      closeWindows();

      const now = await asked(transport);

      if (!stillInGame() || now === null) {
        return;
      }

      if (stillStands(now, order)) {
        transport.send('action', order as never);

        return;
      }

      await openEspionage(transport, true);
    };

  show('espionageReport', words('title'), [
    ...(hasChanged
      ? [
          {
            kind: 'text',
            text: words(told.isOnTurn ? 'changed' : 'not-now'),
          } as ShownLine,
        ]
      : []),
    ...rivalTable(told, (rival) =>
      show(
        'espionageRival',
        civilizationPlural(rival.civilization),
        rivalLines(rival, told, order, (city, name) =>
          show('espionageCity', name, cityLines(rival, city, told, order))
        )
      )
    ),
  ]);
};

export default (scope: GameScope): void => {
  registerReport(scope, 'espionageReport', {
    label: 'Agents.title',
    group: 'reports',
    // It's asked for first, so there's nothing open yet.
    open: ({ transport }) => {
      void openEspionage(transport);

      return null;
    },
  });
  // Given from its windows, so they're nothing for the panels to list.
  scope.register(playerActions, 'SendAgent', { panel: 'elsewhere' });
};
