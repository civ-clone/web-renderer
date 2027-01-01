import {
  Player,
  PlayerAction,
  Unit as UnitData,
  UnitAction,
} from '@civ-clone/ui-protocol/types';
import { NoticeAnswer, ask, tell } from './messages';
import { cityNameText } from '../components/lib/city';
import { ChoiceList, openChoice } from './choiceList';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import goodsName from './goodsName';
import { actionLabel, nameOf, neighbourOrders } from './unitActions';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import Transport from '../Transport';

// The windows a unit action can need before it's sent: a sneak attack's confirmation, an attack with part of a move
//  left, a treaty partner's land (#287), a Caravan's "Will you?" (#57), a Diplomat's arrival, incite and bribe windows
//  (#58), and a Spy's choice of what to steal or sabotage (Civ2, M2d part 2). Shared by the arrow keys and the unit
//  action menu.

type Perform = (action: UnitAction) => void;

/**
 * What a unit action's own window sends with: the action, or another of `actionsOnTile`. It resolves once the worker
 *  has answered it, with the unit's actions as the page holds them then, so a window can open again for what is still
 *  to choose (a promotion for a second level owed, from what is on offer now); or with `null` where they aren't known:
 *  the unit is gone, or the page doesn't hold its actions (only the active unit's are sent, while it has moves left).
 *  For an order one of the player's actions carries (`openCarriedOrder`), they are that order alone, asked for again, or
 *  an empty list once it's no longer offered.
 *  An action never answered (not sent after all, as a window after this one was closed, or refused by the page while
 *  a move is under way) resolves with `null` once the turn ends or the game is left, or once the same order is sent
 *  for the unit again. An order the worker refuses is answered with the actions the unit had: a window opening again
 *  offers what it offered before.
 */
export type PromptPerform = (
  action: UnitAction
) => Promise<UnitAction[] | null>;

/**
 * Opens the player's action `name` (`ChooseResearch`), where they're offered it now, as pressing it does, and says
 *  whether it was opened: `false` where it isn't on offer, or can't be opened. `complete` is called once the player has
 *  answered it (an advance chosen) and the worker has handled what that sent (`actionHandled`, which follows the patch
 *  with its result), so an order sent then is acted on with the choice made, where the worker took it. It's never
 *  called where they close it without answering, nor for an action whose window doesn't say it's been answered: of the
 *  built-in ones, only `ChooseResearch`, `ChooseGovernment`, `CityBuild`, `Revolution`, `AnswerOffer` and `Notice` do.
 *  A plugin's does where its behaviour calls its `complete`.
 */
export type OpenPlayerAction = (name: string, complete?: () => void) => boolean;

/** What a unit action's own window is given: the unit, the action, the unit's other actions there, and what sends it. */
export type UnitActionPromptContext = {
  unit: UnitData;
  action: UnitAction;
  actionsOnTile: UnitAction[];
  /**
   * Sends the action, or another of `actionsOnTile`, through the rest of the windows an action can need, and resolves
   *  with the unit's actions once the worker has answered (`PromptPerform`).
   */
  perform: PromptPerform;
  /**
   * Opens one of the player's actions first (`OpenPlayerAction`), for an order that needs a choice the player makes
   *  there: the research choice, for an order that finishes the advance being researched when none is.
   */
  openPlayerAction: OpenPlayerAction;
};

// What opens the player's actions for the game being played (`providePlayerActions`), if one is.
let playerActionOpener: OpenPlayerAction | null = null;

/**
 * Has unit orders' own windows open the player's actions with `opener` (`UnitActionPromptContext.openPlayerAction`), for
 *  the game it's the page's: until what's returned is called, as that game goes. Until then, and after, none is opened.
 */
export const providePlayerActions = (
  opener: OpenPlayerAction
): (() => void) => {
  playerActionOpener = opener;

  return (): void => {
    if (playerActionOpener === opener) {
      playerActionOpener = null;
    }
  };
};

// What the worker's `actionHandled` echoes of the action it answers, to tell it from another of the same name.
type Answered = {
  name: unknown;
  id?: unknown;
  unitAction?: unknown;
  target?: unknown;
};

const answers = (sent: Answered, handled: Answered): boolean =>
  (['name', 'id', 'unitAction', 'target'] as const).every(
    (key) => sent[key] === handled[key]
  );

/**
 * Opens one of the player's actions with `open`, given `transport` to send its answer with, and calls `complete` once
 *  `open`'s own `complete` has been called and the worker has said it's handled each action sent with that transport
 *  (`actionHandled`, which follows the patch with its result), or at once where none was. Handled isn't taken: the
 *  worker answers one it refused too. Says whether it opened, as `open` does. While it waits it's in `listening`, to
 *  stop with the game. For `providePlayerActions`.
 */
