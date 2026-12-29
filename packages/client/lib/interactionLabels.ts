import {
  Dialogue,
  DiplomacyAction,
  Interactions,
  Player,
  Resolution,
} from '@civ-clone/ui-protocol/types';
import instanceOf from './instanceOf';
import { interactionWords } from './interactionWords';
import { titledLeader } from './relations';
import { t } from 'i18next';

/** A line of the talks: who said it (`null` for the scene, said by nobody), what they said, and whether it's ours. */
export interface NegotiationLine {
  speaker: string | null;
  text: string;
  own: boolean;
}

// What a step of the talks with another leader says, and what each of the player's answers to it says. Used by
//  `choiceModel` and the windows that show the talks.

// Those that have failed, each logged once: the talks are drawn often.
const failed = new Set<string>();

// What a plugin has its own kind of proposal say. One that fails is logged, and the translations say it.
const wordsOf = (interaction: Interactions, own: boolean): string | null => {
  try {
    return interactionWords.get(interaction._)?.(interaction, own) ?? null;
  } catch (error) {
    if (!failed.has(interaction._)) {
      failed.add(interaction._);
      console.error(`What ${interaction._} says couldn't be read:`, error);
    }

    return null;
  }
};

// The wording can depend on what kind of proposal it is (a demand for gold or for an advance, say) and on whether
//  it's one of our own choices (#427). i18next's `context` picks `key_own-gold`, or failing that `key` itself: it does
//  not try `key_gold` on the way, so one of our own choices that reads differently for each kind needs a key for each.
export const interactionContext = (
    interaction: Interactions,
    own: boolean
  ): string | undefined => {
    const kind =
      (interaction as { kind?: string }).kind ??
      (interaction as { proposal?: { kind?: string } }).proposal?.kind;

    return (
      [own ? 'own' : null, kind ?? null]
        .filter((part) => part !== null)
        .join('-') || undefined
    );
  },
  // `answer`: a resolution the other player made of one of our own proposals (in talks we lead, Civ2's, M2d), worded as
  //  their answer to us where there are words for it (`Answer.<proposal>.<resolution>`, or `Answer.<proposal>.Sold`), and otherwise as it always is.
  interactionLabel = (
    interaction: Interactions,
    own = false,
    answer = false
  ) => {
    const context = interactionContext(interaction, own),
      words = wordsOf(interaction, own);

    if (words !== null) {
      return words;
    }

    if (instanceOf(interaction, 'Dialogue')) {
      return t(`${interaction._}.${(interaction as Dialogue).key}`, {
        interaction,
        defaultValue: interaction._,
        ns: 'diplomacy',
      });
    }

    if (instanceOf(interaction, 'Proposal')) {
      return t(interaction._, {
        context,
        interaction,
        defaultValue: interaction._,
        ns: 'diplomacy',
      });
    }

    if (instanceOf(interaction, 'Resolution')) {
      const { proposal } = interaction as Resolution,
        key = `Resolution.${proposal._}.${interaction._}`,
        // Agreed with nothing left to hand over: they sold us an advance instead (Civ2's, #2206).
        sold =
          interaction._ === 'Accept' &&
          (proposal as { settled?: { terms?: unknown[] } | null }).settled
            ?.terms?.length === 0,
        answers = [
          ...(sold ? [`Answer.${proposal._}.Sold`] : []),
          `Answer.${proposal._}.${interaction._}`,
        ];

      return t(answer ? [...answers, key] : key, {
        context,
        interaction,
        defaultValue: interaction._,
        ns: 'diplomacy',
      });
    }

    return t(`Action.${interaction._}`, {
      interaction,
      defaultValue: interaction._,
      ns: 'diplomacy',
    });
  },
  /**
   * Who said `interaction`: its `by`, or for a resolution without one, the player the proposal was made to, who is the
   *  one answering it (#751). `null` when it can't be told.
   */
  speakerOf = (interaction: Interactions | null): Player | null => {
    if (interaction === null) {
      return null;
    }

    // A resolution is an action of its own, by whoever answered; from a save that didn't send it, the one the proposal
    //  was made to.
    if (instanceOf(interaction, 'Resolution')) {
      const resolution = interaction as Resolution;

      return resolution.by ?? resolution.proposal?.for?.[0] ?? null;
    }

    return (interaction as DiplomacyAction).by ?? null;
  },
  /**
   * Whether `interaction` is the scene rather than anyone's words: an emissary arriving ("An emissary from Germany
   *  wishes to speak with you…"), what an exchange took ("In exchange, the Germans take Bronze Working."), or the
   *  hand-over to the player ("You respond..."), or the player's own Senate signing the peace they refused ("You are
   *  overruled by the Senate. Treaty signed.", #133). Said by nobody (#751).
   */
  narrated = (interaction: Interactions): boolean =>
    instanceOf(interaction, 'Initiate') ||
    instanceOf(interaction, 'AdvanceTaken') ||
    (instanceOf(interaction, 'Dialogue') &&
      ['handover', 'overruled'].includes((interaction as Dialogue).key)),
  /** A player as the talks name them: their leader, with their title under rules with titles, or failing one, their nation. */
  playerName = (player: Player): string =>
    player.civilization?.leader
      ? titledLeader(
          t('Generic.leader-name', {
            leader: player.civilization.leader._,
            player,
          }),
          player.civilization.leaderTitle
        )
      : t('Generic.civilization-name.plural', {
          civilization: player.civilization?._,
          player,
        }),
  /** A line of the talks: who said it, `You` for `us`, and what they said, in our own words where it's ours. */
  negotiationLine = (
    interaction: Interactions,
    us: Player | null
  ): NegotiationLine => {
    const by = speakerOf(interaction),
      speaker = narrated(interaction) ? null : by,
      // Only by id, and only one there is: a player sent without one is nobody's but their own. The scene is ours too
      //  where it's our doing: our emissary sent, in talks we open (M2d).
      ours = us?.id !== undefined && by?.id !== undefined && by.id === us.id,
      own = speaker !== null && ours,
      // Their answer to a proposal of ours.
      answer =
        !ours &&
        instanceOf(interaction, 'Resolution') &&
        us?.id !== undefined &&
        (interaction as Resolution).proposal?.by?.id === us.id;

    return {
      speaker:
        speaker === null
          ? null
          : own
          ? t('Negotiation.you')
          : playerName(speaker),
      text: interactionLabel(interaction, ours, answer),
      own,
    };
  };
