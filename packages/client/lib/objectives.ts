import { Player, PlayerObjective } from '@civ-clone/ui-protocol/types';
import { Notification } from '../game/NotificationQueue';
import { PlayerStatFigure } from './playerStats';
import { ShownCheck, ShownLine } from './shownLines';
import { StoryFact } from './stories';
import { ToldNotice } from './noticeStories';
import { paragraphs } from './noticeText';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import yearLabel, { saysDates } from './yearLabel';

// What a player has been set to do (#2124), as any game's plugin sets it with core-objective: a scenario's storyline,
//  a tutorial's steps. The page words each by its id, from whichever package brings the text
//  (`Objectives.<id>.title`, `.story`, `.completed`, and `.failed` where it has one), and shows the same list whoever set it. Nothing here draws: a
//  report's lines, a stat's figure and notices, as data, which each interface shows its own way.

/** A player's objectives as they were sent, or none: anything that isn't one is left out. */
export const objectivesOf = (
  player: Pick<Player, 'objectives'> | null | undefined
): PlayerObjective[] =>
  Array.isArray(player?.objectives)
    ? player!.objectives.filter(
        (objective) =>
          typeof objective?.id === 'string' &&
          ['locked', 'active', 'complete', 'failed'].includes(objective.status)
      )
    : [];

/**
 * An objective's words, as text: its `title`, its `story` or what is said once it's `completed` or `failed`. An id may have
 *  anything in it (`three-kingdoms:wei/take-ye`), so it is never read as naming a namespace. Without the words, the
 *  title is the id and the rest is nothing.
 */
export const objectiveText = (
  id: string,
  part: 'title' | 'story' | 'completed' | 'failed'
): string =>
  plainText(`Objectives.${id}.${part}`, {
    defaultValue: part === 'title' ? id : '',
    ns: 'default',
    nsSeparator: false,
  });

/** How far along it is, where there is more than one of something to do: "3 of 5". */
export const objectiveProgress = ({
  progress,
}: Pick<PlayerObjective, 'progress'>): string | null => {
  const current = Number(progress?.current),
    target = Number(progress?.target);

  return Number.isFinite(current) && Number.isFinite(target) && target > 1
    ? plainText('ObjectivesReport.progress', {
        current: Math.max(0, Math.min(current, target)),
        target,
      })
    : null;
};

/**
 * The cities it asks for, by what each is called now, in the order it asks for them and each once: a condition that
 *  names a city is sent with its `name`, on its own or held by another (`all-of`, `any-of`). None for one that asks
 *  for no city, or whose cities aren't named.
 */
export const objectiveCities = ({
  condition,
}: Pick<PlayerObjective, 'condition'>): string[] => {
  const names: string[] = [],
    seen = new Set<unknown>(),
    look = (asked: unknown): void => {
      if (asked === null || typeof asked !== 'object' || seen.has(asked)) {
        return;
      }

      seen.add(asked);

      const { name, conditions } = asked as PlayerObjective['condition'];

      if (typeof name === 'string' && name !== '' && !names.includes(name)) {
        names.push(name);
      }

      if (Array.isArray(conditions)) {
        conditions.forEach(look);
      }
    };

  look(condition);

  return names;
};

type Part = {
  condition: PlayerObjective['condition'];
  progress: PlayerObjective['progress'];
};

const isDone = ({ progress }: Part): boolean =>
  Number(progress?.current) >= Number(progress?.target);

/**
 * What it asks for, each part on its own and done or not, for a list to tick: "2/3 cities", "Hold until 202 CE". The
 *  cities it names are counted together, as they are named beside it. None where there's nothing to count (one city to
 *  take, any one of several), or for one with a part there are no words for here, which has its count instead
 *  (`objectiveProgress`). `yearsPerTurn` is how long the game's turns are, where they are parts of a year: with turns
 *  short enough, a year to wait for is said as the day it is.
 */
