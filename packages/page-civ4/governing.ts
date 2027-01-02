import { closesWithGame } from '@civ-clone/ui-platform/lib/opened';
import type {
  ToldChange,
  ToldCivics,
  ToldReligions,
} from '@civ-clone/ui-protocol/governing';
import {
  closeWithView,
  registerReport,
  reports,
} from '@civ-clone/ui-client/lib/reports';
import type { GameScope } from '@civ-clone/ui-platform/lib/registry';
import PluginRequest from '@civ-clone/ui-protocol/Requests/PluginRequest';
import type { ShownLine } from '@civ-clone/ui-client/lib/shownLines';
import type Transport from '@civ-clone/ui-client/Transport';
import { advanceName } from '@civ-clone/ui-client/lib/advances';
import { ask } from '@civ-clone/ui-client/lib/messages';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { registerPlayerAction } from '@civ-clone/ui-client/lib/playerActionBehaviours';
import { whileOpen } from '@civ-clone/ui-client/lib/mainMenu';

const civicName = (name: string): string =>
    plainText(`Civics.name.${name}`, { defaultValue: name }),
  religionName = (name: string): string =>
    plainText(`Religion.name.${name}`, { defaultValue: name }),
  gold = (count: number): string => plainText('Civics.gold', { count }),
  text = (said: string): ShownLine => ({ kind: 'text', text: said });

/** The civics a player has picked, not yet taken up, by their kind. */
export type Chosen = ReadonlyMap<string, string>;

// Why nothing can be changed just now, where it can't.
const heldUp = ({ anarchy, isOnTurn, settling }: ToldChange): ShownLine[] => [
  ...(isOnTurn ? [] : [text(plainText('Civics.not-now'))]),
  ...(anarchy > 0
    ? [text(plainText('Civics.anarchy', { count: anarchy }))]
    : settling > 0
    ? [text(plainText('Civics.settling', { count: settling }))]
    : []),
];

/**
 * Each kind of civic, with what those there are do and cost. Choosing one that may be taken up picks it, and choosing it
 *  again, or the one in force, goes back; then there's a revolution to start.
 */
export const civicsLines = (
  told: ToldCivics,
  chosen: Chosen,
  pick: (kind: string, name: string | null) => void,
  revolt: () => void
): ShownLine[] => {
  const mayPick =
      told.isOnTurn &&
      told.kinds.some(({ civics }) =>
        civics.some(({ isOffered }) => isOffered)
      ),
    upkeep = told.kinds.reduce(
      (total, { name, civics }) =>
        total +
        (civics.find((civic) =>
          chosen.has(name) ? civic.name === chosen.get(name) : civic.isNow
        )?.upkeep ?? 0),
      0
    );

  return [
    ...heldUp(told),
    ...(mayPick ? [text(plainText('Civics.about'))] : []),
    { kind: 'fact', label: plainText('Civics.total'), value: gold(upkeep) },
    ...(chosen.size === 0
      ? []
      : [
          {
            kind: 'command' as const,
            label: plainText('Civics.revolt'),
            disabled: !mayPick,
            run: revolt,
          },
        ]),
    ...told.kinds.flatMap(({ name, civics }): ShownLine[] => {
      const picked = chosen.get(name);

      return [
        { kind: 'heading', text: plainText(`Civics.kind.${name}`) },
        {
          kind: 'table',
          label: plainText(`Civics.kind.${name}`),
          columns: ['civic', 'does', 'upkeep', 'standing'].map((column) =>
            plainText(`Civics.${column}`)
          ),
          rows: civics.map((civic) => ({
            cells: [
              civicName(civic.name),
              // As a list of one, which wraps.
              [
                {
                  text:
                    civic.effects.length === 0
                      ? plainText('Civics.nothing')
                      : civic.effects
                          .map(({ amount, does }) =>
                            plainText(`Civics.effect.${does}`, { amount })
                          )
                          .join('. '),
                },
              ],
              civic.upkeep,
              civic.isNow
                ? plainText(
                    picked === undefined ? 'Civics.now' : 'Civics.going'
                  )
                : civic.name === picked
                ? plainText('Civics.chosen')
                : civic.needs === null
                ? null
                : plainText('Civics.needs', {
                    advance: advanceName(civic.needs),
                  }),
            ],
            own: picked === undefined ? civic.isNow : civic.name === picked,
            ...(mayPick && (civic.isNow || civic.isOffered)
              ? {
                  open: () =>
                    pick(
                      name,
                      civic.isNow || civic.name === picked ? null : civic.name
                    ),
                }
              : {}),
          })),
        },
      ];
    }),
  ];
};

