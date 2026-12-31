import {
  CivilopediaEntry,
  CivilopediaKind,
} from '@civ-clone/ui-protocol/civilopedia';
import CivilopediaRequest from '@civ-clone/ui-protocol/Requests/Civilopedia';
import { RequirementData } from '@civ-clone/ui-protocol/requirements';
import Requirements from '@civ-clone/ui-protocol/Requests/Requirements';
import Transport from '../Transport';
import i18next from 'i18next';

// What the Civilopedia (#183) has to say, as the worker gives it, with nothing of how it's shown (#2237): every entry,
//  by its save key, and the requirements they're worded from.

export interface CivilopediaData {
  entries: Map<string, CivilopediaEntry>;
  requirements: Map<string, RequirementData>;
}

// The entries are definitions, the same for the whole game, so they are asked for once per transport and game: the
//  plugins, and so the ruleset, are loaded once for each, and the costs are those before any city or difficulty changes
//  them.
const loaded = new WeakMap<Transport, Promise<CivilopediaData>>();
// Each transport's entries once they've come, for what shouldn't ask for them itself (`entryLink`).
const settled = new WeakMap<Transport, CivilopediaData>();

/** `transport`'s entries if they've been loaded already, without asking for them. */
export const loadedCivilopedia = (
  transport: Transport
): CivilopediaData | undefined => settled.get(transport);

/** Forgets `transport`'s entries: its game has gone (#673), and the next may be played by other rules. */
export const forgetCivilopedia = (transport: Transport): void => {
  loaded.delete(transport);
  settled.delete(transport);
};

export const loadCivilopedia = (
  transport: Transport
): Promise<CivilopediaData> => {
  if (!loaded.has(transport)) {
    // The answers typed here: `tsconfig.json`, which checks this file through `ChoiceHandler`, sees them as `any`.
    const request = Promise.all([
      transport.request(new CivilopediaRequest()),
      transport.request(new Requirements()),
    ]).then(
      ([entries, requirements]: [CivilopediaEntry[], RequirementData[]]) => ({
        // A yield within another with no words of its own (an improvement's upkeep in gold) is left to its group's
        //  entry (#1276), which its effects then link to instead.
        entries: new Map(
          entries
            .filter(
              (entry) =>
                entry.kind !== 'yield' ||
                entry.name === entry.yield ||
                i18next.exists(`Civilopedia.text.${entry.text ?? entry.key}`)
            )
            .map((entry) => [entry.key, entry])
        ),
        requirements: new Map(
          requirements.map((requirement) => [requirement.id, requirement])
        ),
      })
    );

    request.then(
      (data) => {
        if (loaded.get(transport) === request) {
          settled.set(transport, data);
        }
      },
      () => {}
    );

    // A failure is asked again next time, not kept: unless another game's have been asked for since.
    request.catch(() => {
      if (loaded.get(transport) === request) {
        loaded.delete(transport);
      }
    });

    loaded.set(transport, request);
  }

  return loaded.get(transport)!;
};

/**
 * The entry with save key `name` among `kinds`, or else the one of those kinds with that class name: how a build list
 *  or a city's improvement names what it is, by its class name, where an entry's key is its save key
 *  (`TempleImprovement`).
 */
export const entryNamed = (
  data: CivilopediaData,
  name: string,
  kinds: CivilopediaKind[]
): CivilopediaEntry | undefined => {
  const keyed = data.entries.get(name);

  return keyed !== undefined && kinds.includes(keyed.kind)
    ? keyed
    : Array.from(data.entries.values()).find(
        (entry) => entry.name === name && kinds.includes(entry.kind)
      );
};