export const objectiveChecks = (
  {
    condition,
    progress,
    parts: sent,
  }: Pick<PlayerObjective, 'condition' | 'progress' | 'parts'>,
  yearsPerTurn: number | null = null
): ShownCheck[] => {
  const conditions =
      condition?.type === 'all-of' && Array.isArray(condition.conditions)
        ? condition.conditions
        : null,
    parts: Part[] =
      conditions === null
        ? condition?.type === 'cities-owned'
          ? [{ condition, progress }]
          : []
        : Array.isArray(sent) && sent.length === conditions.length
        ? conditions.map((held, index) => ({
            condition: held,
            progress: sent[index]!,
          }))
        : [],
    named = parts.filter(({ condition: held }) => held?.type === 'city-held'),
    cities = (current: number, count: number): string =>
      plainText('ObjectivesReport.part-cities', {
        current: Math.max(0, Math.min(current, count)),
        count,
      }),
    checks: ShownCheck[] = [];

  // Something sent that's no part: nothing to go by.
  if (!parts.every((part) => part.condition && part.progress)) {
    return [];
  }

  // A single thing to do has nothing to list, unless there's more than one of it.
  if (conditions === null && !(Number(progress?.target) > 1)) {
    return [];
  }

  for (const part of parts) {
    const { condition: held, progress: along } = part,
      done = isDone(part);

    switch (held.type) {
      case 'city-held':
        if (part === named[0]) {
          checks.push({
            text: cities(named.filter(isDone).length, named.length),
            done: named.every(isDone),
          });
        }

        break;

      case 'cities-owned':
        checks.push({ text: cities(along.current, along.target), done });

        break;

      case 'gold-held':
        checks.push({
          text: plainText('ObjectivesReport.part-gold', {
            current: Math.max(0, Math.min(along.current, along.target)),
            target: along.target,
          }),
          done,
        });

        break;

      case 'year-reached':
        checks.push({
          text: plainText('ObjectivesReport.part-year', {
            // The year alone, and not Early in it, with two turns to the year.
            year: yearLabel(
              along.target,
              saysDates(yearsPerTurn) ? yearsPerTurn : null
            ),
            ...(named.length === 0 ? {} : { context: 'hold' }),
          }),
          // Once the year has come with a city lost, they weren't held until then.
          done: done && named.every(isDone),
        });

        break;

      default:
        return [];
    }
  }

  return checks;
};

/** The gold it's rewarded with, or null where there's none. */
export const objectiveReward = ({
  reward,
}: Pick<PlayerObjective, 'reward'>): number | null => {
  const gold = Number(reward?.gold);

  return Number.isFinite(gold) && gold > 0 ? gold : null;
};

const rewardText = (objective: PlayerObjective): string | null => {
  const gold = objectiveReward(objective);

  return gold === null ? null : plainText('ObjectivesReport.reward', { gold });
};

/** An objective as it's shown: its words, how far along it is and what it's rewarded with. */
export type ShownObjective = {
  id: string;
  title: string;
  story: string;
  /** Where `checks` doesn't say it. */
  progress: string | null;
  /** Each part of it, done or not, for one still to do (`objectiveChecks`). */
  checks: ShownCheck[];
  reward: number | null;
  /** The cities it asks for, by name (`objectiveCities`). */
  cities: string[];
};

/**
 * What to show of a player's objectives: those to do now, those done, those failed, and how many are still to come,
 *  which aren't named.
 */
export type ShownObjectives = {
  current: ShownObjective[];
  completed: ShownObjective[];
  failed: ShownObjective[];
  hidden: number;
};

// How far along it is, while it's to do: each part ticked or not, or else a count.
const toDoOf = (
  objective: PlayerObjective,
  yearsPerTurn: number | null
): Pick<ShownObjective, 'progress' | 'checks'> => {
  const checks =
    objective.status === 'active'
      ? objectiveChecks(objective, yearsPerTurn)
      : [];

  return {
    progress:
      objective.status === 'active' && checks.length === 0
        ? objectiveProgress(objective)
        : null,
    checks,
  };
};

export const shownObjectives = (
  objectives: PlayerObjective[],
  yearsPerTurn: number | null = null
): ShownObjectives => {
  const shown = (status: PlayerObjective['status']): ShownObjective[] =>
    objectives
      .filter((objective) => objective.status === status)
      .map((objective) => ({
        id: objective.id,
        title: objectiveText(objective.id, 'title'),
        story: objectiveText(objective.id, 'story'),
        ...toDoOf(objective, yearsPerTurn),
        reward: objectiveReward(objective),
        cities: objectiveCities(objective),
      }));

  return {
    current: shown('active'),
    completed: shown('complete'),
    failed: shown('failed'),
    hidden: objectives.filter(({ status }) => status === 'locked').length,
  };
};

// What's said under an objective's story: the cities it asks for, as they are called now (the story is the plugin's,
//  written before any was renamed), how far along it is and what it's worth.
const storyFacts = (
  cities: string[],
  progress: string | null,
  gold: number | null
): StoryFact[] => [
  ...(cities.length === 0
    ? []
    : [
        {
          label: plainText('ObjectivesReport.cities-label', {
            count: cities.length,
          }),
          value: cities.join(plainText('ObjectivesReport.cities-between')),
        },
      ]),
  ...(progress === null
    ? []
    : [
        {
          label: plainText('ObjectivesReport.progress-label'),
          value: progress,
        },
      ]),
  ...(gold === null
    ? []
    : [
        {
          label: plainText('ObjectivesReport.reward-label'),
          value: plainText('ObjectivesReport.gold', { gold }),
          picture: { yield: 'Gold' },
        },
      ]),
];