/** The religions there are in the player's cities, any of which their state can take up, where their civics have it do so. */
export const religionLines = (
  told: ToldReligions,
  adopt: (religion: { id: string; name: string } | null) => void
): ShownLine[] => {
  if (!told.isAllowed) {
    return [text(plainText('StateReligion.not-allowed'))];
  }

  return [
    ...heldUp(told),
    {
      kind: 'fact',
      label: plainText('StateReligion.state'),
      value:
        told.now === null
          ? plainText('StateReligion.none')
          : religionName(told.now),
    },
    text(plainText('StateReligion.about')),
    ...(told.religions.length === 0
      ? [text(plainText('StateReligion.nowhere'))]
      : [
          {
            kind: 'table' as const,
            label: plainText('StateReligion.title'),
            columns: ['religion', 'cities'].map((column) =>
              plainText(`StateReligion.${column}`)
            ),
            rows: told.religions.map((religion) => ({
              cells: [religionName(religion.name), religion.cities],
              own: religion.name === told.now,
              ...(told.isOnTurn && religion.isOffered
                ? { open: () => adopt(religion) }
                : {}),
            })),
          },
        ]),
    ...(told.isOnTurn && told.mayHaveNone && told.now !== null
      ? [
          {
            kind: 'command' as const,
            label: plainText('StateReligion.drop'),
            run: () => adopt(null),
          },
        ]
      : []),
  ];
};

const asked = <Told>(
  transport: Transport,
  name: string,
  data: unknown = null
): Promise<Told | null> =>
  transport.request(new PluginRequest<Told>(name, data)).catch((error) => {
    console.error(error);

    return null;
  });

// Each report's window, which makes way for it opened again, as what it says may be old by then.
const windows = new Map<
  string,
  ReturnType<ReturnType<typeof reports.current>['lines']>
>();

const show = (
  id: string,
  title: string,
  lines: ShownLine[],
  transport: Transport,
  isInPlace: boolean
): void => {
  const open = windows.get(id);

  // Something picked in the one that's open keeps it where it is. Asked for afresh, it comes to the front.
  if (isInPlace && open?.redraw !== undefined) {
    open.redraw(lines);

    return;
  }

  close(id);

  const opened = reports.current().lines({ id, title, lines, transport });

  closesWithGame(opened);
  closeWithView(opened);
  windows.set(id, opened);
  opened.on('close', () => {
    if (windows.get(id) === opened) {
      windows.delete(id);
    }
  });
};

const close = (id: string): void => {
  windows.get(id)?.close();
  windows.delete(id);
};

