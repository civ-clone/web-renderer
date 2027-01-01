// Talks with other players (#449), moved out of `DataTransferClient`: the players our units have moved next to, the
//  talks a Diplomat's Meet with Leader starts, and each negotiation, a step at a time, each step chosen by the player
//  whose step it is.
//
// The talks are one promise chain. The action that started them waits for it and then offers talks with the players
//  met on the way, inside the client's flush hold, so a talk's prompt goes out before the patch of the move that
//  started it. The hand-over adds the talks with anyone met by a GoTo carried on at the start of the turn.

import { ChoiceMeta } from '@civ-clone/core-client/ChoiceMeta';
import AIClient from '@civ-clone/core-ai-client/AIClient';
import Engine from '@civ-clone/core-engine/Engine';
import { IAction } from '@civ-clone/core-diplomacy/Negotiation/Action';
import { IInteraction } from '@civ-clone/core-diplomacy/Interaction';
import Initiate from '@civ-clone/core-diplomacy/Negotiation/Initiate';
import { isMinded } from '../lib/people';
import Terminate from '@civ-clone/core-diplomacy/Negotiation/Terminate';
import Negotiation from '@civ-clone/core-diplomacy/Negotiation';
import Player from '@civ-clone/core-player/Player';
import Resolution from '@civ-clone/core-diplomacy/Proposal/Resolution';
import Unit from '@civ-clone/core-unit/Unit';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import answer from '@civ-clone/core-diplomacy/Negotiation/answer';
import { choosers } from '@civ-clone/simple-ai-client/lib/Diplomacy/negotiate';
import mayNegotiate from '@civ-clone/library-diplomacy/lib/mayNegotiate';
import playersMet, {
  playersAdded,
} from '@civ-clone/library-diplomacy/lib/playersMet';
import Automation from './Automation';
import { ClientContext, Disposer, Registries } from './ClientContext';
import Timeout from '../Error/Timeout';
import { awaitTimeout } from './refs';
import { describeError } from '../answer';
import { RelationRegistries, currentWorkerRules } from '../workerRules';
import OpenedTalks from '@civ-clone/base-diplomacy/OpenedTalks';
import mayOpenTalks, { isOpenedByRule } from '../lib/mayOpenTalks';
import Notification from '@civ-clone/ui-protocol/Notification';
import { Contact } from '@civ-clone/library-diplomacy/Interactions';
import { InteractionRegistry } from '@civ-clone/core-diplomacy/InteractionRegistry';
import Turn from '@civ-clone/core-turn-based-game/Turn';

export type TalksContext = Pick<
  ClientContext,
  | 'player'
  // Whose client chooses each step: ours, or a computer player's.
  | 'clients'
  // The player's treasuries and research, which the talks can change without an event to say so (#492).
  | 'patches'
  // Talks given up on are said, as `workerError` (#470).
  | 'transport'
  // Talks the player asked for that can't be opened are said (M2d).
  | 'notifier'
  // Each handed whole to a negotiation and the rules that say whether players may talk.
  | 'interactions'
  | 'rules'
  | 'turn'
> &
  // Our units and the units next to them, and the players still in the game, for an audience asked for.
  Registries<{ units: 'getByTile' | 'getByPlayer'; players: 'entries' }>;

// How many rounds in a row the talks may go without a step before they are ended (see `#negotiate`).
export const maxStalledRounds = 3;

export class Talks {
  #context: TalksContext;
  // The other players our units have moved next to since talks were last offered (#357): by hand, on a GoTo, or on a
  //  GoTo carried on at the start of the turn.
  #metOnTheWay: Set<Player> = new Set();
  // Talks a Diplomat's Meet with Leader started (#58), which the action that started them waits for, as it waits for
  //  talks with units met on the way (`talkToPlayersMet`).
  #talks: Promise<void> = Promise.resolve();
  // How many of the links in `#talks` have yet to settle: talks are under way while any has (#491).
  #unsettled: number = 0;
  // The computer players that asked for an audience with the player since the last hand-over
  //  (`WorkerRules.audienceEvents`, Civ2's rules, M2d), with those the game has waiting (`audiencesWaiting`, Civ1's
  //  calls to war, #1788): each heard once, at the start of the player's turn, before the players met on the way.
  #audiences: Set<Player> = new Set();
  // Those of them the game has waiting (`audiencesWaiting`), asked about again as each is held: one held before it
  //  can change what it's for (two calls against the same enemy, the first accepted).
  #waiting: Set<Player> = new Set();
  // The players whose talks the player has opened and that are queued or under way, so a second request for the same
  //  talks is ignored.
  #opened: Set<Player> = new Set();
  // What else is asked as each of the player's turns starts (`onHandOver`), automation's too: an incident offer still
  //  open after a load (`Client/incidentOffers.ts`), which automation lets pass.
  #handOvers: Set<(player: Player) => void | Promise<unknown>> = new Set();
  // Those of them still being answered (`questions`).
  #questions: Set<Promise<unknown>> = new Set();

