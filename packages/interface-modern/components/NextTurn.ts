import { Player } from '@civ-clone/ui-protocol/types';
import { Element, s } from '@dom111/element';
import { NextTurnItem } from '@civ-clone/ui-client/lib/nextTurnQueue';
import { PendingMeeting } from '@civ-clone/ui-client/lib/talks';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import Transport from '@civ-clone/ui-client/Transport';
import { TransportTranslatedNotice } from '@civ-clone/ui-protocol/Transport';
import button from '@civ-clone/ui-component-button/button';
import {
  activatePlayerAction,
  playerActionBehaviours,
} from '@civ-clone/ui-client/lib/builtInActions';
import { countOf } from '@civ-clone/ui-client/lib/raisedActions';
import endTurn from '@civ-clone/ui-client/lib/endTurn';
import playerActions, {
  actionTitle,
} from '@civ-clone/ui-client/lib/playerActions';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { setNoticeCategory } from './lib/noticeCategory';
import { t } from 'i18next';
import tooltip from '@civ-clone/ui-component-tooltip/Tooltip';

// The Next Turn button (#702), in place of the orbs under the new interface (#735): one button that names what needs
//  the player next and does it when pressed, the item's place in the queue under it, and End turn once nothing is
//  left. Enter presses it and Shift+Enter skips to the next item (`InputController`). Each item activates
//  the action as its orb would (`activatePlayerAction`), so the windows it opens are the ones the orbs open.

// The worker's notices for whose turn it is, and what the button says for each while waiting.
const waitingKeys: Record<string, string> = {
  'Game.progress.player': 'NextTurn.waiting.player',
  'Game.progress.unmet-player': 'NextTurn.waiting.unmet-player',
};

export type NextTurnDeps = {
  portal: MapPortal;
  transport: Transport;
  // The units awaiting orders: the map centred on the active one.
  centreActiveUnit: () => void;
};

export class NextTurn extends Element {
  #deps: NextTurnDeps;
  // Where the button is in the queue: kept across rebuilds, so a skipped item stays skipped until the queue wraps.
  #index = 0;
  #items: NextTurnItem[] = [];
  // Talks waiting on the player's answer: ahead of everything else, even while waiting for the other civilizations,
  //  as they may have started them, and nothing goes on until they're answered.
  #meeting: PendingMeeting | null = null;
  #player: Player | null = null;
  // The turn's queue has been built once, not waiting, since the turn started or was said again: an item new after
  //  that was raised part-way through it, by the player's own order, rather than waiting at its start.
  #primed = false;
  // Standing notices opened this turn, which leave the queue until the next: civil disorder stays until it's put
  //  right, and doesn't hold up the turn (a notice of its own dismisses itself when opened). Each with how many it
  //  stood for (`countOf`), as one raised again the same turn is offered again (#2106).
  #seen = new Map<string, number>();
  // End turn pressed: nothing more until the next turn's queue (#11).
  #sent = false;
  // The turn the queue is for: a new one starts it afresh, even if no waiting build came between (#702).
  #turn: number | null = null;
  #waiting = false;
  // Whose turn it is while waiting, from the line along the top of the page (#588): "Waiting for the Germans…" (#702).
  #waitingFor: TransportTranslatedNotice | null = null;

  constructor(element: HTMLElement, deps: NextTurnDeps) {
    super(element);

    this.#deps = deps;
  }