export const completeOnceHandled = (
  transport: Transport,
  open: (transport: Transport, complete: () => void) => boolean,
  complete: () => void,
  listening: Set<() => void> = new Set()
): boolean => {
  // What's been sent and not yet handled, by what its answer echoes of it: its name, id, order and target.
  const waiting: Answered[] = [];
  let answered = false,
    done = false;

  const stop = (): void => {
      done = true;
      listening.delete(stop);
      stopListening();
    },
    finish = (): void => {
      if (done || !answered || waiting.length > 0) {
        return;
      }

      stop();
      complete();
    },
    stopListening = transport.receive('actionHandled', (handled): void => {
      const index = waiting.findIndex((sent) => answers(sent, handled));

      if (index !== -1) {
        waiting.splice(index, 1);
        finish();
      }
    }),
    // The page's transport, but what's sent on `action` is kept, to wait for its answer.
    sending = new Proxy(transport, {
      get: (target, property) => {
        const value = Reflect.get(target, property, target);

        if (property === 'send') {
          return (channel: string, data: any, ...rest: unknown[]): unknown => {
            if (channel === 'action' && !answered) {
              waiting.push({
                name: data?.name,
                id: data?.id,
                unitAction: data?.unitAction,
                target: data?.target,
              });
            }

            return (value as (...args: unknown[]) => unknown).call(
              target,
              channel,
              data,
              ...rest
            );
          };
        }

        return typeof value === 'function' ? value.bind(target) : value;
      },
    });

  listening.add(stop);

  let opened = false;

  try {
    opened = open(sending, (): void => {
      answered = true;
      finish();
    });
  } finally {
    if (!opened) {
      stop();
    }
  }

  return opened;
};

/** The player's action named `name` that they're offered now, one they must answer first; or null for none. */
export const offeredPlayerAction = (
  player: Pick<Player, 'actions' | 'mandatoryActions'>,
  name: string
): PlayerAction | null =>
  [...(player.mandatoryActions ?? []), ...(player.actions ?? [])].find(
    ({ _ }) => _ === name
  ) ?? null;

// Opens a player's action for an order's window, as the game provides: one that fails to open is logged, and wasn't.
const openPlayerAction: OpenPlayerAction = (name, complete) => {
  try {
    return playerActionOpener?.(name, complete) ?? false;
  } catch (error) {
    console.error(`${name} couldn't be opened:`, error);

    return false;
  }
};

// The windows waiting for the worker's answer to an action they sent, by the unit's id and the action's name, which
//  the answer (`actionHandled`) carries.
type AnswerWaiter = {
  id: string;
  unitAction: string;
  // What the unit can do now, where the page doesn't hold it: an order that a player's action carries (#2088), for a
  //  unit that needn't be the active one.
  actionsNow?: () => Promise<UnitAction[] | null>;
  resolve: (actions: UnitAction[] | null) => void;
};

let answerWaiters: AnswerWaiter[] = [];

// Waits for the answer to `unitAction` for the unit `id`. A second wait for the same leaves the first unanswered.
const awaitAnswer = (
  id: string,
  unitAction: string,
  actionsNow?: () => Promise<UnitAction[] | null>
): Promise<UnitAction[] | null> =>
  new Promise((resolve) => {
    answerWaiters = answerWaiters.filter((waiter) => {
      const same = waiter.id === id && waiter.unitAction === unitAction;

      if (same) {
        waiter.resolve(null);
      }

      return !same;
    });

    answerWaiters.push({ id, unitAction, actionsNow, resolve });
  });

/**
 * The worker has answered a unit's action (`actionHandled`, after the patch with its result has been applied):
 *  `unit` is that unit as the page now holds it, or `null` where it's gone. A window waiting for it is given the unit's
 *  actions, where the page holds them (`actionsForNeighbours`, which only a unit sent with its actions has), or `null`.
 */
export const unitActionAnswered = (
  { id, unitAction }: { id?: string; unitAction?: string },
  unit: UnitData | null
): void => {
  const answered = answerWaiters.filter(
    (waiter) => waiter.id === id && waiter.unitAction === unitAction
  );

  if (answered.length === 0) {
    return;
  }

  const held = answered.filter(({ actionsNow }) => actionsNow === undefined),
    asking = answered.filter((waiter) => !held.includes(waiter));

  answerWaiters = answerWaiters.filter((waiter) => !held.includes(waiter));

  // Each still waits while it's asked, so it's told there's no answer if the turn ends first.
  asking.forEach((waiter) =>
    waiter.actionsNow!()
      .catch((error): null => {
        console.error(`${unitAction}'s unit couldn't be asked about:`, error);

        return null;
      })
      .then((now) => {
        if (answerWaiters.includes(waiter)) {
          answerWaiters = answerWaiters.filter((other) => other !== waiter);
          waiter.resolve(now);
        }
      })
  );

  const actions =
    unit !== null && unit.actionsForNeighbours !== undefined
      ? unit.actions ?? []
      : null;

  held.forEach(({ resolve }) =>
    resolve(actions === null ? null : [...actions])
  );
};