  constructor(context: TalksContext) {
    this.#context = context;
  }

  get metOnTheWay(): Set<Player> {
    return this.#metOnTheWay;
  }

  // The talks under way, for an action to wait for before it offers talks with the players met on the way.
  get pending(): Promise<void> {
    return this.#talks;
  }

  // Whether `pending` has yet to settle: a Meet with Leader's talks, or those at the start of the turn, are open. `EndTurn`
  //  waits for them (`handleAction.ts`). Counted, as a promise can't be asked whether it has settled.
  get underWay(): boolean {
    return this.#unsettled > 0;
  }

  player(): Player {
    return this.#context.player();
  }

  // The players one of our units meets where it stands, to offer talks with once the action is over: those with a
  //  unit next to it, and whoever the rules add (`playersMet`, as a computer player's client asks).
  meetNeighboursOf(unit: Unit): void {
    playersMet(unit, this.#context.units, this.#context.rules).forEach(
      (player) => this.#metOnTheWay.add(player)
    );
  }

  // The players the rules have each of our units meet for standing where it is (`playersAdded`), as the turn starts:
  //  a unit that ended the last turn beside them would otherwise act before a word was said (#733). Civ1's rules add
  //  the players with a unit next door, so units that stand side by side meet each turn the rules allow (#1801);
  //  without such a rule, those are met only by a unit that has moved.
  meetWhereStanding(): void {
    this.#context.units
      .getByPlayer(this.player())
      .forEach((unit) =>
        playersAdded(unit, this.#context.rules).forEach((player) =>
          this.#metOnTheWay.add(player)
        )
      );
  }

  // Each link of the chain catches what its talks threw, so one that fails doesn't fail every talk after it, and every
  //  action that waits for them (#470).
  meetWithLeader(other: Player): void {
    this.#talks = this.#talks
      .then(() => this.handleNegotiation(other))
      .then(
        () => {},
        (error) => console.error(error)
      );

    this.#countUntilSettled();
  }

  // Talks the player opens with `other`, from the Foreign Advisor (M2d): led by the player, who proposes, and the other
  //  player answers. Waited for as a Meet with Leader's are.
  //  Talks already queued or open with them aren't opened again, and the rules are asked again as they start: what
  //  came before in the chain may have changed whether they may be.
  openTalks(other: Player): void {
    if (this.#opened.has(other)) {
      return;
    }

    this.#opened.add(other);

    this.#talks = this.#talks
      .then(() => {
        if (this.#mayOpenTalks(other)) {
          return this.handleNegotiation(other, true);
        }

        // Said, rather than nothing happening: the rules no longer let them talk (contact lost, say).
        this.#context.notifier.notify(
          new Notification(
            currentWorkerRules()?.tooSoonToTalk?.(this.player(), other)
              ? 'Talks.too-soon'
              : 'Talks.refused',
            { player: other }
          )
        );

        return undefined;
      })
      .then(
        () => {},
        (error) => console.error(error)
      )
      .then(() => {
        this.#opened.delete(other);
      });