const inParagraphs = (text: string): string[] =>
  [paragraphs(text)].flat().filter((words) => words !== '');

// The objective done or failed latest, the later in the list of two in one turn, as the notice of it told it.
const lastFinished = (objectives: PlayerObjective[]): ShownLine | null => {
  const turnOf = ({ completedTurn, failedTurn }: PlayerObjective): number =>
      Number(completedTurn ?? failedTurn ?? 0),
    last = objectives
      .filter(({ status }) => status === 'complete' || status === 'failed')
      .reduce<PlayerObjective | null>(
        (latest, objective) =>
          latest === null || turnOf(objective) >= turnOf(latest)
            ? objective
            : latest,
        null
      );

  if (last === null) {
    return null;
  }

  const part = last.status === 'failed' ? 'failed' : 'completed';

  return {
    kind: 'story',
    topic: `objective/${last.id}/${part}`,
    kicker: plainText(`ObjectivesReport.told-${part}`),
    heading: objectiveText(last.id, 'title'),
    text: inParagraphs(objectiveText(last.id, part)),
  };
};

/** The topics an objective is told under: as it's set, done and failed. */
export const objectiveTopics = ({
  id,
}: Pick<PlayerObjective, 'id'>): string[] =>
  Object.values(TOLD).map((part) => `objective/${id}/${part}`);

/** The Objectives report's lines. */
export const objectiveLines = (
  objectives: PlayerObjective[],
  yearsPerTurn: number | null = null
): ShownLine[] => {
  const { current, completed, failed, hidden } = shownObjectives(
    objectives,
    yearsPerTurn
  );

  if (objectives.length === 0) {
    return [{ kind: 'text', text: plainText('ObjectivesReport.none') }];
  }

  const last = current.length === 0 ? lastFinished(objectives) : null;

  return [
    ...current.map(
      ({ id, title, story, progress, checks, reward, cities }): ShownLine => ({
        kind: 'story',
        topic: `objective/${id}/story`,
        heading: title,
        // A story told over several paragraphs, each its own.
        text: inParagraphs(story),
        ...(checks.length === 0 ? {} : { checks }),
        facts: storyFacts(cities, progress, reward),
      })
    ),
    // With nothing to do now, how the last of them went, so that the report is still told in the storyline's style.
    ...(last === null ? [] : [last]),
    ...(current.length === 0 && hidden === 0 && failed.length === 0
      ? [
          {
            kind: 'text' as const,
            text: plainText('ObjectivesReport.all-done'),
          },
        ]
      : []),
    ...(hidden === 0
      ? []
      : [
          {
            kind: 'text' as const,
            text: plainText('ObjectivesReport.hidden', { count: hidden }),
          },
        ]),
    ...(completed.length === 0
      ? []
      : [
          {
            kind: 'heading' as const,
            text: plainText('ObjectivesReport.completed'),
          },
          { kind: 'list' as const, items: completed.map(({ title }) => title) },
        ]),
    ...(failed.length === 0
      ? []
      : [
          {
            kind: 'heading' as const,
            text: plainText('ObjectivesReport.failed'),
          },
          { kind: 'list' as const, items: failed.map(({ title }) => title) },
        ]),
  ];
};

/**
 * The top bar's figure: the objective to do now, the first where there are several, with how far along it is: the
 *  first part of it still to do, for one with a list of them. None for a player with nothing to do now.
 */
export const objectiveFigure = (
  objectives: PlayerObjective[],
  activate?: () => void,
  yearsPerTurn: number | null = null
): PlayerStatFigure | null => {
  const [first] = shownObjectives(objectives, yearsPerTurn).current,
    detail =
      first?.checks.find(({ done }) => !done)?.text ?? first?.progress ?? null;

  return first === undefined
    ? null
    : {
        label: plainText('ObjectivesReport.stat'),
        value: first.title,
        ...(detail === null ? {} : { detail }),
        ...(activate === undefined ? {} : { activate }),
      };
};

/** What has changed between two of a player's lists: those now complete, those now failed, and those now to do. */
export type ObjectiveChanges = {
  completed: PlayerObjective[];
  failed: PlayerObjective[];
  activated: PlayerObjective[];
};