/**
 * Whether a window of an order carried for the unit `id` (`openCarriedOrder`) is waiting for its answer: from when it's
 *  chosen, though another window closed since may have left it unsent.
 */
export const awaitingCarriedAnswer = (id: string): boolean =>
  answerWaiters.some(
    (waiter) => waiter.id === id && waiter.actionsNow !== undefined
  );

// Counts the times the answers have been forgotten.
let era = 0;

/** Changes as the answers are forgotten: what was asked before the turn, or the game, ended isn't acted on after it. */
export const answersEra = (): number => era;

/** Every window still waiting for an answer is told there won't be one (`null`): the turn has ended, or the game. */
export const forgetUnitActionAnswers = (): void => {
  const waiting = answerWaiters;

  era++;

  answerWaiters = [];
  waiting.forEach(({ resolve }) => resolve(null));
};

/** A window a unit action opens before it's sent: a price to confirm, say. It sends the action only once agreed. */
export type UnitActionPrompt = {
  prompt: (context: UnitActionPromptContext) => void;
};

/**
 * The windows unit actions open before they're sent, by the action's name (#166): `performWithPrompts` opens the
 *  action's own, where it has one, in place of sending it. The bribe window is one; a game's plugin adds its own
 *  (`scope.register(unitActionPrompts, name, { prompt })`). The actions with windows of their own here (an incitement,
 *  a nuclear device, a treaty broken, a sneak or undeclared attack, and a Senate's `Overruled`) can't be given another:
 *  registering one of their names is refused (`reservedPromptNames`).
 */
export const unitActionPrompts = new Registry<UnitActionPrompt>(
  'unit action prompt',
  (entry, name): void => {
    if (reservedPromptNames().includes(name)) {
      throw new Error(`${name} has its own window, which can't be replaced.`);
    }

    if (
      typeof (entry as Partial<UnitActionPrompt> | null)?.prompt !== 'function'
    ) {
      throw new TypeError(`${name} must have a prompt function.`);
    }
  }
);

export type CostedAction = UnitAction & { cost: number };

export type EnemyAction = UnitAction & { enemy: Player };

// Offered in place of an action that would break a treaty, under a Senate (#133): `action` is what was asked for.
export type OverruledAction = UnitAction & { action: EnemyAction };

const sneakActions = [
    'SneakAttack',
    'SneakCaptureCity',
    'SneakNuclearAttack',
    'SneakStealTechnology',
    'SneakInciteRevolt',
    // Civ2's sabotage and poisoning under a treaty, confirmed as a theft is (M2d part 2).
    'SneakIndustrialSabotage',
    'SneakPoisonWater',
    // Civ2's attack on a player met and not at war with, offered only as what an `Overruled` stands for (#1007).
    'UndeclaredAttack',
    'UndeclaredNuclearAttack',
  ],
  undeclaredActions = ['UndeclaredAttack', 'UndeclaredNuclearAttack'],
  // Onto, or pillaging, a treaty partner's land (#287).
  treatyActions = ['SneakMove', 'SneakPillage'],
  caravanActions = ['EstablishTradeRoute', 'HelpBuildWonder'],
  // The attacks the engine makes at the strength of the moves left, at most one (`base-unit-action-attack`'s `Attack`,
  //  which `SneakAttack` extends). A nuclear attack isn't weakened, so it doesn't ask.
  attackActions = ['Attack', 'SneakAttack', 'StealthAttack'],
  inciteActions = ['InciteRevolt', 'SneakInciteRevolt', 'SubvertCity'],
  // A Diplomat's missions that break a treaty, which ask with Civ1's words and buttons.
  missionSneakActions = [
    'SneakStealTechnology',
    'SneakInciteRevolt',
    'SneakIndustrialSabotage',
    'SneakPoisonWater',
  ],
  // The missions whose `targets` a Spy chooses from (Civ2, M2d part 2), and what each target is: an advance, or a
  //  building (or `production`). Performed with no choice, each takes one at random, as the engine does without one.
  missionTargetKinds: { [action: string]: 'advance' | 'building' } = {
    StealTechnology: 'advance',
    SneakStealTechnology: 'advance',
    IndustrialSabotage: 'building',
    SneakIndustrialSabotage: 'building',
  },
  // A Spy's arrival beside another player's unit (M2b): Civ2's missions against a unit, each standing for its action.
  unitMissionOptions: [string, string][] = [
    ['bribe-unit', 'BribeUnit'],
    ['sabotage-unit', 'SabotageUnit'],
  ],
  // The Diplomat's arrival popup, in Civ1's order, each option standing for the actions that do it.
  diplomatOptions: [string, string[]][] = [
    ['establish-embassy', ['EstablishEmbassy']],
    ['investigate-city', ['InvestigateCity']],
    ['steal-technology', ['StealTechnology', 'SneakStealTechnology']],
    ['industrial-sabotage', ['IndustrialSabotage', 'SneakIndustrialSabotage']],
    // A Spy's, under Civ2's rules (M2d part 2).
    ['poison-water', ['PoisonWater', 'SneakPoisonWater']],
    ['plant-nuclear-device', ['PlantNuclearDevice']],
    ['incite-revolt', inciteActions],
    ['meet-with-leader', ['MeetWithLeader']],
  ];

