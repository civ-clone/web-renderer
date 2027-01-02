import {
  ChoiceMeta,
  DataForChoiceMeta,
} from '@civ-clone/core-client/ChoiceMeta';
import { Client, IClient } from '@civ-clone/core-client/Client';
import City from '@civ-clone/core-city/City';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import registries from './Client/registries';
import Advance from '@civ-clone/core-science/Advance';
import Player from '@civ-clone/core-player/Player';
import PlayerTile from '@civ-clone/core-player-world/PlayerTile';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Tile from '@civ-clone/core-world/Tile';
import { View, playerView } from './Client/View';
import { filterToReference } from './Client/refs';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import Transport from '@civ-clone/core-data-client/Transport';
import Unit from '@civ-clone/core-unit/Unit';
import ActionsState from './Client/ActionsState';
import Automation from './Client/Automation';
import { instance as engineInstance } from '@civ-clone/core-engine/Engine';
import { instance as playerGovernmentRegistryInstance } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import Government from '@civ-clone/core-government/Government';
import PlayerGovernment from '@civ-clone/core-government/PlayerGovernment';
import { revolutionTerms } from '@civ-clone/base-government-change/lib/terms';
import { governmentOf } from './lib/governmentOf';
import { defaultTopCitiesLimit } from './lib/topCities';
import {
  TopCitiesRow,
  CivilizationScore,
  GameOverDetails,
} from '@civ-clone/ui-protocol/reports';
import GameResult from '@civ-clone/core-turn-based-game/GameResult';
import {
  makeDataFilter,
  serialiseCity,
  serialisePlayer,
  serialiseTile,
  serialiseUnit,
} from './Client/visibilityFilter';
import PlayerPatches from './Client/PlayerPatches';
import Notifier from './Client/Notifier';
import CityNewsCollector from './Client/cityNews';
import registerCheats from './Client/cheats';
import registerRequests, {
  civilizationScore as civilizationScoreFor,
  topCities as topCitiesFor,
} from './Client/requests';
import registerGameEnd, { gameOver as gameOverFor } from './Client/gameEnd';
import Notification from '@civ-clone/ui-protocol/Notification';
import registerNotifications from './Client/notifications/registerNotifications';
import registerPatchEvents from './Client/events/patchEvents';
import Offers from './Client/Offers';
import { isMinded, isPersonsSeat, setMinded } from './lib/people';
import Terminate from '@civ-clone/core-diplomacy/Negotiation/Terminate';
import Talks, { registerTalkEvents } from './Client/Talks';
import registerIncidentOffers from './Client/incidentOffers';
import registerRevolutionOffers from './Client/revolutionOffers';
import ChoicePrompt from './Client/ChoicePrompt';
import registerBattleEvents from './Client/battleEvents';
import registerMapEvents from './Client/mapEvents';
import registerDiplomatEvents from './Client/diplomatEvents';
import registerObserveCity from './Client/observeCity';
import TurnHandover, {
  registerTurnHandoverEvents,
} from './Client/TurnHandover';
import { handleAction as handleActionFor } from './Client/handleAction';
import { ClientContext, Disposer } from './Client/ClientContext';
// Last, as registering these used to follow every import here.
import './Client/registerAdditionalData';
import { currentWorkerRules } from './workerRules';

