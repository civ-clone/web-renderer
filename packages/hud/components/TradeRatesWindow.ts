import LockedSlider from '@civ-clone/ui-widgets/components/LockedSlider';
import LockedSliderGroup from '@civ-clone/ui-widgets/components/LockedSliderGroup';
import { OpenedTradeRates } from '@civ-clone/ui-client/lib/gameWindows';
import TradeRatesModel from '@civ-clone/ui-client/game/TradeRatesModel';
import Window from '@civ-clone/ui-component-window/Window';
import { button } from '@civ-clone/ui-component-button/button';
import { h } from '@civ-clone/ui-widgets/lib/html';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { rateClasses, rateIcons, ratePosition } from '../lib/empire';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { yieldIcon } from '@civ-clone/ui-city/components/lib/cityYields';

const rateName = (rate: string): string =>
  plainText(`${rate}.name`, { defaultValue: rate, ns: 'trade' });

/**
 * Setting the trade rates as a window, for the interface's `gameWindows` slot: a slider for each, the split at a glance,
 *  and what they give: the gold and research a turn, the turns to the next advance, and the cities in disorder. OK keeps
 *  the rates; Cancel, Escape and the close button put back the ones it opened with. When they're sent is the model's
 *  business. It isn't modal.
 */
export const tradeRatesWindow = (
  model: TradeRatesModel
): Window & OpenedTradeRates => {
  const sliders: LockedSlider[] = [],
    limitNotes = (): HTMLElement[] =>
      model.limits().map(([rate, limit]) => {
        const note = s('<p class="adjust-trade-rates-limit"></p>');

        note.textContent = plainText('Actions.AdjustTradeRates.limited', {
          rate: rateName(rate),
          limit,
        });

        return note;
      }),
    notes = s('<div class="adjust-trade-rates-limits"></div>', ...limitNotes()),
    ordered = model
      .rates()
      .sort((a, b) => ratePosition(a.rate) - ratePosition(b.rate)),
    // The split at a glance, coloured as the top bar's is.
    bar = s('<div class="adjust-trade-rates-bar" aria-hidden="true"></div>'),
    segments = ordered.map(({ rate }) => {
      const segment = s('<span class="segment"></span>');

      segment.classList.add(rateClasses[rate] ?? 'other');
      bar.append(segment);

      return segment;
    }),
    // What the rates give, read again from the cities each time the engine sends them.
    effect = s(
      '<dl class="adjust-trade-rates-effect" aria-live="polite"></dl>'
    ),
    showSplit = (): void =>
      sliders.forEach((slider, index) => {
        segments[index]!.style.flexGrow = `${slider.value()}`;
      }),
    // One term and its figure for each of gold, research and disorder: made once, the first time there's a player to
    //  count, and after that only their text changes, and only when it differs, so a screen reader hears a figure
    //  when it changes rather than the list again at every patch.
    terms: { [name: string]: HTMLElement } = {},
    term = (name: string, icon: string, title: string): void => {
      const dt = s(`<dt class="${name}"></dt>`),
        dd = s(
          `<dd class="${name}"><span class="value"></span> <span class="detail"></span></dd>`
        );

      dt.append(yieldIcon(icon), title);
      effect.append(dt, dd);
      terms[name] = dd;
    },
    shownText = new WeakMap<Element, string>(),
    show = (name: string, value: string, detail: string): void => {
      const dd = terms[name]!,
        valueElement = dd.querySelector('.value')!,
        detailElement = dd.querySelector('.detail')!;

      // Against the text last set, not what's shown: a yield it marks (#1995) is drawn as an icon, so what's shown
      //  never reads the same, and the live region would be told again on every refresh.
      if (shownText.get(valueElement) !== value) {
        shownText.set(valueElement, value);
        valueElement.textContent = value;
      }

      if (shownText.get(detailElement) !== detail) {
        shownText.set(detailElement, detail);
        detailElement.textContent = detail;
      }
    },
    was = (now: number, then: number | undefined): string =>
      then === undefined || then === now
        ? ''
        : plainText('Actions.AdjustTradeRates.Effect.was', { value: then }),
    showEffect = (): void => {
      const figures = model.figures();

      if (figures === null) {
        return;
      }

      if (Object.keys(terms).length === 0) {
        term('gold', 'Gold', plainText('Actions.AdjustTradeRates.Effect.gold'));
        term(
          'research',
          'Research',
          plainText('Actions.AdjustTradeRates.Effect.research')
        );
        term(
          'disorder',
          'Unhappiness',
          plainText('Actions.AdjustTradeRates.Effect.disorder')
        );
      }

      const { now, before } = figures;

      show(
        'gold',
        plainText('Actions.AdjustTradeRates.Effect.per-turn', {
          perTurn: now.gold,
        }),
        was(now.gold, before?.gold)
      );
      show(
        'research',
        plainText('Actions.AdjustTradeRates.Effect.per-turn', {
          perTurn: now.research,
        }),
        [
          plainText('PlayerDetails.Researching.detail', {
            turns: now.researchTurns,
            context: now.researchContext,
          }),
          was(now.research, before?.research),
        ]
          .filter((part) => part !== '')
          .join(' ')
      );
      show(
        'disorder',
        plainText('Actions.AdjustTradeRates.Effect.cities', {
          count: now.disorder,
        }),
        was(now.disorder, before?.disorder)
      );
      terms.disorder!.classList.toggle('negative', now.disorder > 0);
    },
    rateRows = s(
      '<div class="adjust-trade-rates-rates"></div>',
      ...ordered.map(({ rate, value, max }) => {
        // Each stops at its maximum, where the rules have one (Civ2's, M2d).
        const slider = new LockedSlider(
          rate,
          value,
          rateName(rate),
          max,
          yieldIcon(rateIcons[rate] ?? rate)
        );

        slider.addClass(rateClasses[rate] ?? 'other');
        sliders.push(slider);

        return slider;
      })
    ),
    // Waiting for the turn, the rates and OK are out of reach, and the window says why; Cancel and closing still work.
    waitingNote = s(
      '<p class="adjust-trade-rates-waiting" role="status" hidden></p>'
    ),
    // Moves made while End Turn's answer is awaited are held, and the figures don't follow them: said, as the answer can
    //  be a while coming while talks are open, and the moves go if the turn ends (#1183).
    heldNote = s(
      '<p class="adjust-trade-rates-waiting adjust-trade-rates-held" role="status" hidden></p>'
    ),
    okButton = h(
      button(t('Generic.ok'), { variant: 'primary' }) as HTMLButtonElement,
      {
        click: () => model.keep(),
      }
    ),
    cancelButton = h(
      button(t('Generic.cancel'), {
        variant: 'quiet',
        hotkey: 'Escape',
      }),
      {
        click: () => window.close(),
      }
    );

  waitingNote.textContent = plainText('Game.waiting');

  const window: Window = new Window(
      t('Actions.AdjustTradeRates.title'),
      s(
        '<div class="content"></div>',
        bar,
        rateRows,
        waitingNote,
        heldNote,
        notes,
        effect,
        s('<footer></footer>', okButton, cancelButton)
      ),
      {
        classes: 'adjust-trade-rates',
      }
    ),
    sliderGroup = new LockedSliderGroup(...sliders),
    // The text is put in as it shows, as a screen reader says a status when its text changes, not when it's unhidden.
    showHeld = (): void => {
      const held = model.state() === 'held';

      heldNote.hidden = !held;
      heldNote.textContent = held
        ? plainText('Actions.AdjustTradeRates.held')
        : '';
    },
    showState = (): void => {
      const waiting = model.state() === 'waiting';

      // Focus in the rows would fall to the page as they go inert, out of the window's reach for Escape.
      if (
        waiting &&
        (rateRows.contains(document.activeElement) ||
          document.activeElement === okButton)
      ) {
        cancelButton.focus();
      }

      rateRows.inert = waiting;
      waitingNote.hidden = !waiting;
      okButton.disabled = waiting;

      showHeld();
    };

  // Every move, the player's or a rebalance's, redraws the split.
  sliders.forEach((slider) =>
    slider.onInput(() => {
      model.move(
        sliders.map((each): [string, number] => [each.key(), each.value()])
      );
      showSplit();
      showHeld();
    })
  );

  showSplit();
  showEffect();
  showState();

  model.onChange((what) => {
    if (what === 'maximums') {
      const maximums = new Map(
        model.rates().map(({ rate, max }) => [rate, max])
      );

      sliders.forEach((slider) => slider.setMax(maximums.get(slider.key())!));
    } else if (what === 'rates') {
      sliderGroup.setValues(
        model.rates().map(({ rate, value }): [string, number] => [rate, value])
      );
      showSplit();
    } else if (what === 'figures') {
      notes.replaceChildren(...limitNotes());
      showEffect();
    } else {
      showState();
    }
  });

  return Object.assign(window, {
    focus: (): void => window.element().focus(),
    shown: (): boolean => window.element().isConnected,
  });
};

export default tradeRatesWindow;