/** The names of the actions whose windows are built in here, ahead of the registry: none can be registered. */
export const reservedPromptNames = (): string[] => [
  ...inciteActions,
  'PlantNuclearDevice',
  ...treatyActions,
  ...sneakActions,
  'Overruled',
];

const civilization = (
  player: { civilization: { _: string } },
  form: 'name' | 'plural'
): string =>
  t(`${player.civilization._}.${form}`, {
    defaultValue: player.civilization._,
    ns: 'civilization',
  });

const cityName = (action: UnitAction): string => cityNameText(action.to.city!);

// The action `action` stands for: what was asked for, if a Senate overrules it (#133), and otherwise itself.
const asked = (action: UnitAction): UnitAction =>
  action._ === 'Overruled' ? (action as OverruledAction).action : action;

// The name of what was asked for (`nameOf`), kept here for those that read it with the prompts.
export { nameOf };

// Sends `action` once the treaty is to be broken: an overruled one says so first, and is sent for the moves it spends.
const breakTreaty = (action: UnitAction, perform: Perform): void => {
  if (action._ !== 'Overruled') {
    perform(action);

    return;
  }

  tell({
    title: plainText('Senate.title'),
    text: plainText('Senate.overruled'),
  });

  perform(action);
};

export const goldOf = (player: Player): number =>
  player.treasuries?.find((treasury) => treasury.yield._ === 'Gold')?.value ??
  0;

// What the rules say a mission does to a treaty (Civ2's `consequence`, M2d part 2), or `null` where they don't say.
const consequenceOf = (action: UnitAction): string | null =>
  asked(action).consequence ?? null;

// The line added where the rules say the incident could bring the government down (Civ2's Senate scandal).
const scandalLine = (action: UnitAction): string[] =>
  asked(action).scandal === true
    ? [plainText('Diplomat.treaty-mission.scandal')]
    : [];

const confirmSneak = (action: UnitAction, perform: Perform): void => {
  const { _: name, enemy } = asked(action) as EnemyAction;

  // A mission the rules say breaks nothing unless its agent is lost, or one whose agent is always lost, so the incident
  //  is certain (Civ2's), asked in those words, with the Senate's scandal where the rules say it could follow.
  const consequence = consequenceOf(action);

  if (
    consequence === 'incident-if-lost' ||
    consequence === 'incident-certain'
  ) {
    const certain = consequence === 'incident-certain';

    ask({
      title: plainText('Diplomat.treaty-mission.title'),
      text: [
        plainText(
          certain
            ? 'Diplomat.treaty-mission.certain'
            : 'Diplomat.treaty-mission.body',
          { nation: civilization(enemy, 'plural') }
        ),
        ...scandalLine(action),
      ].join(' '),
      yes: plainText(
        certain ? 'Diplomat.break-treaty' : 'Diplomat.treaty-mission.go-ahead'
      ),
      no: plainText('Diplomat.cancel-action'),
      onYes: () => perform(action),
    });

    return;
  }

  // Breaking the treaty can open the part-of-a-move question: a question goes before what agreeing to it does, so it
  //  doesn't take the focus back from that one.
  ask({
    title: plainText(
      undeclaredActions.includes(name)
        ? 'UndeclaredAttack.title'
        : 'SneakAttack.title',
      { context: asked(action).treaty ?? '' }
    ),
    text: undeclaredActions.includes(name)
      ? plainText('UndeclaredAttack.body', {
          nation: t(`${enemy.civilization._}.nation`, {
            defaultValue: enemy.civilization._,
            ns: 'civilization',
          }),
        })
      : missionSneakActions.includes(name)
      ? plainText('Diplomat.peace-treaty', {
          context: asked(action).treaty ?? '',
          nation: civilization(enemy, 'plural'),
        })
      : plainText('SneakAttack.body', {
          // What it breaks, where the rules say (Civ2's `treaty`, #2439): a peace treaty unless there are words for it.
          context: asked(action).treaty ?? '',
          nation: t(`${enemy.civilization._}.nation`, {
            defaultValue: enemy.civilization._,
            ns: 'civilization',
          }),
        }),
    ...(missionSneakActions.includes(name)
      ? {
          yes: plainText('Diplomat.break-treaty', {
            context: asked(action).treaty ?? '',
          }),
          no: plainText('Diplomat.cancel-action'),
        }
      : {}),
    onYes: () => breakTreaty(action, perform),
  });
};