export const objectiveChanges = (
  before: PlayerObjective[],
  after: PlayerObjective[]
): ObjectiveChanges => {
  const was = new Map(before.map(({ id, status }) => [id, status])),
    became = (status: PlayerObjective['status']): PlayerObjective[] =>
      after.filter(
        (objective) =>
          objective.status === status && was.get(objective.id) !== status
      );

  return {
    completed: became('complete'),
    failed: became('failed'),
    activated: became('active'),
  };
};

/**
 * Follows a page's players' objectives from one update to the next, and says what has changed since the last. Each
 *  player's list is kept apart, by the player's id: a game passed from hand to hand shows one player's and then
 *  another's, and what was done at the turn's start is said to whoever it was done for when the page is theirs again.
 *
 * The first list seen of a player is only taken note of: a save's are as they were left, and nothing is said of them
 *  again. Unless it is `fresh`, a new game's first turn, where they are new to the player: then those to do are said.
 */
export class ObjectiveWatch {
  #last = new Map<string, PlayerObjective[]>();

  next(
    player: string,
    objectives: PlayerObjective[],
    fresh = false
  ): ObjectiveChanges {
    const before = this.#last.get(player),
      changes =
        before !== undefined
          ? objectiveChanges(before, objectives)
          : {
              completed: [],
              failed: [],
              activated: fresh
                ? objectiveChanges([], objectives).activated
                : [],
            };

    this.#last.set(
      player,
      objectives.map((objective) => ({ ...objective }))
    );

    return changes;
  }
}

/**
 * The notices for some changes, as data, those complete first, then those failed: each is held for the player to
 *  open, and says the objective's own words (`.completed` with its reward, `.failed` or `.story`), or its title where
 *  it has none.
 */
export const objectiveNotices = ({
  completed,
  failed,
  activated,
}: ObjectiveChanges): Notification[] => [
  ...completed.map((objective) => ({
    bubble: true,
    key: 'Objective.completed',
    data: {
      objective: objective.id,
      title: objectiveText(objective.id, 'title'),
      text: [
        objectiveText(objective.id, 'completed') ||
          objectiveText(objective.id, 'title'),
        rewardText(objective),
      ]
        .filter((part) => part)
        // The reward in a paragraph of its own, after what is said of the step.
        .join('\n\n'),
    },
  })),
  ...failed.map((objective) => ({
    bubble: true,
    key: 'Objective.failed',
    data: {
      objective: objective.id,
      title: objectiveText(objective.id, 'title'),
      text:
        objectiveText(objective.id, 'failed') ||
        objectiveText(objective.id, 'title'),
    },
  })),
  ...activated.map((objective) => ({
    bubble: true,
    key: 'Objective.active',
    data: {
      objective: objective.id,
      title: objectiveText(objective.id, 'title'),
      text:
        objectiveText(objective.id, 'story') ||
        objectiveText(objective.id, 'title'),
    },
  })),
];

const TOLD = {
  'Objective.active': 'story',
  'Objective.completed': 'completed',
  'Objective.failed': 'failed',
} as const;

/**
 * An objective's notice as a story (#2475), about `objective/<id>/story`, `/completed` or `/failed`: its own words, and
 *  under them, as facts, what it's worth and, for one to do, the cities it asks for and how far along it is (each part
 *  ticked or not, where it has several), all as they are when it's opened. Null for any other notice, or an objective the player hasn't got.
 */
export const objectiveStory = (
  { key, data }: Pick<Notification, 'key' | 'data'>,
  objectives: PlayerObjective[],
  yearsPerTurn: number | null = null
): ToldNotice | null => {
  const part = Object.prototype.hasOwnProperty.call(TOLD, key)
      ? TOLD[key as keyof typeof TOLD]
      : undefined,
    objective = objectives.find(
      ({ id }) =>
        id === (data as { objective?: unknown } | undefined)?.objective
    );

  if (part === undefined || objective === undefined) {
    return null;
  }

  const heading = objectiveText(objective.id, 'title'),
    toDo = part === 'story' && objective.status === 'active',
    cities = toDo ? objectiveCities(objective) : [],
    { progress, checks } = toDo
      ? toDoOf(objective, yearsPerTurn)
      : { progress: null, checks: [] },
    gold =
      part === 'failed' || objective.status === 'failed'
        ? null
        : objectiveReward(objective);

  return {
    topic: `objective/${objective.id}/${part}`,
    kicker: plainText(`ObjectivesReport.told-${part}`),
    heading,
    text: objectiveText(objective.id, part) || heading,
    ...(checks.length === 0 ? {} : { checks }),
    facts: storyFacts(cities, progress, gold),
  };
};