export class DataTransferClient extends Client implements IClient {
  // Asks the player to choose, each prompt open answered in turn (see `Client/ChoicePrompt.ts`).
  #choicePrompt: ChoicePrompt;
  // What the client's modules share: the player, the transport, the patches, the notifications, automation, the talks
  //  and the registries (see `Client/ClientContext.ts`). Made once, in the constructor.
  #context: ClientContext;
  #offers: Offers;
  // Called as the turn comes of a player who is away (#2128), in place of playing it: `null` for one who is here.
  #away: (() => void) | null;
  // While whoever played this seat is waited for (`wait`): whether it is their turn.
  #waiting: (() => boolean) | null = null;
  // A turn of theirs that started while they were waited for, and is still all to do: taken once they are back, or
  //  once the computer is to play it.
  #turnWaiting: (() => void) | null = null;
  // The turn of a player who is away that waits, for the computer to play if the others agree to it.
  #awayTurn: (() => void) | null = null;
  // What the page was told when the player's civilization was destroyed and the game went on (#2347).
  #destroyedEnding: GameOverDetails | null = null;
  // Set by `dispose`: a choice or the initial data asked for from then on is never sent.
  #disposed: boolean = false;
  // What undoes each registration below: the engine listeners and the transport receivers (`dispose`).
  #disposers: Disposer[] = [];
  // The turn handed to the UI and back, and each `action` it sends acted on (see `Client/TurnHandover.ts`).
  #turnHandover: TurnHandover;