// "We have signed a peace treaty with the Babylonians! Cancel action. Break treaty." (v474.05 `F0_29f3_0c9e`): moving
//  onto, or pillaging, a treaty partner's land (#287). The player must choose: Cancel sends the tile's `AbortMove`,
//  which spends the move's cost as Civ1 does, if there is one. Escape is Cancel (#659).
const treatyWindow = (
  action: UnitAction,
  actionsOnTile: UnitAction[],
  perform: Perform
): Opened => {
  const { enemy } = asked(action) as EnemyAction,
    abort = actionsOnTile.find((tileAction) => tileAction._ === 'AbortMove');

  // What it breaks, where the rules say: a peace treaty unless there are words for it, as for one nobody signed (Civ3).
  const context = asked(action).treaty ?? '';

  return tell({
    title: plainText('Treaty.title', { context }),
    text: plainText('Diplomat.peace-treaty', {
      context,
      nation: civilization(enemy, 'plural'),
    }),
    mustAnswer: true,
    answers: [
      {
        label: plainText('Diplomat.cancel-action'),
        cancel: true,
        does: () => {
          if (abort) {
            perform(abort);
          }
        },
      },
      {
        label: plainText('Diplomat.break-treaty', { context }),
        does: () => breakTreaty(action, perform),
      },
    ],
  });
};

// "Dissidents in Babylon will revolt for 900 coins.": Forget it, Incite revolt if it's affordable, and Subvert city
//  for double if that's offered and affordable (v474.05 `F22_0000_0af5`).
const inciteWindow = (
  actionsOnTile: UnitAction[],
  gold: number,
  perform: Perform
): void => {
  const [incite] = actionsOnTile.filter((action) =>
      ['InciteRevolt', 'SneakInciteRevolt'].includes(nameOf(action))
    ),
    [subvert] = actionsOnTile.filter(
      (action) => action._ === 'SubvertCity'
    ) as CostedAction[],
    { cost } = (incite ? asked(incite) : subvert) as CostedAction,
    // Asked with one or the other, as `cost` is.
    city = cityNameText((incite ?? subvert)!.to.city!);

  // What inciting at each price does to a treaty, where the rules say (Civ2's, M2d part 2).
  const consequences = [incite, subvert]
    .map((action) => (action ? consequenceOf(action) : null))
    .filter((consequence): consequence is string => consequence !== null)
    .map((consequence) => plainText(`Diplomat.incite.${consequence}`))
    .concat(incite ? scandalLine(incite) : []);

  const answers: NoticeAnswer[] = [
    { label: plainText('Diplomat.incite.forget') },
  ];

  if (incite && gold >= cost) {
    answers.push({
      label: plainText('Diplomat.incite.incite'),
      does: () =>
        nameOf(incite) === 'SneakInciteRevolt'
          ? confirmSneak(incite, perform)
          : perform(incite),
    });
  }

  if (subvert && gold >= subvert.cost) {
    answers.push({
      label: plainText('Diplomat.incite.subvert', { cost: subvert.cost }),
      does: () => perform(subvert),
    });
  }

  tell({
    title: plainText('Diplomat.incite.title'),
    text: [
      plainText('Diplomat.incite.body', { city, cost }),
      ...consequences,
    ].join(' '),
    answers,
  });
};

// "Babylonian Chariot will desert for 120 coins. Our treasury currently contains 300 coins." (v474.05
//  `F22_0000_0639`). Enter bribes it and Escape cancels, where the original's list starts at its cancel; with too little
//  gold there's only Cancel.
const bribeWindow = (
  action: CostedAction,
  gold: number,
  perform: Perform
): void => {
  const [target] = action.to.units,
    title = plainText('Diplomat.bribe.title'),
    text = plainText('Diplomat.bribe.body', {
      nation: target ? civilization(target.player, 'name') : '',
      unit: target
        ? t(`${target._}.name`, { defaultValue: target._, ns: 'unit' })
        : '',
      cost: action.cost,
      gold,
    });

  if (gold < action.cost) {
    tell({
      title,
      text,
      answers: [{ label: plainText('Diplomat.cancel-action'), cancel: true }],
    });

    return;
  }

  ask({
    title,
    text,
    yes: plainText('Diplomat.bribe.bribe'),
    no: plainText('Diplomat.cancel-action'),
    onYes: () => perform(action),
  });
};

unitActionPrompts.register('BribeUnit', {
  prompt: ({ unit, action, perform }): void =>
    bribeWindow(action as CostedAction, goldOf(unit.player), perform),
});

/** A disbanding that adds to what the city there builds, as the rules say (Civ2's, #2438): how many shields. */
type ProductiveDisband = UnitAction & { production?: number };