/** The Civics window, with `chosen` picked. What a revolution costs is asked as it's about to start. */
export const openCivics = async (
  transport: Transport,
  chosen: Chosen = new Map(),
  hasChanged: boolean = false
): Promise<void> => {
  const stillInGame = whileOpen(),
    told = await asked<ToldCivics>(transport, 'civ4:civics');

  // The game was left meanwhile, or a watcher asked, who isn't answered.
  if (!stillInGame() || told === null) {
    return;
  }

  const draw = (chosen: Chosen, isInPlace: boolean): void =>
      show(
        'civicsReport',
        plainText('Civics.title'),
        [
          ...(hasChanged ? [text(plainText('Civics.changed'))] : []),
          ...civicsLines(
            told,
            chosen,
            (kind, name) => {
              const next = new Map(chosen);

              if (name === null) {
                next.delete(kind);
              } else {
                next.set(kind, name);
              }

              draw(next, true);
            },
            () => void revolt([...chosen.values()])
          ),
        ],
        transport,
        isInPlace
      ),
    revolt = async (names: string[]): Promise<void> => {
      const stillInGame = whileOpen(),
        now = await asked<ToldCivics>(transport, 'civ4:civics', names);

      if (!stillInGame() || now === null) {
        return;
      }

      const offered = now.kinds.flatMap(({ civics }) =>
        civics.filter(({ isOffered }) => isOffered).map(({ name }) => name)
      );

      // It's been open since before something changed: the turn may be over.
      if (!now.isOnTurn || !names.every((name) => offered.includes(name))) {
        await openCivics(transport, new Map(), true);

        return;
      }

      ask({
        title: plainText('Civics.revolt-title'),
        text: plainText('Civics.revolt-body', {
          count: now.cost,
          civics: localeProvider.list(names.map(civicName)),
        }),
        yes: plainText('Civics.revolt'),
        onYes: () => {
          close('civicsReport');
          transport.send('action', {
            name: 'AdoptCivics',
            civics: names,
          } as never);
        },
      });
    };

  draw(chosen, hasChanged);
};

/** The State religion window. */
export const openStateReligion = async (
  transport: Transport,
  hasChanged: boolean = false
): Promise<void> => {
  const stillInGame = whileOpen(),
    told = await asked<ToldReligions>(transport, 'civ4:religions');

  if (!stillInGame() || told === null) {
    return;
  }

  // It may have been open a while: what it costs is asked as it's about to change, and whether it still can.
  const adopt = async (
    religion: { id: string; name: string } | null
  ): Promise<void> => {
    const stillInGame = whileOpen(),
      now = await asked<ToldReligions>(transport, 'civ4:religions');

    if (!stillInGame() || now === null) {
      return;
    }

    if (
      !now.isOnTurn ||
      !(religion === null
        ? now.mayHaveNone
        : now.religions.some(
            ({ id, isOffered }) => id === religion.id && isOffered
          ))
    ) {
      await openStateReligion(transport, true);

      return;
    }

    ask({
      title:
        religion === null
          ? plainText('StateReligion.drop-title')
          : plainText('StateReligion.adopt-title', {
              religion: religionName(religion.name),
            }),
      text: plainText('StateReligion.change-body', { count: now.cost }),
      yes: plainText('StateReligion.confirm'),
      onYes: () => {
        close('stateReligionReport');
        // Having none has no id, as it's none of them.
        transport.send('action', {
          name: 'AdoptReligion',
          id: religion?.id,
        } as never);
      },
    });
  };

  show(
    'stateReligionReport',
    plainText('StateReligion.title'),
    [
      ...(hasChanged ? [text(plainText('Civics.changed'))] : []),
      ...religionLines(told, (religion) => void adopt(religion)),
    ],
    transport,
    hasChanged
  );
};

export default (scope: GameScope): void => {
  (
    [
      ['civicsReport', 'Civics.title', openCivics],
      ['stateReligionReport', 'StateReligion.title', openStateReligion],
    ] as const
  ).forEach(([name, label, open]) =>
    registerReport(scope, name, {
      label,
      group: 'reports',
      // It's asked for first, so there's nothing open yet.
      open: ({ transport }) => {
        void open(transport);

        return null;
      },
    })
  );
  // There while there's anything else to govern by.
  registerPlayerAction(scope, 'AdoptCivics', {
    panel: 'secondary',
    picture: { sprite: 'actions/civics', initial: 'C' },
    activate: (_action, { transport }) => void openCivics(transport),
  });
};
