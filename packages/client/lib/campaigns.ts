// Campaigns: ordered collections of scenarios, played one after another (`protocol/lib/campaign.ts`). Which there are,
//  what each is called, which chapters have been won and so which can be played. Free of DOM imports: `menus` shows
//  them, and `chapterEnding.ts` says how one ended.

import {
  CampaignChapter,
  CampaignDescription,
} from '@civ-clone/ui-protocol/lib/campaign';
import { paragraphs } from './noticeText';
import { parseBooleanParam } from './parseBooleanParam';
import plainText from '@civ-clone/ui-platform/lib/plainText';

/** Whether the page's address asks for campaigns (`?campaigns=1`), which aren't offered yet. */
export const campaignsAsked = (
  search: string = globalThis.location?.search ?? ''
): boolean =>
  parseBooleanParam(new URLSearchParams(search).get('campaigns'), false);

// Those the build has (`src/js/addOns.ts`), once the page's entry gives them, which it does only where they're asked for.
let installed: CampaignDescription[] = [];

/** Says which campaigns there are. None, unless it does: then nothing shows one, and a chapter ends as any scenario. */
export const setCampaigns = (campaigns: CampaignDescription[]): void => {
  installed = campaigns.map(({ id, chapters }) => ({
    id,
    chapters: chapters.map((chapter) => ({ ...chapter })),
  }));
};

export const installedCampaigns = (): CampaignDescription[] => installed;

/** A chapter with its campaign, by their ids: null where there is no such chapter here, whatever a save says. */
export const findChapter = (
  id: string | undefined,
  chapterId: string | undefined
): { campaign: CampaignDescription; chapter: CampaignChapter } | null => {
  const campaign = installed.find((campaign) => campaign.id === id),
    chapter = campaign?.chapters.find(({ id }) => id === chapterId);

  return campaign === undefined || chapter === undefined
    ? null
    : { campaign, chapter };
};

/**
 * The chapter a game is, for whoever plays it as `civilization`: null where this page has no such chapter, and where
 *  they play another side than the chapter's own, having taken it over as a save was loaded. The game is then as any
 *  other for them.
 */
export const chapterPlayed = (
  played: { id: string; chapter: string } | null | undefined,
  civilization: string | undefined
): { campaign: CampaignDescription; chapter: CampaignChapter } | null => {
  const found = findChapter(played?.id, played?.chapter);

  return found?.chapter.seat === civilization ? found : null;
};

/**
 * What a campaign's package says of it (`Campaign.<id>.name`, `.description`, `.introduction`): its id for want of a
 *  name, and nothing for want of the others.
 */
export const campaignText = (
  { id }: CampaignDescription,
  part: 'name' | 'description' | 'introduction'
): string =>
  plainText(`Campaign.${id}.${part}`, {
    defaultValue: part === 'name' ? id : '',
  });

/**
 * What it says of a chapter (`Campaign.<id>.chapters.<chapter>.title`, `.when`, `.briefing`, `.won`, `.lost`): its id
 *  for want of a title, and nothing for want of the others.
 */
export const chapterText = (
  { id }: CampaignDescription,
  { id: chapter }: CampaignChapter,
  part: 'title' | 'when' | 'briefing' | 'won' | 'lost'
): string =>
  plainText(`Campaign.${id}.chapters.${chapter}.${part}`, {
    defaultValue: part === 'title' ? chapter : '',
  });

/** Some words of a campaign's, a paragraph each: none for no words. */
export const inParagraphs = (text: string): string[] =>
  [paragraphs(text)].flat().filter((part) => part !== '');

export type CampaignStorage = Pick<Storage, 'getItem' | 'setItem'>;

const storageKey = 'civ.campaigns';

const browserStorage = (): CampaignStorage | null =>
  globalThis.localStorage ?? null;