// Disbanding a unit asks first only where the rules say the city it's in gets something for it: the unit goes for good,
//  and what it's worth to the city is what the player weighs. Anywhere else, and under Civ1's rules, it's sent at once.
unitActionPrompts.register('Disband', {
  prompt: ({ unit, action, perform }): void => {
    const { production } = action as ProductiveDisband,
      city = action.to.city;

    if (production === undefined || !city) {
      perform(action);

      return;
    }

    ask({
      title: plainText('Disband.title'),
      text: t('Disband.body', {
        city: cityNameText(city),
        count: production,
        unit: t(`${unit._}.name`, { defaultValue: unit._, ns: 'unit' }),
      }),
      yes: plainText('Disband.disband'),
      onYes: () => perform(action),
    });
  },
});

// Sends an attack with less than a full move left only once the player says so, as Civ1 and Civ2 ask: the engine
//  scales the attack by the moves left. Anything else, and an `Overruled` sneak attack (which attacks nobody), is
//  sent as it is. A GoTo never attacks (it stops short, #357), so only an order the player gives comes through here.
// Within a rounding error of a full move counts as one: moves are kept as fractions such as thirds.
const confirmPartialMove =
  (unit: UnitData, perform: Perform): Perform =>
  (chosen: UnitAction): void => {
    if (!attackActions.includes(chosen._) || unit.moves.value >= 1 - 1e-9) {
      perform(chosen);

      return;
    }

    ask({
      title: plainText('PartialMoveAttack.title'),
      text: plainText('PartialMoveAttack.body', {
        unit: t(`${unit._}.name`, { defaultValue: unit._, ns: 'unit' }),
      }),
      yes: plainText('PartialMoveAttack.attack'),
      onYes: () => perform(chosen),
    });
  };

// Sends an action that offers a choice (its `targets`, such as what a Pillage takes, M2b) with the player's, asked when
//  there's more than one. With one or none it is sent as it is, and the engine takes what there is, as it does for an
//  action that offers no choice or one asked for in another's place (`Overruled`).
// The row that leaves the target to chance: never a type name.
const randomTarget = '(random)';

// What a mission's target is called: an advance, a building, or what the city is building.
const missionTargetLabel = (kind: 'advance' | 'building', target: string) =>
  kind === 'advance'
    ? t(`${target}.name`, { defaultValue: target, ns: 'science' })
    : target === 'production'
    ? t('Spy.target.production')
    : t(`Improvement.${target}.name`, { defaultValue: target, ns: 'city' });

/**
 * What each of an action's `targets` is called where the player is asked which, by the action's name: a game registers
 *  its own (`scope.register(actionTargetNames, name, (target) => ...)`), as text. Without one they are what has been
 *  built on a tile, as a Pillage's are.
 */
export const actionTargetNames = new Registry<(target: string) => string>(
  'action target name',
  (entry, name): void => {
    if (typeof entry !== 'function') {
      throw new TypeError(
        `What ${name}'s targets are called must be a function.`
      );
    }
  }
);

const chooseTarget =
  (perform: Perform): Perform =>
  (chosen: UnitAction): void => {
    const targets = chosen.targets ?? [],
      kind = missionTargetKinds[chosen._];

    // A Spy's theft or sabotage (Civ2): whatever there is to aim at, or one at random, which the engine takes without a
    //  choice. Asked even with one target, as a chosen target and a random one are run differently (the original
    //  asks first whether to choose at all).
    if (kind && targets.length > 0) {
      openChoice(
        t('ChooseTarget.title', {
          action: t(`Action.${chosen._}.name`, {
            defaultValue: chosen._,
            ns: 'unit',
          }),
        }),
        [
          { label: t('Spy.target.random'), value: randomTarget },
          ...targets.map((target) => ({
            label: missionTargetLabel(kind, target),
            value: target,
          })),
        ],
        (choice) =>
          perform(choice === randomTarget ? chosen : { ...chosen, choice }),
        { canClose: true }
      );

      return;
    }

    if (targets.length < 2) {
      // The only unit there is to pick is named too, where it's a unit that's picked: the order is refused, and not turned
      //  on another, if it has gone by the time it gets there (#2588).
      perform(
        targets.length === 1 && actionTargetNames.has(chosen._)
          ? { ...chosen, choice: targets[0] }
          : chosen
      );

      return;
    }

    openChoice(
      t('ChooseTarget.title', {
        action: t(`Action.${chosen._}.name`, {
          defaultValue: chosen._,
          ns: 'unit',
        }),
      }),
      targets.map((target) => ({
        label:
          actionTargetNames.get(chosen._)?.(target) ??
          t(`Improvement.${target}.name`, {
            defaultValue: target,
            ns: 'world',
          }),
        value: target,
      })),
      (choice) => perform({ ...chosen, choice }),
      { canClose: true }
    );
  };

/**
 * Sends `action`, after whatever window it needs: a confirmation for anything that would break a peace treaty, the
 * incite window for inciting or subverting, an action's own window (`unitActionPrompts`: the bribe window for a bribe, and
 * a plugin's), and a confirmation for an attack with part of
 * a move left (after the treaty's, for a sneak attack). `actionsOnTile` are all the unit's actions
 * for the same tile, which the incite window needs to offer subverting.
 */