  build(
    queue: NextTurnItem[],
    waiting: boolean,
    player: Player,
    turn: number | null = null
  ): void {
    if (waiting || turn !== this.#turn) {
      this.#seen.clear();
    }

    if (turn !== this.#turn) {
      this.#index = 0;
      this.#items = [];
      this.#primed = false;
      this.#sent = false;
      this.#turn = turn;
    }

    // Forgotten once its action has gone, so one raised again is offered again, or once it stands for more than it did
    //  (another level for a unit whose promotion wasn't taken) (#2106).
    const counts = new Map(queue.map((item) => [item.id, this.#countOf(item)]));

    this.#seen.forEach((seen, id) => {
      const count = counts.get(id);

      if (count === undefined || count > seen) {
        this.#seen.delete(id);

        return;
      }

      this.#seen.set(id, count);
    });

    const before = new Set(this.#items.map((item) => item.id));

    // Only what can be activated: a plugin's action that does nothing would hold the button on an item it can't
    //  press (#166).
    const items = queue.filter(
        (item) =>
          !this.#seen.has(item.id) &&
          (item.kind !== 'action' || playerActionBehaviours.has(item.action._))
      ),
      current = this.#items[this.#index]?.id ?? null,
      kept = items.findIndex((item) => item.id === current);

    // The item it was on if it's still there, otherwise whatever has taken its place.
    this.#index =
      kept !== -1 ? kept : Math.max(0, Math.min(this.#index, items.length - 1));
    this.#items = items;
    this.#player = player;
    this.#waiting = waiting;

    // Until the next turn: End turn is still offered until the engine has the message.
    if (waiting || !items.some((item) => this.#isEndTurn(item))) {
      this.#sent = false;
    }

    // A question raised part-way through the turn whose placement says so opens at once, the button on it: asked by
    //  the player's own order (a Great Prophet setting out to enhance a religion), it would otherwise wait unseen behind
    //  the unit that asked it. Not while waiting, nor over talks waiting on an answer.
    const raised =
      this.#primed && !waiting && this.#meeting === null
        ? items.findIndex(
            (item) =>
              item.kind === 'action' &&
              !before.has(item.id) &&
              playerActions.get(item.action._)?.opensWhenRaised === true
          )
        : -1;

    this.#primed = !waiting;

    if (raised !== -1) {
      this.#index = raised;
    }

    this.#draw();

    if (raised !== -1) {
      this.press();
    }
  }

  /** Whether it's what a key was pressed on. */
  isAt(target: EventTarget | null): boolean {
    return (
      target instanceof globalThis.Element && target.matches('.ui-next-turn')
    );
  }

  /** Whether talks are waiting on the player's answer: Enter presses the button for them even while waiting. */
  hasMeeting(): boolean {
    return this.#meeting !== null;
  }

  /** Talks waiting on the player's answer, or null once it's given. */
  meeting(meeting: PendingMeeting | null): void {
    this.#meeting = meeting;
    this.#draw();
  }

  /** Does what the button says: the item's own action, or End turn. */
  press(): void {
    const item = this.#items[this.#index];

    if (this.#meeting !== null) {
      this.#meeting.show();

      return;
    }

    if (this.#waiting || this.#sent || !item) {
      return;
    }

    if (item.kind === 'units') {
      this.#deps.centreActiveUnit();

      return;
    }

    if (this.#isEndTurn(item)) {
      this.#sent = true;
      this.#draw();

      endTurn(this.#deps.transport);

      return;
    }

    const activated = activatePlayerAction(item.action, {
      portal: this.#deps.portal,
      transport: this.#deps.transport,
      player: this.#player ?? undefined,
      // Answered (a build or an advance chosen): gone at once, as its orb would be, rather than there to open again
      //  until the engine's next update arrives.
      complete: () => this.#drop(item.id),
    });

    // One that couldn't be (`activatePlayerAction` has said why) is gone from the queue, rather than a button that does
    //  nothing.
    if (!activated) {
      this.#drop(item.id);

      return;
    }

    // Seen, and gone from the queue for the turn, if its placement says so: opening a notice's window dismisses it, and
    //  civil disorder stays an action until it's put right, and doesn't hold up the turn, nor does a plugin's that may
    //  be left for later. Now, as nothing the engine sends may follow.
    if (playerActions.get(item.action._)?.leavesQueueOnceOpened === true) {
      this.#drop(item.id);
    }
  }

  // Out of the queue for the rest of the turn, and the button on to what took its place.
  #drop(id: string): void {
    const index = this.#items.findIndex((item) => item.id === id);

    // Gone already: it was remembered as it went, if it was still on offer.
    if (index === -1) {
      return;
    }

    this.#seen.set(id, this.#countOf(this.#items[index]!));

    this.#items = this.#items.filter((item) => item.id !== id);

    if (index < this.#index) {
      this.#index--;
    }

    this.#index = Math.min(this.#index, Math.max(0, this.#items.length - 1));
    this.#draw();
  }

  /** The turn is the player's, said by the game. Said again part-way through a turn (#162), the game has been sent
   *  whole and is played from there: an End turn or an answer sent before may never have arrived, so End turn is
   *  offered again, and so is whatever was opened and still waits. Nothing is drawn: the game's data follows. */
  turnStarted(): void {
    this.#seen.clear();
    this.#primed = false;
    this.#sent = false;
  }

  /** Who the game is waiting for: the worker's `Game.progress.player` or `Game.progress.unmet-player` notice, which
   *  names only a civilization the player has met (#59). Anything else, or null, says the other civilizations. */
  waitingFor(notice: TransportTranslatedNotice | null): void {
    this.#waitingFor =
      notice !== null && notice.key in waitingKeys ? notice : null;

    if (this.#waiting) {
      this.#draw();
    }
  }

  /** On to the next item, back to the first after the last. End turn is one of them when it's offered, which is when
   *  only the notices, which don't hold up the turn, are left. */
  skip(): void {
    if (this.#meeting !== null || this.#waiting || this.#items.length < 2) {
      return;
    }

    this.#index = (this.#index + 1) % this.#items.length;
    this.#draw();
  }

  // How many of what it's about an item stands for: one, unless its action's placement says (#2088).
  #countOf(item: NextTurnItem): number {
    return item.kind === 'action' ? countOf(item.action) : 1;
  }

  // The items other than End turn, which is offered only when nothing the engine must have is left.
  #count(): number {
    return this.#items.filter((item) => !this.#isEndTurn(item)).length;
  }

  #isEndTurn(item: NextTurnItem | undefined): boolean {
    return item?.kind === 'action' && item.action._ === 'EndTurn';
  }

  // As text: the button's label is its `textContent`, and its tooltip's title is too (#855).
  #label(item: NextTurnItem | undefined): string {
    if (this.#waiting && this.#waitingFor !== null) {
      return String(
        t(waitingKeys[this.#waitingFor.key]!, {
          ...this.#waitingFor.data,
          skipOnVariables: false,
        })
      );
    }

    if (this.#waiting || !item) {
      return t('Game.waiting');
    }

    if (item.kind === 'units') {
      return t('NextTurn.units', { count: item.count });
    }

    return actionTitle(item.action);
  }

  #draw(): void {
    const meeting = this.#meeting,
      // Nothing to press but the talks' window while they wait on an answer.
      idle = meeting === null && this.#waiting,
      item = meeting === null ? this.#items[this.#index] : undefined,
      ready = this.#isEndTurn(item),
      label =
        meeting === null
          ? this.#label(item)
          : t('NextTurn.meeting', { leader: meeting.leader }),
      count = this.#count(),
      next = button('', {
        variant: ready ? 'primary' : 'secondary',
        hotkey: idle ? null : 'Enter',
        className: 'ui-next-turn',
        disabled: meeting === null && (this.#waiting || this.#sent || !item),
      }),
      text = s('<span class="ui-next-turn-label"></span>');

    text.textContent = label;
    next.append(text);

    if (ready) {
      next.insertAdjacentHTML('afterbegin', glyph('end-turn'));
    } else if (meeting !== null || (item && !this.#waiting)) {
      // A small orb in the tint the item's own orb has, so each kind has its colour (#702).
      next.dataset.kind =
        meeting !== null
          ? 'meeting'
          : item!.kind === 'units'
          ? 'units'
          : item!.action._;

      if (item?.kind === 'action') {
        setNoticeCategory(next, item.action);
      }

      next.prepend(
        s('<span class="ui-next-turn-swatch" aria-hidden="true"></span>')
      );
    }

    if (meeting === null && !ready && !this.#waiting && count > 0) {
      const place = s('<span class="ui-next-turn-place"></span>');

      place.textContent = t('NextTurn.place', {
        place: this.#index + 1,
        count,
      });
      next.append(place);
    }

    next.addEventListener('click', () => this.press());

    const focused = this.element().contains(document.activeElement);

    // In the page before its tooltip is given, so an open one moves to it from the button it replaces.
    this.element().replaceChildren(
      s('<div class="ui-next-turn-holder"></div>', next)
    );

    tooltip(
      next,
      () => ({
        title: label,
        rows: idle
          ? []
          : [
              ['Enter', t('NextTurn.Keys.press')],
              ...(meeting === null && this.#items.length > 1
                ? ([['Shift+Enter', t('NextTurn.Keys.skip')]] as [
                    string,
                    string
                  ][])
                : []),
            ],
      }),
      { key: 'next-turn' }
    );

    // Focus stays on the button through a redraw, for Space as well as Enter.
    if (focused && document.activeElement !== next && !next.disabled) {
      next.focus();
    }
  }
}

export default NextTurn;