    this.#countUntilSettled();
  }

  #mayOpenTalks(other: Player): boolean {
    return mayOpenTalks(this.player(), other, this.#registries());
  }

  #registries(): RelationRegistries {
    return {
      interactionRegistry: this.#context.interactions as InteractionRegistry,
      ruleRegistry: this.#context.rules,
      turn: this.#context.turn as Turn,
    };
  }

  // The player's turn has started, by hand (`handOver`) or played by automation (`TurnHandover.takeTurn`): what is asked
  //  at each turn's start (`onHandOver`) is, each with the player. One that throws is reported, and the rest still run.
  //  One that says when it's answered holds the turn's end until then (`questions`).
  turnStarted(): void {
    this.#handOvers.forEach((handOver) => {
      try {
        const answered = handOver(this.player());

        if (answered) {
          this.#questions.add(answered);

          void answered
            .catch((error) => console.error(error))
            .finally(() => this.#questions.delete(answered));
        }
      } catch (error) {
        console.error(error);
      }
    });
  }

  // What was asked as the turn started and has yet to be answered, for `EndTurn` to wait for, or null. Apart from the talks,
  //  which orders to units wait for too.
  get questions(): Promise<void> | null {
    return this.#questions.size === 0
      ? null
      : Promise.allSettled([...this.#questions]).then(() => {});
  }

  // `handOver` is called at the start of each of the player's turns (`turnStarted`), by hand or by automation, with the
  //  player, until the disposer it returns is called. It can return when what it asks is answered (`questions`).
  onHandOver(handOver: (player: Player) => void | Promise<unknown>): Disposer {
    this.#handOvers.add(handOver);

    return (): void => {
      this.#handOvers.delete(handOver);
    };
  }

  // A computer player asks for an audience (M2d): heard at the next hand-over, once however often it asks.
  audienceDue(computer: Player): void {
    this.#audiences.add(computer);
  }

  handOver(): void {
    // A rule that throws is reported, and the rest of the hand-over's talks are still held.
    try {
      this.meetWhereStanding();
    } catch (error) {
      console.error(error);
    }

    this.turnStarted();

    // With those asked for, the audiences the game has waiting (`WorkerRules.audiencesWaiting`), which a save keeps.
    try {
      this.#audiencesWaiting().forEach((computer) => {
        if (!this.#audiences.has(computer)) {
          this.#waiting.add(computer);
        }

        this.#audiences.add(computer);
      });
    } catch (error) {
      console.error(error);
    }

    // The audiences computer players asked for, then anyone the rules have our units meet where they stand, or met by
    //  a GoTo carried on at the start of the turn. An audience is heard first, as what it was asked for: talks at a
    //  border first would be taken for it (#1788). Whether a border meeting follows it is the rules' to say
    //  (`MayNegotiate`).
    //  With none asked for, no more than before, so the hand-over's talks settle as soon as they always have (#503).
    this.#talks = this.#talks
      .then(
        (): Promise<any> =>
          this.#audiences.size === 0
            ? this.talkToPlayersMet()
            : this.holdAudiences()
                .catch((error) => console.error(error))
                .then(() => this.talkToPlayersMet())
      )
      .catch((error) => console.error(error));

    this.#countUntilSettled();
  }

  // Each audience asked for since the last hand-over, a computer player's talks as it leads them: not with one a person
  //  plays now, as may be where a save keeps that it asked (#162, as in `talkToPlayersMet`), nor one no longer in the game,
  //  or one no longer in contact, nor one the game had waiting that it no longer has, asked again as it
  //  comes to be held.
  async holdAudiences(): Promise<void> {
    const waiting = new Set(this.#waiting),
      computers = Array.from(this.#audiences).filter(
        (computer) =>
          this.#context.players.entries().includes(computer) &&
          this.#isComputer(computer) &&
          this.#context.interactions
            .getByPlayers(computer, this.player())
            .some((interaction) => interaction instanceof Contact)
      );

    this.#audiences.clear();
    this.#waiting.clear();

    await computers.reduce(
      (promise, computer): Promise<any> =>
        promise.then(() =>
          !waiting.has(computer) || this.#audiencesWaiting().includes(computer)
            ? this.handleNegotiation(computer)
            : undefined
        ),
      Promise.resolve()
    );
  }

  // The computer players the game has an audience waiting for with the player (`WorkerRules.audiencesWaiting`).
  #audiencesWaiting(): Player[] {
    return currentWorkerRules()?.audiencesWaiting?.(this.player()) ?? [];
  }

  // Counts the link just added to `#talks` until it settles, either way. Off to one side, so the chain an action waits
  //  for is as it was. Registered as the link is added, it runs before anything that waits for the link.
  #countUntilSettled(): void {
    const settled = (): void => {
      this.#unsettled--;
    };

    this.#unsettled++;

    this.#talks.then(settled, settled);
  }

  // The talks with the players a unit of ours met as it acted (`talkToPlayersMet`), as a link of `#talks`, so they are
  //  under way (`underWay`) for as long as they are open, and an order sent meanwhile waits for them (#1804). Only from
  //  outside the chain: the hand-over calls `talkToPlayersMet` from inside a link of its own, and would wait on itself.
  //  With nobody met, nothing is added, and what's waited for is the chain as it is. What they threw goes to the action
  //  that began them, as before, and the chain carries on (#470).
  talkAfterAction(): Promise<void> {
    if (this.#metOnTheWay.size === 0) {
      return this.#talks;
    }

    const talks = this.#talks
      .then(() => this.talkToPlayersMet())
      .then(() => {});

    this.#talks = talks.catch(() => {});

    this.#countUntilSettled();

    return talks;
  }

  // Offers talks with each player a unit of ours has moved next to since the last time (`#metOnTheWay`), if they may
  //  talk now (`MayNegotiate`).
  //  Answers the players talked to.
  async talkToPlayersMet(): Promise<Player[]> {
    // TODO: This could be a `Rule`.
    const surroundingPlayers = Array.from(this.#metOnTheWay);

    this.#metOnTheWay.clear();

    if (surroundingPlayers.length === 0) {
      return [];
    }

    // How often players talk is the ruleset's to say (`MayNegotiate`). Never of its own accord with another person
    //  (#162): these talks are a computer player's script, which would hold both people up, one waiting on the other
    //  for every step. The two have still met (`Contact` is the engine's, made as the units come side by side).
    const talkedTo = surroundingPlayers.filter(
      (player) =>
        mayNegotiate(
          player,
          this.player(),
          this.#context.rules,
          this.#context.interactions,
          this.#context.turn
        ) && this.#isComputer(player)
    );

    await talkedTo.reduce(
      (promise, player): Promise<any> =>
        promise.then(() => this.handleNegotiation(player)),
      Promise.resolve()
    );

    return talkedTo;
  }

  // Whether a computer player plays `player`. One with no client at all, which the registry throws for, is not one to
  //  talk to either, and is no reason for the order that met them to fail.
  #isComputer(player: Player): boolean {
    try {
      return this.#context.clients.getByPlayer(player) instanceof AIClient;
    } catch (error) {
      console.warn(error);

      return false;
    }
  }

  // Gold given or taken in the talks moves without an event to say so (`civ1-diplomacy`'s `give`), so the player's
  //  treasuries (with what they gain each turn, which an agreement changes) and research are compared before and after,
  //  and what changed is sent (#492). Inside an action the flush is held, and goes with the action's patch.
  // `player` leads them, as every meeting did before Civ2's, unless the player `leads` them (talks they open).
  async handleNegotiation(
    player: Player,
    leads: boolean = false
  ): Promise<Negotiation> {
    const before = this.#context.patches.playerState(true);

    try {
      return await this.#negotiate(player, leads);
    } finally {
      this.#context.patches.playerStateChanged(before, true);
      this.#context.patches.flush();
    }
  }

  async #negotiate(player: Player, leads: boolean): Promise<Negotiation> {
    // Whoever opens them comes first (`initiator()`), and asks for the audience. Talks only an add-on lets the player
    //  open are marked as that (`OpenedTalks`), so the rule set keeps its own meetings' rules out of them.
    const NegotiationType =
        leads && isOpenedByRule(this.player(), player, this.#registries())
          ? OpenedTalks
          : Negotiation,
      negotiation = leads
        ? new NegotiationType(this.player(), player, this.#context.rules)
        : new NegotiationType(player, this.player(), this.#context.rules);

    negotiation.proceed(
      new Initiate(
        negotiation.initiator(),
        negotiation,
        this.#context.rules
      ) as IAction
    );

    // Rounds in a row in which nobody took a step: a chooser that threw, timed out or gave nothing. Asked again, as a
    //  computer player that was slow may answer next time, but not for ever: one that fails every time was asked again
    //  and again, and the worker did nothing else (#470).
    let stalled = 0,
      lastFailure: unknown = null;

    while (!negotiation.terminated()) {
      const steps = negotiation.interactions().length;

      // The steps on offer, worked out once for the first player asked: each call makes new actions.
      let offered: IAction[] | null = negotiation.nextSteps();

      // The player whose steps they are chooses: after the hand-over in a meeting at peace, your OK is for the computer
      //  player, but the next move is yours (#450).
      const players = choosers(negotiation, offered);

      await players.reduce(
        (promise: Promise<void>, player: Player) =>
          promise
            .then(async () => {
              const client = this.#context.clients.getByPlayer(player),
                nextSteps = offered ?? negotiation.nextSteps(),
                resultPromise = Promise.race([
                  client.chooseFromList(
                    new ChoiceMeta(
                      nextSteps,
                      'negotiation.next-step',
                      negotiation
                    )
                  ),
                  client instanceof AIClient
                    ? awaitTimeout(
                        500,
                        new Timeout(
                          `Timeout waiting for ${client.player().id()} (${
                            client.player().civilization().sourceClass().name
                          }) - sent ${nextSteps.length} options`
                        )
                      )
                    : new Promise<void>(() => {}),
                ]);

              offered = null;

              const interaction = await resultPromise;

              if (!interaction) {
                return;
              }

              // An answer is settled before it's recorded, so a deal that can't be carried out isn't recorded as
              //  accepted (#2133).
              if (interaction instanceof Resolution) {
                await answer(interaction, this.#context.rules);
              } else {
                negotiation.proceed(interaction);
              }
            })
            .catch((reason) => {
              console.error(reason);

              lastFailure = reason;
            }),
        Promise.resolve()
      );

      if (negotiation.terminated()) {
        break;
      }

      stalled = negotiation.interactions().length === steps ? stalled + 1 : 0;

      if (stalled >= maxStalledRounds) {
        // Ended, as though the other player had ended it: the end of talks' rules run as they would then, so a computer
        //  player bluffing about peace still means to drop it (`civ1-diplomacy`'s sham peace). Said, unless a computer
        //  player was only slow to answer, which is not something gone wrong.
        try {
          negotiation.proceed(
            new Terminate(player, negotiation, this.#context.rules) as IAction
          );
        } catch (error) {
          console.error(error);
        }

        // Nor where the player has gone from their page (#2128): no step is taken for them, which is what ends it.
        if (!(lastFailure instanceof Timeout) && !isMinded(this.player())) {
          this.#context.transport.send('workerError', {
            message: describeError(lastFailure ?? 'the talks went nowhere'),
          });
        }

        break;
      }
    }

    this.#context.interactions.register(negotiation as IInteraction);

    return negotiation;
  }
}

// The talks' engine listeners: the players met by each of our units' moves, and a Diplomat's Meet with Leader. The
//  `unit:moved` listener is registered before the patches' (`events/patchEvents.ts`), which flushes.
export const registerTalkEvents = (
  engine: Pick<Engine, 'on' | 'off'>,
  ctx: Pick<ClientContext, 'view' | 'transport'> & {
    talks: Pick<Talks, 'meetNeighboursOf' | 'meetWithLeader' | 'audienceDue'>;
    // Whether automation is on, read as each unit moves: it is turned on and off mid-game.
    automation: Pick<Automation, 'enabled'>;
    // Whether a person plays another player, whoever is minding their seat.
    isPerson: (player: Player) => boolean;
  }
): Disposer => {
  const listeners: [string, (...args: any[]) => void][] = [],
    on = (event: string, listener: (...args: any[]) => void): void => {
      engine.on(event, listener);

      listeners.push([event, listener]);
    };

  on('unit:moved', (unit: Unit) => {
    // Automation's own client does the talking for the moves it makes, as it does for halts.
    if (!ctx.view.owns(unit.player()) || ctx.automation.enabled) {
      return;
    }

    ctx.talks.meetNeighboursOf(unit);
  });

  on('player:meet-with-leader', (player: Player, other: Player) => {
    if (!ctx.view.owns(player)) {
      return;
    }

    // Not with another person (#1835): the talks are a computer player's script. The report on them opens instead, which
    //  has what may be offered them, where the player gave the order themselves.
    if (ctx.isPerson(other)) {
      if (!ctx.automation.enabled) {
        ctx.transport.send(
          'meetWithPerson',
          typeNameOf(other.civilization().sourceClass())
        );
      }

      return;
    }

    ctx.talks.meetWithLeader(other);
  });

  // A computer player asking for an audience with the player, under rules that have it ask (Civ2's, M2d): the events
  //  that mean so are the rule set's (`WorkerRules.audienceEvents`), each with the computer player and the player.
  (currentWorkerRules()?.audienceEvents ?? []).forEach((event) =>
    on(event, (computer: Player, person: Player) => {
      // Kept while automation plays the turns too: one per computer player, held at the first hand-over the player
      //  plays, if it's still in the game and in contact then (`holdAudiences`). civ2-diplomacy raises each once (a
      //  ceasefire's end, a demand to withdraw, a call for help), so one dropped would never be heard.
      if (!ctx.view.owns(person) || ctx.view.owns(computer)) {
        return;
      }

      ctx.talks.audienceDue(computer);
    })
  );

  return (): void =>
    listeners.forEach(([event, listener]) => engine.off(event, listener));
};

export default Talks;