export const performWithPrompts = (
  unit: UnitData,
  action: UnitAction,
  actionsOnTile: UnitAction[],
  performAsIs: Perform,
  // For an order carried for a unit whose actions the page doesn't hold (`openCarriedOrder`): how to learn them once it's
  //  answered, and what's told of each window it still needs before it's sent, which `ask` opens, or sends it.
  carried?: {
    actionsNow: () => Promise<UnitAction[] | null>;
    asking: (ask: () => void) => void;
  }
): void => {
  const name = nameOf(action),
    perform = confirmPartialMove(unit, chooseTarget(performAsIs));

  // Read only for the windows that offer a price: the own-tile keys come through here too (#287).
  if (inciteActions.includes(name)) {
    inciteWindow(actionsOnTile, goldOf(unit.player), perform);

    return;
  }

  // Planting a nuclear device asks first, saying what the rules say may follow (Civ2's discovery).
  if (action._ === 'PlantNuclearDevice') {
    ask({
      title: plainText('Diplomat.plant-device.title'),
      text: [
        plainText('Diplomat.plant-device.body', {
          city: cityNameText(action.to.city!),
        }),
        ...(consequenceOf(action) === 'device-may-be-found'
          ? [plainText('Diplomat.plant-device.may-be-found')]
          : []),
      ].join(' '),
      yes: plainText('Diplomat.plant-device.go-ahead'),
      no: plainText('Diplomat.cancel-action'),
      onYes: () => perform(action),
    });

    return;
  }

  const own = unitActionPrompts.get(action._);

  if (own !== undefined) {
    // Through the windows the action may still need, waiting for its answer from the start: one of those windows
    //  closed sends nothing, and the wait ends with the turn (`forgetUnitActionAnswers`), as it does for an order the
    //  page doesn't send after all.
    const promptPerform: PromptPerform = (chosen) => {
      const answer = awaitAnswer(unit.id, chosen._, carried?.actionsNow),
        ask = (): void =>
          confirmPartialMove(unit, chooseTarget(performAsIs))(chosen);

      if (carried === undefined) {
        ask();
      } else {
        carried.asking(ask);
      }

      return answer;
    };

    try {
      own.prompt({
        unit,
        action,
        actionsOnTile,
        perform: promptPerform,
        openPlayerAction,
      });
    } catch (error) {
      // Nothing is sent: an action that wanted asking about isn't done without it.
      console.error(`${action._}'s window failed to open:`, error);
    }

    return;
  }

  if (treatyActions.includes(name)) {
    treatyWindow(action, actionsOnTile, perform);

    return;
  }

  if (sneakActions.includes(name)) {
    confirmSneak(action, perform);

    return;
  }

  perform(action);
};

// Under rules with supply and demand (Civ2's, #1087), what the player is asked says first whether the city wants what
//  the unit carries: nothing of food, which no city lists.
const caravanQuestion = (unit: UnitData, move: UnitAction): string => {
  const { city } = move.to,
    listed =
      city?.tradeGoods && unit.goods && unit.goods !== 'Food'
        ? city.tradeGoods.demands
        : null;

  return listed === null
    ? t('TradeRoute.will-you')
    : t('TradeRoute.will-you', {
        city: cityName(move),
        context: listed.some(
          ({ goods, taken }) => !taken && goods === unit.goods
        )
          ? 'wanted'
          : 'unwanted',
        goods: goodsName(unit.goods!),
      });
};

/**
 * The window a unit arriving at a tile chooses from, if it gets one: a Diplomat arriving at a rival city chooses what
 * to do there (#58), a Caravan entering one of your cities chooses whether to stop (#57), a unit next to a treaty
 * partner's land chooses whether to break the treaty (#287). Returns the window, or `null` when there is no choice to
 * offer, without performing anything.
 */
