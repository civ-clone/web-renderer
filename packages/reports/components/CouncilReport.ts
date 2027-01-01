import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { Council } from '@civ-clone/ui-protocol/Requests/Council';
import { CouncilAdvice, CouncilReport } from '@civ-clone/ui-protocol/council';
import { CouncilContext, councilWords } from './lib/council';
import Window from '@civ-clone/ui-component-window/Window';
import { button } from '@civ-clone/ui-component-button/button';
import { councilPortrait } from './lib/councilPortraits';
import reportEntries from '@civ-clone/ui-client/lib/reportEntries';
import { reportOpeners } from '@civ-clone/ui-client/lib/reports';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { unlessRequestFailed } from '@civ-clone/ui-client/lib/unlessRequestFailed';
import { betweenTurns, redrawWithTurn } from '@civ-clone/ui-client/lib/offers';
import { instance as dataChanges } from '@civ-clone/ui-client/lib/DataChanges';

// Long enough to gather what one order, or a step of somebody else's turn, changes.
const ASK_AFTER = 400;

/** The council's id among the reports (`reportEntries`). */
export const COUNCIL_REPORT = 'council';

/**
 * The High Council (#2122): each adviser with what they'd have the player do, why, and a button that goes to where it's
 *  done. It stays open behind what the button opens, and is asked again as the player's game changes, so that what has
 *  been done is no longer asked for.
 */
export class CouncilWindow extends Window {
  #context: CouncilContext;
  // Whether an answer is awaited, and whether the game has changed since it was asked for.
  #asking = false;
  #stale = false;
  // How long after a change it asks, in ms, and the wait for that.
  #pause: number;
  #waiting: ReturnType<typeof setTimeout> | null = null;
  #closed = false;
  // What's shown, to leave alone (and what has the focus with it) where the answer is the same.
  #shown: string | null = null;
  #unwatch: () => void;

  constructor(context: CouncilContext, pause: number = ASK_AFTER) {
    super(
      t('Council.title'),
      s(`<p class="council-wait">${t('Council.wait')}</p>`),
      { classes: 'council' }
    );

    this.#context = { ...context };
    this.#pause = pause;
    // Anything may change the advice: somebody else's unit coming near a city is a change to a tile.
    this.#unwatch = dataChanges.watch(null, ({ player }) => {
      this.#context.player = player;
      this.#askSoon();
    });

    // Not while others take their turns: the worker has those to get on with. It asks once as the player's own starts.
    redrawWithTurn(this, () => this.#askSoon());

    this.on('close', () => {
      this.#closed = true;
      this.#unwatch();

      if (this.#waiting !== null) {
        clearTimeout(this.#waiting);
      }
    });

    this.#ask();
  }

  // Once for all that changes meanwhile: a turn ending is a great many changes, and the worker has it to get on with.
  #askSoon(): void {
    if (this.#waiting === null && !this.#closed) {
      this.#waiting = setTimeout(() => {
        this.#waiting = null;

        if (!betweenTurns()) {
          this.#ask();
        }
      }, this.#pause);
    }
  }

  // One request at a time.
  #ask(): void {
    if (this.#asking) {
      this.#stale = true;

      return;
    }

    this.#asking = true;
    this.#stale = false;

    this.#context.transport
      .request(new Council())
      .then((report) => {
        if (!this.#closed) {
          this.#show(report);
        }
      })
      .catch((error) => {
        // Nothing more to be told here: the player has been, by the window that says a request failed.
        this.#stale = false;
        this.close();
        unlessRequestFailed(error);
      })
      .finally(() => {
        this.#asking = false;

        if (this.#stale) {
          this.#askSoon();
        }
      });
  }

  #show(report: CouncilReport): void {
    const spoken = report.map((advice) => ({
        advice,
        words: councilWords(advice, this.#context),
      })),
      said = JSON.stringify(
        // The advice itself too: two cities can have the same name.
        spoken.map(({ advice, words }) => [advice, words, words.act?.label])
      );

    if (said === this.#shown) {
      return;
    }

    this.#shown = said;

    if (report.length === 0) {
      this.update(s(`<p class="council-wait">${t('Council.watching')}</p>`));

      return;
    }

    this.update(
      s(
        '<ul class="advisers"></ul>',
        ...spoken.map(({ advice }) => this.#adviser(advice))
      )
    );
  }

  #adviser(given: CouncilAdvice): HTMLElement {
    const { adviser } = given,
      { advice, why, act } = councilWords(given, this.#context),
      element = s(
        `<li class="adviser ${adviser}${
          given.say === 'quiet' ? ' quiet' : ''
        }">${councilPortrait(adviser)}<div class="speech"><h3>${t(
          `Council.${adviser}.name`
        )} <small>${t(
          `Council.${adviser}.office`
        )}</small></h3><p class="advice">${escape(advice)}</p>${
          why === '' ? '' : `<p class="why">${escape(why)}</p>`
        }</div></li>`
      );

    if (act !== null) {
      element.append(
        h(button(escape(act.label), { className: 'act' }), {
          // As it is now: the city, and what the engine offers, may have been replaced since this was drawn.
          click: () => councilWords(given, this.#context).act?.does(),
        })
      );
    }

    return element;
  }
}

/** Offers the council in the Game menu: for a page whose address asks for it (`councilAsked`), until it's for everyone. */
export const offerCouncil = (): void => {
  reportEntries.register(COUNCIL_REPORT, {
    label: 'Council.title',
    group: 'reports',
  });
  reportOpeners.register(
    COUNCIL_REPORT,
    (context) => new CouncilWindow(context)
  );
};

export default CouncilWindow;
