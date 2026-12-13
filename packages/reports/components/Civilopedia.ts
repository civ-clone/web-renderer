import {
  CivilopediaEffect,
  CivilopediaEntry,
  CivilopediaKind,
  yieldEntryKey,
} from '@civ-clone/ui-protocol/civilopedia';
import {
  EntriesByKey,
  classLink,
  entryName,
  subjectLine,
  targetLine,
  whereHtml,
} from './lib/requirements';
import CivilopediaInForce from '@civ-clone/ui-protocol/Requests/CivilopediaInForce';
import CivilopediaRequest from '@civ-clone/ui-protocol/Requests/Civilopedia';
import { effectLines } from './lib/effects';
import { yieldIcon } from '@civ-clone/ui-city/components/lib/cityYields';
import yieldKinds from '@civ-clone/ui-assets/lib/yieldKinds';
import { RequirementData } from '@civ-clone/ui-protocol/requirements';
import Requirements from '@civ-clone/ui-protocol/Requests/Requirements';
import Transport from '@civ-clone/ui-client/Transport';
import FilterableWindow from '@civ-clone/ui-component-window/FilterableWindow';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';
import i18next, { t } from 'i18next';
import { kindsInOrder } from './lib/civilopediaKinds';

// The Civilopedia (#183): an entry for everything the game knows, each saying what it needs, what it leads to, what
//  makes it obsolete, what replaces it and what makes it work better, linked to one another. Civ1 grouped its entries
//  the same way, but every line here comes from the engine's data (#37), so a plugin's units and advances have entries
//  with no change here, and there is no descriptive text. Icons wait for #64.

