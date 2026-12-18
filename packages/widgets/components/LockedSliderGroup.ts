import LockedSlider from './LockedSlider';
import rebalance from '../lib/rebalance';

export class LockedSliderGroup {
  #sliders;
  #rebalancing = false;

  constructor(...sliders: LockedSlider[]) {
    this.#sliders = sliders;

    this.#sliders.forEach((slider) =>
      slider.onInput(() => {
        // Moving the other sliders fires their listeners too: only the slider the player moved rebalances, or the
        //  nested rebalances move it away from the value they chose (#485).
        if (this.#rebalancing) {
          return;
        }

        this.#rebalancing = true;
        this.rebalance(slider);
        this.#rebalancing = false;
      })
    );
  }

  // The others share what's left of 100, each within its bounds (`rebalance`). Only a slider whose value changes is set:
  //  setting one fills in a number box the player has just cleared to type into (#485).
  private rebalance(slider: LockedSlider): void {
    const sliders = this.#sliders,
      before = sliders.map((each) => each.value());

    rebalance(
      sliders.map((each) => ({
        value: each.value(),
        max: each.max(),
        locked: each.isLocked(),
      })),
      sliders.indexOf(slider)
    ).forEach((value, index) => {
      const each = sliders[index]!;

      if (value === before[index]) {
        return;
      }

      each.set(String(value));

      // A locked slider that has to move is unlocked, so what the window shows is what it holds.
      if (each !== slider && each.isLocked()) {
        each.unlock();
      }
    });
  }

  /**
   * Sets each slider named in `values` to its value as it stands, without rebalancing the others: the rates as the
   *  engine holds them, which already come to 100 (#1169).
   */
  setValues(values: [string, number][]): void {
    this.#rebalancing = true;

    try {
      values.forEach(([key, value]) =>
        this.#sliders.find((slider) => slider.key() === key)?.set(String(value))
      );
    } finally {
      this.#rebalancing = false;
    }
  }

  /** Whether the rates come to 100, as the engine needs them to. */
  balanced(): boolean {
    return this.total() === 100;
  }

  sliders(): LockedSlider[] {
    return this.#sliders;
  }

  private total(sliders = this.#sliders): number {
    return sliders.reduce((total, slider) => total + slider.value(), 0);
  }
}

export default LockedSliderGroup;