  constructor(
    player: Player,
    transport: Transport<TransportDataMap>,
    {
      automationEnabled = false,
      away = null,
      notices = [],
      readOnly = false,
      remote = false,
      shared = false,
      view: givenView,
    }: {
      automationEnabled?: boolean;
      // A person who is neither at this page nor connected to it (#2128): the game is passed on to them as a file when
      //  their turn comes, which this is called to do, and the turn is never played here. Until then the computer minds
      //  their seat as it does a guest's who has gone (`leave`), and nothing they are told is sent: it is held, for the
      //  file to keep (`notices`).
      away?: (() => void) | null;
      // What the player was told while they were away, as a file kept it: they are told with whatever else waits for
      //  their turn to be handed over.
      notices?: Notification[];
      // A game with other people in it, played at their own pages in turn (#2128): no cheats, and no retiring or keeping
      //  playing, as for `remote`, which are everyone's to lose.
      shared?: boolean;
      // A player whose page is somewhere else (#162), and isn't trusted with the game as the host's own page is: no
      //  cheats, and no retiring or keeping playing, which end or go on with the game for everyone.
      remote?: boolean;
      // Whose game the client sends (#613): the player's own view unless the observer gives it one of several
      //  civilisations, or of the whole map, with this player as its primary.
      view?: View;
      // An observer's view of the player (#607): everything the player is sent, nothing the UI could do as them. No
      //  cheats, no `action`s, no talks, no retiring or keeping playing, and the notifications are never held for a
      //  hand-over that never comes. The client isn't the player's in the `ClientRegistry`: their own client plays.
      readOnly?: boolean;
    } = {}
  ) {
    super(player);

    this.#away = away;

    // The player's actions as the frontend was last sent them (#411, #323), and what the player may see, which every
    //  payload goes through (see `Client/visibilityFilter.ts`), made with them.
    const actions = new ActionsState(),
      view = givenView ?? playerView(() => this.player(), registries),
      dataFilter = makeDataFilter(() => view, actions),
      notifier = new Notifier(transport, dataFilter, { noticesOnly: readOnly }),
      // The turn each player who has come into the game since was given a first government (#2077).
      newcomers = new WeakMap<Player, number>(),
      context = {
        player: () => view.primary(),
        view,
        watching: readOnly,
        transport,
        actions,
        dataFilter,
        patches: new PlayerPatches(transport, dataFilter, actions, () => view),
        notifier,
        cityNews: new CityNewsCollector(
          () => this.player(),
          (notification) => notifier.notify(notification),
          (other: Player) => view.owns(other)
        ),
        hasMet: (other: Player) => view.hasMet(other),
        hasEmbassy: (other: Player) => view.hasEmbassy(other),
        hasSeen: (tile: Tile) => view.hasSeen(tile),
        unitsOn: (tile: Tile) => registries.units.getByTile(tile),
        government: (player: Player) =>
          playerGovernmentRegistryInstance.getByPlayer(player),
        isNewcomer: (player: Player): boolean =>
          newcomers.get(player) === registries.turn.value(),
        isInterim: (government: Government): boolean => {
          const terms = revolutionTerms(registries.rules);

          return terms !== null && government instanceof terms.Interim;
        },
        governmentChoiceDue: (player: Player): boolean => {
          const playerGovernment = governmentOf(player);

          return (
            playerGovernment !== null &&
            additionalDataRegistryInstance
              .getByType(PlayerGovernment)
              .some(
                (additionalData) =>
                  additionalData.key() === 'anarchyTurns' &&
                  additionalData.data(playerGovernment) === 0
              )
          );
        },
        civilizationScore: () => this.civilizationScore(),
        handleAction: (...args: any[]) => this.handleAction(...args),
        ...registries,
      };

    // Automation and the talks read the context too, so they join it last (see `Client/Automation.ts`,
    //  `Client/Talks.ts`).
    this.#context = Object.assign(context, {
      automation: new Automation(
        new SimpleAIClient(player),
        automationEnabled || away !== null,
        context
      ),
      talks: new Talks(context),
    });

    this.#offers = new Offers(this.#context);
    this.#choicePrompt = new ChoicePrompt(transport, dataFilter);

    // The turn handed to the UI and back: it listens for the UI's `action`s, and holds our notifications until the
    //  hand-over (see `Client/TurnHandover.ts`).
    this.#turnHandover = new TurnHandover(this.#context, {
      listenForActions: !readOnly,
      shared: remote || shared,
    });
    notifier.holdWhile(
      () => !readOnly && this.#turnHandover.holdsNotifications()
    );
    notifier.hold(notices);

    // No meeting is opened with a player who is away, and they answer no offers, as for a guest who has gone.
    if (away !== null) {
      setMinded(player, true);
      // What they are told is kept for them, for the file, whoever plays their turns meanwhile (`playFor`).
      notifier.keep();
    }

    // In this order, which is the order of the receivers and the engine listeners: the cheats and the lists the cheat
    //  menu asks for (`Client/cheats.ts`); what the UI asks for (`Client/requests.ts`); the talks' `unit:moved` before
    //  the patches', which flushes (`Client/Talks.ts`); a GoTo that stopped next to a choice
    //  (`Client/TurnHandover.ts`); a move or a battle as it happens (`Client/mapEvents.ts`); what each engine event
    //  changes of what the player is sent
    //  (`Client/events/patchEvents.ts`); a Diplomat's embassy report and investigated city (`Client/diplomatEvents.ts`);
    //  how the game ends for us (`Client/gameEnd.ts`); and what the player is told of, last, so that what an event
    //  changes is queued before the player is told of it (`Client/notifications/registerNotifications.ts`).
    const on = (event: string, listener: (...args: any[]) => void): void => {
      engineInstance.on(event, listener);

      this.#disposers.push(() => engineInstance.off(event, listener));
    };

    if (!readOnly && !remote && !shared) {
      this.#disposers.push(registerCheats(transport, this.#context));
    }

    this.#disposers.push(
      registerRequests(
        transport,
        this.#context,
        (choiceId) => this.#choicePrompt.asking(choiceId),
        () => this.#turnHandover.handedOver
      )
    );

    on('engine:plugins:load:failed', (packagePath, error) => {
      console.log(packagePath + ' failed to load');
      console.error(error);
    });

    // What each battle the player sees sounds like (#126): not for a watcher, whose game the page doesn't play.
    if (!readOnly) {
      this.#disposers.push(
        registerBattleEvents(engineInstance, this.#context),
        registerTalkEvents(engineInstance, {
          ...this.#context,
          isPerson: (other) => isPersonsSeat(other, registries.clients),
        }),
        // A revolution the rules offer (Civ2's, M2d), asked as any other choice.
        registerRevolutionOffers(engineInstance, {
          ...this.#context,
          choose: (meta) => this.chooseFromList(meta),
        }),
        // An incident the rules let the victim answer (Civ2's, M2d part 2), asked the same way.
        registerIncidentOffers(engineInstance, {
          ...this.#context,
          choose: (meta) => this.chooseFromList(meta),
        }),
        registerTurnHandoverEvents(engineInstance, this.#turnHandover),
        // What else the rules ask as a turn starts (Civ3's).
        this.#context.talks.onHandOver((player) =>
          currentWorkerRules()?.turnQuestions?.(player)
        )
      );
    }

    // A move or a battle the player sees, as it happens (`Client/mapEvents.ts`): before the patches', which flush on
    //  `unit:moved`, so it reaches the page before the squares it changes. A watcher sees them too.
    this.#disposers.push(registerMapEvents(engineInstance, this.#context));
    this.#disposers.push(registerPatchEvents(engineInstance, this.#context));

    // A Diplomat's report opens a window on the page: not for a watcher, who opens a city of their own accord instead
    //  (#613), for the same read-only screen.
    if (!readOnly) {
      this.#disposers.push(
        registerDiplomatEvents(engineInstance, this.#context)
      );
    } else {
      this.#disposers.push(registerObserveCity(transport, this.#context));
    }

    // Famine (#400). A city shrinks for many reasons, most of them told some other way or not at all (Settlers built,
    //  no Aqueduct), so a shrinking city has no notice of its own. `city:shrink` carries its cause (the Settlers, the
    //  Attack lost, `Aqueduct`, `FoodExhausted`, `Captured`) for any that should have one. The famine comes with the
    //  unit it costs the city, if the engine says one (#969): "Settlers lost." in place of "Famine feared.".
    on('city:food-storage-exhausted', (city: City, unit?: Unit) => {
      const news = this.#context.cityNews.of(city);

      news.famine = true;
      news.famineUnitLost = unit ?? null;
    });

    // What our poor start was given as the game is set up, under Civ1's own rules (#1781), as v474.05's opening
    //  "Skills:" line says (civd `NEWGAME.C`): kept for the welcome, which goes with the game. By class name, as every
    //  advance is named on the wire.
    on(
      'player:start-helped',
      (player: Player, settlers: boolean, advances: (typeof Advance)[]) => {
        if (!view.owns(player)) {
          return;
        }

        this.#turnHandover.startHelped({
          settlers,
          advances: advances.map((AdvanceType) => AdvanceType.name),
        });
      }
    );

    this.#disposers.push(
      registerGameEnd(engineInstance, this.#context, {
        readOnly: readOnly || remote || shared,
        shared: remote || shared,
        // And the others' game has since ended: what a page that comes back is told is that.
        ended: (ending): void => {
          this.#destroyedEnding = ending;
        },
        // Destroyed while the game goes on for the others (#2347): nothing more is ours to answer, and a turn of
        //  ours that was under way, or waiting to be taken, is over.
        destroyed: (ending): void => {
          this.#destroyedEnding = ending;
          this.#context.automation.setEnabled(true);
          this.#context.automation.setStandingIn((): boolean => true);
          this.#choicePrompt.abandon();

          if (!this.#takeTurnWaiting()) {
            this.#turnHandover.playOut();
          }

          this.playFor();
          transport.send('turnEnded', null);
        },
      })
    );

    on(
      'player:government:changed',
      (player: Player, government: Government, previous: Government | null) => {
        if (previous === null) {
          newcomers.set(player, registries.turn.value());
        }
      }
    );

    // A view of nobody's own (the whole map, #613) has nobody to be told: the notices are the primary player's.
    if (view.owners().length > 0) {
      this.#disposers.push(
        registerNotifications(engineInstance, this.#context)
      );
    }
  }

  /**
   * Stop listening: to every engine event and every message from the UI, the `action`s of the turn under way, and the
   * answers to the choices pending. From then on an engine event sends the player nothing and a message is ignored; a
   * turn under way played by hand never ends, and a choice pending never settles. A hand-over still to come is called
   * off, and a turn, a choice or the initial data asked of the client afterwards sends nothing (and the turn and the
   * choice never settle).
   *
   * Not undone:
   * - what was queued before, which a later `flush()` still sends;
   * - the notifications held until the hand-over, which stay held;
   * - a turn's end 10 ms after `turnEnded`, an action being handled, the talks under way and the news of the engine
   *   call under way, if any of these is pending;
   * - an automated turn under way, which still sends its whole-player patch and ends once automation has played it;
   * - the stand-ins and the AdditionalData providers, which every client shares;
   * - the client's place in the `ClientRegistry`, which is its owner's.
   */
  dispose(): void {
    this.#disposed = true;
    this.#turnWaiting = null;
    this.#disposers.splice(0).forEach((dispose) => dispose());
    this.#choicePrompt.cancel();
    this.#turnHandover.dispose();
  }

  /**
   * Whoever played this seat has gone (#162): the computer plays it from here, the rest of a turn under way and the
   * answer to anything they were being asked included, so that nobody else is kept waiting on them. What they
   * are told is kept for them meanwhile. Undone with `arrive` when they are back.
   */
  leave(): void {
    setMinded(this.player(), true);
    // What they are told while the computer plays is kept for them, as it is for somebody away.
    this.#context.notifier.keep();
    this.#context.automation.setEnabled(true);
    this.#choicePrompt.abandon();

    // A turn that waited for them is the computer's to take, from its start; one they had begun is played out.
    if (!this.#takeTurnWaiting()) {
      this.#turnHandover.playOut();
    }
  }

  #takeTurnWaiting(): boolean {
    const take = this.#turnWaiting;

    this.#turnWaiting = null;
    take?.();

    return take !== null;
  }

  /**
   * Whoever played this seat has gone, and is waited for (#2128): nobody plays it, so a turn of theirs waits until
   * they are back, or the game is passed on to them as a file. No meeting is opened with them meanwhile, and what
   * they are asked outside a turn of their own is answered for them (`Automation#answers`). The others may still have
   * the computer play for them (`leave`).
   */
  wait(theirTurn: () => boolean): void {
    // Their civilization is destroyed (#2347): nothing is theirs to wait for. What they are told is still kept.
    if (this.#destroyedEnding !== null) {
      this.#context.notifier.keep();

      return;
    }

    setMinded(this.player(), true);
    // Nothing reaches a page that has gone: what they are told is kept until they are back, or for the file.
    this.#context.notifier.keep();
    this.#waiting = theirTurn;
    this.#context.automation.setStandingIn((): boolean => !theirTurn());

    // What they were asked outside a turn of their own keeps somebody else waiting: answered for them, and an offer
    //  among it is let pass, whatever the answer (`incidentOffers`, `revolutionOffers`).
    if (!theirTurn()) {
      this.#choicePrompt.abandon();
    }
  }

  /**
   * The others have agreed that the computer plays for this player, who is away (#2128): the turn that waits for them
   * and those after it, until the game is opened as them again. What they are told is still kept for them.
   */
  playFor(): void {
    const turn = this.#awayTurn;

    this.#away = null;
    this.#awayTurn = null;
    turn?.();
  }

  /**
   * The player somewhere else is here, or here again at a page that knows nothing of the game (#162): theirs to play,
   * with the game as it stands when there is one (`game`), and whatever they were being asked.
   */
  arrive(game: boolean): void {
    if (this.#disposed) {
      return;
    }

    // Their civilization was destroyed while the game went on (#2347): a page that wasn't there to hear it, or has
    //  been loaded again, is shown the game as it stands and told so. Nothing is theirs to play.
    if (this.#destroyedEnding !== null) {
      if (game) {
        this.#turnHandover.sendInitialData();
        this.#context.transport.send('turnEnded', null);
      }

      // What they were told while they were gone, and are from now on.
      this.#context.notifier.resume();
      this.#context.transport.send('gameOver', this.#destroyedEnding);

      return;
    }

    setMinded(this.player(), false);
    this.#context.automation.setEnabled(false);
    this.#context.automation.setStandingIn(null);
    this.#waiting = null;

    if (game) {
      this.#turnHandover.sendInitialData();
    }

    // A turn that waited for them is taken now, as it would have been with them there; otherwise they are told
    //  whether the turn is theirs.
    if (!this.#takeTurnWaiting() && game) {
      this.#turnHandover.sendTurnState();
    }

    // What they were told while they were gone, now that their page has the game to read it against.
    this.#context.notifier.resume();
    this.#choicePrompt.askAgain();
  }

  // Whether the player's civilization was destroyed while the game went on for the others (#2347).
  destroyed(): boolean {
    return this.#destroyedEnding !== null;
  }

  /** What the player has been told that waits to be sent: for a player who is away (#2128), all of it. */
  notices(): Notification[] {
    return this.#context.notifier.held();
  }

  setAutomationEnabled(enabled: boolean): void {
    this.#context.automation.setEnabled(enabled);
  }

  override async chooseFromList<Name extends keyof ChoiceMetaDataMap>(
    meta: ChoiceMeta<Name>
  ): Promise<DataForChoiceMeta<ChoiceMeta<Name>>> {
    const answer = this.#choose(meta);

    // However it's answered: asked, the only one there is, or by the computer.
    if (meta.key() === 'capture-city.steal-advance') {
      void answer.then(() =>
        this.#sendDecided(meta.data() as unknown as City | undefined)
      );
    } else if ((meta.key() as string) === 'city.raze') {
      // Which cities are theirs, and not only what each is like.
      void answer.then((razed) => {
        if (razed) {
          this.#context.patches.player();
        }

        this.#sendDecided();
      });
    } else if (
      ['research.free-advance', 'trespass.leave-or-fight'].includes(meta.key())
    ) {
      void answer.then(() => this.#sendDecided());
    }

    return answer;
  }

  async #choose<Name extends keyof ChoiceMetaDataMap>(
    meta: ChoiceMeta<Name>
  ): Promise<DataForChoiceMeta<ChoiceMeta<Name>>> {
    // A client done with asks nothing more (`dispose`).
    if (this.#disposed) {
      return new Promise(() => {});
    }

    // Answered for them where the computer plays for them, and where they are waited for (`wait`) and it isn't their
    //  own turn: what is asked in somebody else's would keep that player waiting, with nothing to say why.
    if (this.#context.automation.answers) {
      return this.#answerFor(meta);
    }

    if (meta.choices().length === 1 && 'negotiation.next-step' !== meta.key()) {
      const [choice] = meta.choices();

      return new Promise<DataForChoiceMeta<ChoiceMeta<Name>>>((resolve) =>
        resolve(choice!.value())
      );
    }

    // Sent to the UI to choose, alongside any other prompt open (see `Client/ChoicePrompt.ts`), or chosen at random if
    //  it answers with an unknown id.
    return this.#choicePrompt.promptChoice(meta, () =>
      // Whoever was asked has gone from their page meanwhile (`ChoicePrompt#abandon`), or the computer plays for them
      //  now: answered for them.
      isMinded(this.player()) || this.#context.automation.enabled
        ? this.#answerFor(meta)
        : super.chooseFromList(meta)
    );
  }

  // The advance taken for a captured city is chosen once the move that took it is done and its patch sent, and can decide
  //  what the city goes on building (Civ2's, #2422). So what it changed is sent once the engine has settled it, which it
  //  does as the answer reaches it: a task later. What learning the advance queued goes too. A choice can come without
  //  its city, as `data` is optional.
  //  An advance that comes free (Civ3's) is chosen as late, and has no city.
  //  Whether to raze a city just taken (Civ3's) is answered as late too: the city gone is queued as it goes.
  #sendDecided(city?: City): void {
    setTimeout((): void => {
      if (this.#disposed) {
        return;
      }

      try {
        if (city && !city.destroyed()) {
          this.#context.patches.city(city);
        }

        this.#context.patches.actions();
        this.#context.patches.flush();
      } catch (error) {
        console.error(error);
      }
    }, 0);
  }

  // What is answered in the place of a player who isn't asked: one the computer plays for, or one who has gone from
  //  their page and is waited for (#2128). Nothing is agreed for somebody who isn't there:
  //  - talks under way are left, where leaving is offered, and otherwise no step is taken, which ends them;
  //  - for one who is only waited for, an offer after an incident is let pass and a revolution not started, as they
  //    are coming back (`incidentOffers`, `revolutionOffers`, which also hold where the computer plays);
  //  - the Palace is moved from a capital that falls, where that is offered;
  //  - no election is called and nobody is voted for, and an advance that comes free is the first in the list;
  //  - anything else is chosen as a computer player's client chooses it: which advance to take.
  #answerFor<Name extends keyof ChoiceMetaDataMap>(
    meta: ChoiceMeta<Name>
  ): Promise<DataForChoiceMeta<ChoiceMeta<Name>>> {
    type Answer = DataForChoiceMeta<ChoiceMeta<Name>>;

    const key: string = meta.key();

    if (key === 'negotiation.next-step' && isMinded(this.player())) {
      return Promise.resolve(
        meta
          .choices()
          .map((choice) => choice.value())
          .find(
            (step) => step instanceof Terminate && step.by() === this.player()
          ) as Answer
      );
    }

    if (
      !this.#context.automation.enabled &&
      [
        'diplomacy.incident-offer',
        'diplomacy.incident-offer-alliance',
        'government.revolution-offer',
      ].includes(key)
    ) {
      return Promise.resolve(false as Answer);
    }

    // Whether to pay for the Palace to move as the capital falls (Civilization II): paid, as it is only asked of
    //  somebody who can, and what goes with the Palace otherwise, a spaceship with it, isn't to be had back for gold.
    if (key === 'capture-city.palace-escape') {
      return Promise.resolve(true as Answer);
    }

    // Whether to hold an election in the United Nations (Civilization III): not said, so it's asked again when they're back.
    //  Held, another could win the game by it, and refused, it would be 20 turns before they were asked.
    if (key === 'united-nations.hold-election') {
      return Promise.resolve(null as Answer);
    }

    // Whether to raze a city just taken (Civilization III): kept, as it can still be razed that turn and never be had back.
    if (key === 'city.raze') {
      return Promise.resolve(false as Answer);
    }

    // Whether to go to war sooner than leave another's land (Civilization III): not for somebody who isn't there.
    if (key === 'trespass.leave-or-fight') {
      return Promise.resolve(null as Answer);
    }

    // Whom to vote for in the United Nations (Civilization III): nobody, as their vote could lose them the game.
    if (key === 'united-nations.vote') {
      return Promise.resolve(null as Answer);
    }

    // What to say to what a council votes on, and what to put to it (Civilization IV): nothing, as either could lose them
    //  the game, and they're asked again about the next.
    if (key === 'council.vote') {
      return Promise.resolve('abstain' as Answer);
    }

    if (key === 'council.propose') {
      return Promise.resolve(null as Answer);
    }

    // Which advance to take for nothing (Civilization III): the rules put what they are learning first, then the dearest.
    if (key === 'research.free-advance') {
      return Promise.resolve(meta.choices()[0]!.value() as Answer);
    }

    return this.#context.automation.client.chooseFromList(
      meta
    ) as Promise<Answer>;
  }

  // What the UI sends on `action`, acted on (see `Client/handleAction.ts`). Says whether the turn is over. Not `async`,
  //  so that it settles when the action's handler does, inside the listener's hold on flushes.
  handleAction(...args: any[]): Promise<boolean> {
    return handleActionFor(this.#context, ...args);
  }

  /**
   * Send the player's whole state, as the first hand-over does (see `Client/TurnHandover.ts`).
   *
   * For tests (`patchRefs.ts`): the UI can't ask for it.
   */
  initialData(): void {
    // A client done with sends nothing more (`dispose`).
    if (this.#disposed) {
      return;
    }

    this.#turnHandover.sendInitialData();
  }

  /**
   * The game, for a player somewhere else, as soon as there is one to send (#162), or for one whose loaded game goes on
   * with another player's turn (#2266), and that the turn isn't theirs yet: their page would otherwise take orders
   * nobody is listening for, and wait on answers that never come.
   */
  greet(): void {
    if (this.#disposed) {
      return;
    }

    this.#turnHandover.sendInitialData();
    this.#turnHandover.sendTurnState();
  }

  /**
   * Send the player whole again, as a hand-over does on a later turn, with the turn and the year: what an observer's
   * client (#607) does as each turn ends, having no hand-over of its own.
   */
  refresh(): void {
    // A client done with sends nothing more (`dispose`).
    if (this.#disposed) {
      return;
    }

    const { patches, turn, year, view } = this.#context;

    patches.update(turn.id(), () => turn.toPlainObject());
    patches.update(year.id(), () => year.toPlainObject());

    // A view of nobody's own (the whole map, #613) shows nothing of the primary player but its turn and year: it is
    //  not sent whole, nor are its actions.
    if (view.owners().length > 0) {
      patches.wholePlayer(
        filterToReference(PlayerWorld, PlayerTile, Tile),
        'add'
      );
      patches.otherMembers();
    }

    patches.flush();
  }

  /**
   * Send the patches queued for the player, unless an action is being handled (see `PlayerPatches.flush()`).
   *
   * For tests: the UI can't ask for it, and the client flushes itself after each action, each move and each hand-over.
   */
  flush(): void {
    this.#context.patches.flush();
  }

  civilizationScore(): CivilizationScore {
    return civilizationScoreFor(this.#context);
  }

  // How the game ended, for the ending window (#176).
  gameOver(gameResult: GameResult): GameOverDetails {
    return gameOverFor(this.#context, gameResult);
  }

  topCities(limit: number = defaultTopCitiesLimit): TopCitiesRow[] {
    return topCitiesFor(this.#context, limit);
  }

  // One of the player's tiles in full, as a tile patch sends it (#138).
  serialiseTile(playerTile: PlayerTile): ObjectMap {
    return serialiseTile(this.#context.dataFilter, playerTile);
  }

  // The whole player as the frontend should hold it now, for a test to compare with what it does hold (#411).
  serialisePlayer(): ObjectMap {
    return serialisePlayer(
      this.#context.dataFilter,
      this.player(),
      this.#context.actions
    );
  }

  // One of the player's units, as a patch of the unit sends it (#411).
  serialiseUnit(unit: Unit): ObjectMap {
    return serialiseUnit(this.#context.dataFilter, unit);
  }

  // One of the player's cities, as a patch of the city sends it (#411).
  serialiseCity(city: City): ObjectMap {
    return serialiseCity(this.#context.dataFilter, city);
  }

  // The player's turn, handed to the UI, or played by automation (see `Client/TurnHandover.ts`), with the offers people
  //  have sent them put to them first (see `Client/Offers.ts`).
  override takeTurn(): Promise<void> {
    // The turn of a player who is away isn't played here (#2128): the game is passed on to them, and waits. Nothing is
    //  done for the turn first, so that it is all still to do when their own page takes it.
    if (this.#away !== null) {
      if (this.#disposed) {
        return new Promise(() => {});
      }

      const away = this.#away;

      // It waits, unless the others have the computer play for them (`playFor`), which may be said at once.
      return new Promise((resolve): void => {
        this.#awayTurn = (): void =>
          resolve(this.#offers.aroundTurn(() => this.#turnHandover.takeTurn()));

        away();
      });
    }

    // Nor is the turn of a player who has gone from their page and is waited for (`wait`): begun for nobody, it would
    //  hold its audiences and tell its news to a page that isn't there, and a file passed on to them would be without
    //  them. It is taken when they are back (`arrive`), or when the computer is to play it (`leave`).
    if (this.#waiting !== null && !this.#context.automation.enabled) {
      return new Promise((resolve): void => {
        this.#turnWaiting = (): void =>
          resolve(this.#offers.aroundTurn(() => this.#turnHandover.takeTurn()));
      });
    }

    return this.#offers.aroundTurn(() => this.#turnHandover.takeTurn());
  }
}

export default DataTransferClient;