export interface CivilopediaData {
  entries: EntriesByKey;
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
                i18next.exists(`Civilopedia.text.${entry.key}`)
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

// The order a page lists an entry's requirements in, each line saying its relation ("Needs", "Obsolete with"). A
//  relation a plugin adds comes after these.
const relations: string[] = [
  'requires',
  'excludedBy',
  'obsoletedBy',
  'replacedBy',
  'enhancedBy',
];

const rank = (requirement: RequirementData): number => {
  const index = relations.indexOf(requirement.relation);

  return index === -1 ? relations.length : index;
};

const inOrder = (requirements: RequirementData[]): RequirementData[] =>
  // `sort` is stable, so entries keep the order they were added in within a relation.
  [...requirements].sort((a, b) => rank(a) - rank(b));

const byName = (a: CivilopediaEntry, b: CivilopediaEntry): number =>
  entryName(a).localeCompare(entryName(b));

// Ages in the order a civilization moves through them (#1076); everything else by name.
const inIndexOrder = (a: CivilopediaEntry, b: CivilopediaEntry): number =>
  a.order !== undefined && b.order !== undefined
    ? a.order - b.order
    : byName(a, b);

const section = (heading: string, lines: string[]): string =>
  lines.length === 0
    ? ''
    : `<section><h4>${heading}</h4><ul>${lines
        .map((line) => `<li>${line}</li>`)
        .join('')}</ul></section>`;

const unique = (lines: string[]): string[] => Array.from(new Set(lines));

// Whether `value`, an entry's effects or a field of one, names the yield `entry` is about (#1276): by its class name,
//  or, for a yield of its own, a yield within it that has no entry.
const namesYield = (
  value: unknown,
  entry: CivilopediaEntry,
  entries: Map<string, CivilopediaEntry>
): boolean => {
  if (Array.isArray(value)) {
    return value.some((item) => namesYield(item, entry, entries));
  }

  if (value === null || typeof value !== 'object') {
    return false;
  }

  const { name, yield: group } = value as { name?: unknown; yield?: unknown };

  if (typeof group === 'string' && typeof name === 'string') {
    return (
      name === entry.name ||
      (entry.name === entry.yield &&
        group === entry.name &&
        !entries.has(yieldEntryKey(name)))
    );
  }

  return Object.values(value).some((item) => namesYield(item, entry, entries));
};

/** An entry's page, as HTML. */
export const entryHtml = (
  entry: CivilopediaEntry,
  { entries, requirements }: CivilopediaData
): string => {
  const about = entry.requires
      .map((id) => requirements.get(id))
      .filter((requirement): requirement is RequirementData => !!requirement),
    leadsTo = entry.leadsTo
      .map((id) => requirements.get(id))
      .filter((requirement): requirement is RequirementData => !!requirement),
    // A terrain is no requirement's target: tile improvements name it among the terrains they go on.
    goesHere = Array.from(requirements.values()).filter(
      (requirement) => requirement.where?.includes(entry.key) ?? false
    ),
    facts = [
      ...(entry.stats === null
        ? []
        : [
            t('Civilopedia.stats', {
              attack: entry.stats.attack,
              defense: entry.stats.defence,
              movement: entry.stats.movement,
            }),
          ]),
      ...(entry.cost === null
        ? []
        : [t('Civilopedia.cost', { cost: entry.cost })]),
    ];

  // What a concept, or any entry, says of itself (#1821), from the translations: `Civilopedia.text.<key>`, with the
  //  values a plugin gives its own entries to say (their numbers, from its rules), as `replace`, so none can be taken
  //  for one of i18next's own options (`ns`, `context`, `count`…).
  const text = i18next.exists(`Civilopedia.text.${entry.key}`)
    ? `<p class="entry-text">${t(`Civilopedia.text.${entry.key}`, {
        replace: entry.values ?? {},
      })}</p>`
    : '';

  const lines = [
    text,
    facts.length === 0 ? '' : `<p class="entry-facts">${facts.join(' · ')}</p>`,
    // An advance's age, and an age's advances, by name (#1076).
    section(
      t('Civilopedia.heading.age'),
      entry.age === undefined ? [] : [classLink(entry.age, entries)]
    ),
    section(
      t('Civilopedia.heading.advances'),
      (entry.advances ?? [])
        .map((key) => entries.get(key))
        .filter((advance): advance is CivilopediaEntry => !!advance)
        .sort(byName)
        .map((advance) => classLink(advance.key, entries))
    ),
    // What it does, as the rules describe it (#1196).
    section(
      t('Civilopedia.heading.effects'),
      effectLines(entry.effects ?? [], entries, entry.kind)
    ),
    // A yield's: what changes it (#1276), each entry whose effects name it, or a yield within it with no entry of its
    //  own (a building's upkeep in gold, for Gold).
    section(
      t('Civilopedia.heading.changed-by'),
      entry.kind === 'yield'
        ? Array.from(entries.values())
            .filter(
              (other) =>
                other.kind !== 'yield' &&
                namesYield(other.effects, entry, entries)
            )
            .sort(byName)
            .map((other) => classLink(other.key, entries))
        : []
    ),
    section(
      t('Civilopedia.heading.subject'),
      unique(
        inOrder(about)
          .flatMap((requirement) => [
            subjectLine(requirement, entries),
            whereHtml(requirement, entries),
          ])
          .filter((line): line is string => line !== null)
      )
    ),
    section(
      t('Civilopedia.heading.target'),
      unique(
        inOrder(leadsTo).map((requirement) => targetLine(requirement, entries))
      )
    ),
    // What a game's plugin points it to (#1821).
    section(
      t('Civilopedia.heading.links'),
      unique((entry.links ?? []).map((key) => classLink(key, entries)))
    ),
    section(
      t('Civilopedia.heading.goes-here'),
      unique(
        goesHere.map((requirement) => classLink(requirement.subject, entries))
      )
    ),
  ].join('');

  return [
    // A yield's name has its icon before it (#1276), as where the effects name it.
    `<h3 class="entry-name">${
      entry.kind === 'yield' && entry.yield !== undefined
        ? `<span class="civilopedia-yield" data-yield-icon="${escape(
            entry.yield
          )}">${escape(entryName(entry))}</span>`
        : escape(entryName(entry))
    }</h3>`,
    `<p class="entry-kind">${t(`Civilopedia.kind.${entry.kind}`, {
      defaultValue: escape(entry.kind),
    })}</p>`,
    lines === '' ? `<p>${t('Civilopedia.nothing-known')}</p>` : lines,
  ].join('');
};

/** The index: each section's entries, by name. */
export const indexHtml = ({ entries }: CivilopediaData): string =>
  // In the kinds' order (#1821): an entry of a kind nobody registered comes under its own heading, after them.
  [
    ...new Set([
      ...kindsInOrder(),
      ...Array.from(entries.values()).map(({ kind }) => kind),
    ]),
  ]
    .map((kind) => {
      const inSection = Array.from(entries.values())
        .filter((entry) => entry.kind === kind)
        .sort(inIndexOrder);

      return inSection.length === 0
        ? ''
        : `<section class="index-section"><h4>${t(
            `Civilopedia.section.${kind}`,
            { defaultValue: escape(kind) }
          )}</h4><ul>${inSection
            .map((entry) => `<li>${classLink(entry.key, entries)}</li>`)
            .join('')}</ul></section>`;
    })
    .join('');

// The one open, which the menu, the `?` key and a Can't build window's links reuse rather than piling up another.
let open: Civilopedia | null = null;

/**
 * Each yield an entry names, given its icon before it (#1936), as the city screen shows them: in its effects, and in
 *  its own text, where a plugin marks a yield it names as `<span class="civilopedia-yield" data-yield-icon="Faith">`.
 *  By the yield's group, so a plugin's yield has the icon it registers, or its initial where it registers none.
 */
export const drawYieldIcons = (root: HTMLElement): void =>
  root
    .querySelectorAll<HTMLElement>('[data-yield-icon]')
    // Only a yield the page knows as one a city has (`yieldKinds`), not a unit's Attack or a trade rate's share,
    //  which are yields to the engine too.
    .forEach(
      (named) =>
        yieldKinds.get(named.dataset.yieldIcon!) !== undefined &&
        named.prepend(yieldIcon(named.dataset.yieldIcon!))
    );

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

export class Civilopedia extends FilterableWindow {
  #data: CivilopediaData | null = null;
  // In a game, each entry says only what applies to the player now (#1310), unless they ask to see every case.
  #everyCase: boolean = false;
  #inForce: CivilopediaEffect[] | null = null;
  #transport: Transport;
  #entry: HTMLElement = s('<article class="entry"></article>');
  #pending: string | null = null;
  #history: string[] = [];
  #index: HTMLElement = s('<nav class="index"></nav>');

  // `key` opens the window at that entry, by its save key (`RailroadAdvance`).
  constructor(transport: Transport, key: string | null = null) {
    super(t('Civilopedia.title'), s(`<p>${t('Civilopedia.loading')}</p>`), {
      classes: 'civilopedia',
      groupSelector: '.index-section',
      rowSelector: '.index li',
    });

    open = this;
    this.#pending = key;
    this.#transport = transport;

    this.on('close', () => {
      if (open === this) {
        open = null;
      }
    });

    loadCivilopedia(transport).then(
      (data) => {
        this.#data = data;

        this.#index.innerHTML = indexHtml(data);

        super.update(
          s('<div class="civilopedia-panes"></div>', this.#index, this.#entry)
        );

        h(this.element(), {
          click: (event: Event) => {
            const link = (event.target as HTMLElement).closest?.(
              'a.civilopedia-link, button.back, button.every-case'
            ) as HTMLElement | null;

            if (!link) {
              return;
            }

            event.preventDefault();

            if (link.matches('button.back')) {
              this.back();

              return;
            }

            if (link.matches('button.every-case')) {
              this.#everyCase = !this.#everyCase;
              this.#render();

              return;
            }

            this.show(link.dataset.key!);
          },
        });

        if (this.#pending === null) {
          this.back();
        } else {
          this.show(this.#pending);
        }
      },
      () => super.update(s(`<p>${t('Civilopedia.failed')}</p>`))
    );
  }

  /**
   * The Civilopedia opened at the entry `name` names among `kinds` (`entryNamed`), as a city's improvement opens its own
   *  (#1232); `false`, with nothing opened, where there's none.
   */
  static openNamed(
    transport: Transport,
    name: string,
    kinds: CivilopediaKind[]
  ): Promise<Civilopedia | null> {
    return loadCivilopedia(transport).then((data) => {
      const entry = entryNamed(data, name, kinds);

      return entry === undefined
        ? null
        : Civilopedia.open(transport, entry.key);
    });
  }

  /** The open Civilopedia, at the entry with save key `key` when there is one, or a new one. */
  static open(transport: Transport, key: string | null = null): Civilopedia {
    if (open === null || !open.element().isConnected) {
      return new Civilopedia(transport, key);
    }

    if (key !== null) {
      open.show(key);
    }

    open.element().focus();

    return open;
  }

  /** Shows the entry with save key `key`, remembering the one shown before for Back. */
  show(key: string, remember: boolean = true): void {
    if (!this.#data) {
      // Still loading: shown once it has.
      this.#pending = key;

      return;
    }

    const entry = this.#data.entries.get(key);

    if (!entry) {
      return;
    }

    const current = this.#entry.dataset.key;

    if (remember && current && current !== key) {
      this.#history.push(current);
    }

    this.#entry.dataset.key = key;
    // Each entry starts at what applies to the player, whichever the last one showed.
    this.#everyCase = false;
    this.#inForce = null;
    this.#render();

    // On a narrow screen the entry takes the index's place; Back returns to it.
    this.element().classList.add('showing-entry');
    this.#entry.scrollTop = 0;

    // What applies to the player now (#1310), asked each time as their advances change: every case until it's answered,
    //  and when there's no one playing (the title screen, an observer) or no answer.
    this.#transport.request(new CivilopediaInForce(key)).then(
      (effects: CivilopediaEffect[] | null) => {
        if (this.#entry.dataset.key === key) {
          this.#inForce = effects;
          this.#render();
        }
      },
      () => {}
    );
  }

  // The entry shown, with what applies to the player now unless they asked for every case, and the button to switch
  //  when the two differ.
  #render(): void {
    const key = this.#entry.dataset.key,
      entry = key === undefined ? undefined : this.#data?.entries.get(key);

    if (!entry || !this.#data) {
      return;
    }

    const all = entry.effects ?? [],
      differs =
        this.#inForce != null &&
        JSON.stringify(this.#inForce) !== JSON.stringify(all),
      effects = differs && !this.#everyCase ? this.#inForce! : all;

    this.#entry.innerHTML = `<button class="btn-quiet back">${t(
      'Civilopedia.back'
    )}</button>${entryHtml({ ...entry, effects }, this.#data)}${
      differs
        ? `<button class="btn-quiet every-case">${t(
            this.#everyCase
              ? 'Civilopedia.what-applies'
              : 'Civilopedia.every-case'
          )}</button>`
        : ''
    }`;

    drawYieldIcons(this.#entry);
  }

  /** The entry shown before this one, or the index when there is none. */
  back(): void {
    const previous = this.#history.pop();

    if (previous) {
      this.show(previous, false);

      return;
    }

    delete this.#entry.dataset.key;
    this.#entry.innerHTML = `<p class="choose">${t('Civilopedia.choose')}</p>`;
    this.element().classList.remove('showing-entry');
  }

  // Which entry is shown, by save key, or `null` for the index alone.
  shown(): string | null {
    return this.#entry.dataset.key ?? null;
  }
}

export default Civilopedia;