const readAll = (
  storage: () => CampaignStorage | null
): { [campaign: string]: unknown } => {
  try {
    const parsed = JSON.parse(storage()?.getItem(storageKey) ?? '{}');

    return parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
};

// The chapters won that the browser wouldn't keep, by campaign: this page knows of them until it's closed.
const unkept = new Map<string, string[]>();

const keptIds = (
  id: string,
  storage: () => CampaignStorage | null
): string[] => {
  const all = readAll(storage),
    won = Object.prototype.hasOwnProperty.call(all, id) ? all[id] : [];

  return Array.isArray(won)
    ? won.filter((chapter): chapter is string => typeof chapter === 'string')
    : [];
};

const wonIds = (
  id: string,
  storage: () => CampaignStorage | null
): string[] => [
  ...new Set([...keptIds(id, storage), ...(unkept.get(id) ?? [])]),
];

/** Which of `campaign`'s chapters have been won in this browser, by id, in the campaign's order. */
export const chaptersWon = (
  { id, chapters }: CampaignDescription,
  storage: () => CampaignStorage | null = browserStorage
): string[] => {
  const won = wonIds(id, storage);

  return chapters
    .map(({ id }) => id)
    .filter((chapter) => won.includes(chapter));
};

/**
 * Keeps that a chapter has been won, in this browser and in no save. Won is won: nothing takes it back, and winning it
 *  again changes nothing. One there is no longer such a chapter for is kept too, should the campaign have it again.
 *  Where the browser won't keep it, this page does, until it's closed.
 */
export const keepChapterWon = (
  { id }: CampaignDescription,
  { id: chapter }: CampaignChapter,
  storage: () => CampaignStorage | null = browserStorage
): void => {
  if (keptIds(id, storage).includes(chapter)) {
    return;
  }

  const won = [...new Set([...wonIds(id, storage), chapter])];

  try {
    const keeper = storage();

    if (keeper === null) {
      throw new Error('There is no storage.');
    }

    keeper.setItem(
      storageKey,
      JSON.stringify({ ...readAll(storage), [id]: won })
    );
    unkept.delete(id);
  } catch {
    // Storage is blocked or full.
    unkept.set(id, won);
  }
};

/** Whether a chapter has been won, is the one to play next, or waits for those before it. */
export type ChapterState = 'done' | 'next' | 'locked';

/** Each chapter of `campaign`, in order, and how it stands: the first not won is next, and any after it are locked. */
export const chapterStates = (
  campaign: CampaignDescription,
  won: string[] = chaptersWon(campaign)
): { chapter: CampaignChapter; state: ChapterState }[] => {
  const next = campaign.chapters.find(({ id }) => !won.includes(id));

  return campaign.chapters.map((chapter) => ({
    chapter,
    state: won.includes(chapter.id)
      ? 'done'
      : chapter === next
      ? 'next'
      : 'locked',
  }));
};

/**
 * The chapter to go on to from `chapter`, which has been won: the one after it, or null after the last, where the
 *  campaign is finished.
 */
export const chapterAfter = (
  { chapters }: CampaignDescription,
  { id }: CampaignChapter
): CampaignChapter | null =>
  chapters[chapters.findIndex((chapter) => chapter.id === id) + 1] ?? null;

/** What the menu is to open once it's back from a game: a campaign, or one of its chapters. */
export type CampaignPlace = { id: string; chapter?: string };

// Kept for the tab, as going back to the menu can take a new page (an interface chosen during the game, say).
const placeKey = 'civ.campaignPlace';

let place: CampaignPlace | null = null;

/** Has the menu open `next` when it's back. The caller then goes back to it. */
export const goToCampaign = (next: CampaignPlace): void => {
  place = next;

  try {
    globalThis.sessionStorage?.setItem(placeKey, JSON.stringify(next));
  } catch {
    // Only this page knows, then.
  }
};

/** What the menu is to open, said once: null for nothing. */
export const takeCampaignPlace = (): CampaignPlace | null => {
  let found = place;

  place = null;

  try {
    const kept = globalThis.sessionStorage?.getItem(placeKey) ?? null;

    globalThis.sessionStorage?.removeItem(placeKey);

    found ??= kept === null ? null : JSON.parse(kept);
  } catch {
    // Storage that is blocked, or that says nothing sensible.
  }

  return typeof found?.id === 'string' ? found : null;
};
