import { CivilopediaData, loadCivilopedia } from '../lib/civilopedia';
import {
  CivilopediaEntry,
  CivilopediaEntryInForce,
} from '@civ-clone/ui-protocol/civilopedia';
import CivilopediaInForce from '@civ-clone/ui-protocol/Requests/CivilopediaInForce';
import Transport from '../Transport';

// The Civilopedia while it's open, with no page in it (#2237): its entries, asked for as it opens; the one being read and
//  those read before it; and what of it applies to the player now (#1310), unless they ask for every case. The
//  interface's `reports` slot draws it.

/** The entry being read. */
export type CivilopediaPage = {
  /** With the effects to show, those that apply to the player now or every one, and what it leads to for them. */
  entry: CivilopediaEntry;
  /** Whether it shows every case, where that's more than what applies now; `null` where there's nothing to switch. */
  everyCase: boolean | null;
};

/** Why it's to be drawn again: its entries came, or never will; another entry, or none, is to be read, from its top;
 *  or more was learnt, or asked, of the one that is. */
export type CivilopediaChange = 'loaded' | 'entry' | 'effects';

export class CivilopediaModel {
  #data: CivilopediaData | null = null;
  #everyCase: boolean = false;
  #failed: boolean = false;
  #history: string[] = [];
  #inForce: CivilopediaEntryInForce | null = null;
  #key: string | null = null;
  #listener: (what: CivilopediaChange) => void = () => {};
  // The entry asked for before they'd come.
  #pending: string | null;
  #transport: Transport;

  // `key` is the entry to start at, by its save key (`RailroadAdvance`).
  constructor(transport: Transport, key: string | null = null) {
    this.#pending = key;
    this.#transport = transport;

    loadCivilopedia(transport).then(
      (data) => {
        this.#data = data;

        if (this.#pending !== null) {
          this.#read(this.#pending);
        }

        this.#listener('loaded');
      },
      () => {
        this.#failed = true;
        this.#listener('loaded');
      }
    );
  }

  /** Has `listener` told each time there's something to draw again. */
  onChange(listener: (what: CivilopediaChange) => void): void {
    this.#listener = listener;
  }

  status(): 'loading' | 'failed' | 'ready' {
    return this.#data !== null ? 'ready' : this.#failed ? 'failed' : 'loading';
  }

  /** Every entry, for the index and what an entry links to: `null` until they've come. */
  data(): CivilopediaData | null {
    return this.#data;
  }

  /** The save key of the entry being read, or `null` for the index alone. */
  shown(): string | null {
    return this.#key;
  }

  /** The entry being read, or `null` for the index alone. */
  page(): CivilopediaPage | null {
    const entry =
      this.#key === null ? undefined : this.#data?.entries.get(this.#key);

    if (entry === undefined) {
      return null;
    }

    const all = entry.effects ?? [],
      differs =
        this.#inForce != null &&
        JSON.stringify(this.#inForce.effects) !== JSON.stringify(all);

    return {
      entry: {
        ...entry,
        effects: differs && !this.#everyCase ? this.#inForce!.effects : all,
        // What it leads to is never another civilization's own, whichever cases are shown.
        leadsTo: this.#inForce?.leadsTo ?? entry.leadsTo,
      },
      everyCase: differs ? this.#everyCase : null,
    };
  }

  /** Reads the entry with save key `key`, if there is one, remembering the one before for `back`. */
  show(key: string): void {
    if (this.#data === null) {
      // Still loading: read once it has.
      this.#pending = key;

      return;
    }

    const before = this.#key;

    if (!this.#read(key)) {
      return;
    }

    if (before !== null && before !== key) {
      this.#history.push(before);
    }

    this.#listener('entry');
  }

  /** Reads the entry before this one, or goes to the index where there's none. */
  back(): void {
    const previous = this.#history.pop();

    if (previous === undefined || !this.#read(previous)) {
      this.#key = null;
    }

    this.#listener('entry');
  }

  /** Switches between every case and what applies to the player now. */
  toggleEveryCase(): void {
    this.#everyCase = !this.#everyCase;
    this.#listener('effects');
  }

  #read(key: string): boolean {
    if (!this.#data?.entries.has(key)) {
      return false;
    }

    this.#key = key;
    // Each entry starts at what applies to the player, whichever the last one showed.
    this.#everyCase = false;
    this.#inForce = null;

    // What applies to the player now (#1310), asked each time as their advances change: every case until it's answered,
    //  and when there's no one playing (the title screen, an observer) or no answer.
    this.#transport.request(new CivilopediaInForce(key)).then(
      (inForce: CivilopediaEntryInForce | null) => {
        if (this.#key === key) {
          // One from a host of an older version hasn't this shape, and is no answer.
          this.#inForce = Array.isArray(inForce?.effects) ? inForce : null;
          this.#listener('effects');
        }
      },
      () => {}
    );

    return true;
  }
}

export default CivilopediaModel;