export const openArrivalWindow = (
  unit: UnitData,
  actionsOnTile: UnitAction[],
  perform: Perform,
  // Whether it's the end of a GoTo the engine stopped short of the square, beside the choice there, rather than a move
  //  the player is making: a neighbour order is offered there whatever moving that way would do first.
  { halted = false }: { halted?: boolean } = {}
): Opened | ChoiceList | null => {
  const treaty = actionsOnTile.find((action) => nameOf(action) === 'SneakMove');

  if (treaty) {
    return treatyWindow(treaty, actionsOnTile, perform);
  }

  const move = actionsOnTile.find((action) => action._ === 'Move'),
    caravan = actionsOnTile.filter((action) =>
      caravanActions.includes(action._)
    ),
    missions = unitMissionOptions.filter(([, name]) =>
      actionsOnTile.some((action) => action._ === name)
    ),
    diplomat = diplomatOptions.filter(([, names]) =>
      actionsOnTile.some((action) => names.includes(nameOf(action)))
    );

  if (diplomat.length > 0) {
    return openChoice(
      t('Diplomat.arrives', {
        nation: civilization(unit.player, 'name'),
        // A Diplomat, or a Spy (Civ2).
        unit: t(`${unit._}.name`, { defaultValue: unit._, ns: 'unit' }),
        city: cityName(
          actionsOnTile.find((action) =>
            diplomat[0]![1].includes(nameOf(action))
          )!
        ),
      }),
      diplomat.map(([option]) => ({
        label: t(`Diplomat.${option}`),
        value: option,
        // The button says what the Diplomat will do.
        primary: t(`Diplomat.${option}`),
      })),
      (choice) => {
        const [, names] = diplomat.find(([option]) => option === choice)!,
          action = actionsOnTile.find((action) =>
            names.includes(nameOf(action))
          )!;

        performWithPrompts(unit, action, actionsOnTile, perform);
      }
    );
  }

  // A Spy beside a lone unit of another player (M2b), when it can sabotage it: what to do to it, or nothing. A bribe
  //  offered alone keeps its own window (`bribeWindow`), as before.
  if (missions.some(([, name]) => name === 'SabotageUnit')) {
    const [target] = actionsOnTile[0]!.to.units;

    return openChoice(
      t('Spy.arrives-unit', {
        nation: civilization(unit.player, 'name'),
        unit: t(`${unit._}.name`, { defaultValue: unit._, ns: 'unit' }),
        targetNation: target ? civilization(target.player, 'name') : '',
        target: target
          ? t(`${target._}.name`, { defaultValue: target._, ns: 'unit' })
          : '',
      }),
      missions.map(([option]) => ({
        label: t(`Spy.${option}`),
        value: option,
        // The button says what the Spy will do.
        primary: t(`Spy.${option}`),
      })),
      (choice) => {
        const [, name] = missions.find(([option]) => option === choice)!,
          action = actionsOnTile.find((action) => action._ === name)!;

        performWithPrompts(unit, action, actionsOnTile, perform);
      },
      { canClose: true }
    );
  }

  if (caravan.length > 0 && move) {
    return openChoice(
      caravanQuestion(unit, move),
      [move, ...caravan].map((action) => {
        const label =
          action === move
            ? t('TradeRoute.keep-moving')
            : t(`Action.${action._}.name`, {
                defaultValue: action._,
                ns: 'unit',
              });

        // The button says what the Caravan will do.
        return { label, value: action._, primary: label };
      }),
      (choice) =>
        perform([move, ...caravan].find((action) => action._ === choice)!)
    );
  }

  // An order for the square, not a move into it (`neighbourOrders`), where it's what moving that way would do: a choice,
  //  so it isn't done without a word, alongside whatever else is offered there, or nothing, which leaves the unit where
  //  it is. Where moving that way does something else first, such as moving into one of the player's own cities, it does
  //  that, and the order is its button's and key's; but a GoTo the engine stopped beside it (`halted`) is offered the
  //  choice, as it would otherwise stop there with nothing said.
  const orders = actionsOnTile.filter((action) =>
      neighbourOrders.has(nameOf(action))
    ),
    first = actionsOnTile.find((action) => action._ !== 'AbortMove');

  if (
    orders.length > 0 &&
    (halted || (first !== undefined && orders.includes(first)))
  ) {
    const offered = actionsOnTile.filter((action) => action._ !== 'AbortMove'),
      { city } = orders[0]!.to,
      unitName = t(`${unit._}.name`, { defaultValue: unit._, ns: 'unit' });

    return openChoice(
      city
        ? t('NeighbourOrder.arrives-city', {
            unit: unitName,
            city: cityName(orders[0]!),
          })
        : t('NeighbourOrder.arrives', { unit: unitName }),
      [
        ...offered.map((action, index) => ({
          label: actionLabel(action),
          value: String(index),
          // The button says what the unit will do.
          primary: actionLabel(action),
        })),
        // And doing nothing, as a row, so that a lone order isn't answered as the list opens.
        {
          label: t('NeighbourOrder.nothing'),
          value: 'nothing',
          primary: t('NeighbourOrder.nothing'),
        },
      ],
      (choice) => {
        const action = offered[Number(choice)];

        if (action) {
          performWithPrompts(unit, action, actionsOnTile, perform);
        }
      },
      { canClose: true }
    );
  }

  return null;
};

/**
 * What the arrow keys do with the actions for the tile a unit moves towards: the arrival window if there is one
 * (`openArrivalWindow`), and otherwise the first action, through `performWithPrompts`.
 */
export const chooseUnitAction = (
  unit: UnitData,
  actionsOnTile: UnitAction[],
  perform: Perform
): void => {
  const [first] = actionsOnTile;

  if (openArrivalWindow(unit, actionsOnTile, perform) !== null) {
    return;
  }

  if (first) {
    performWithPrompts(unit, first, actionsOnTile, perform);
  }
};
