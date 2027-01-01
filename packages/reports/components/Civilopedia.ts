import {
  CivilopediaEntry,
  yieldClassOf,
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
import CivilopediaModel, {
  CivilopediaChange,
} from '@civ-clone/ui-client/game/CivilopediaModel';
import { CivilopediaData } from '@civ-clone/ui-client/lib/civilopedia';
import { effectLines } from './lib/effects';
import { yieldIcon } from '@civ-clone/ui-city/components/lib/cityYields';
import yieldKinds from '@civ-clone/ui-assets/lib/yieldKinds';
import { RequirementData } from '@civ-clone/ui-protocol/requirements';
import FilterableWindow from '@civ-clone/ui-component-window/FilterableWindow';
import { civilizationPlural } from '@civ-clone/ui-client/lib/names';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';
import i18next, { t } from 'i18next';
import { kindsInOrder } from '@civ-clone/ui-client/lib/civilopediaKinds';

// The Civilopedia (#183): an entry for everything the game knows, each saying what it needs, what it leads to, what
//  makes it obsolete, what replaces it and what makes it work better, linked to one another. Civ1 grouped its entries
//  the same way, but every line here comes from the engine's data (#37), so a plugin's units and advances have entries
//  with no change here, and there is no descriptive text. Icons wait for #64.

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

// Where a leader stands on a scale (#2361), from -1 to 1, in the words of the scale's ends: at an end, part of the way
//  to one, or at neither. Plain words, escaped where they're put on the page.
const standsAt = (scale: string, place: number): string => {
  const end = (which: 'low' | 'high'): string =>
      plainText(`Personality.${scale}-${which}`, {
        defaultValue: plainText(
          `Personality.${which === 'low' ? 'less' : 'more'}`
        ),
      }),
    towards = end(place < 0 ? 'low' : 'high'),
    far = Math.abs(place);

  return far >= 0.75
    ? towards
    : far >= 0.25
    ? plainText('Civilopedia.leader.leaning', { end: towards })
    : plainText('Civilopedia.leader.middle', {
        low: end('low'),
        high: end('high'),
      });
};

// What an entry points to (`links`), as a link to its entry, or in its class's own words where it has none here: `null`
//  for what the page can neither list nor name, as a yield within another with no words of its own (#2009). A yield's
//  key is its entry's, so its class is named by what's in it, and never links to another kind's entry of that name
//  (#2344).
const linked = (key: string, entries: EntriesByKey): string | null => {
  if (entries.has(key)) {
    return classLink(key, entries);
  }

  const words = `Civilopedia.class.${yieldClassOf(key) ?? key}`;

  return i18next.exists(words) ? escape(t(words)) : null;
};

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
            // What a transport carries, and the rest only under rules that have them (Civ2).
            ...(
              ['capacity', 'hitPoints', 'firepower', 'fuel'] as const
            ).flatMap((stat) => {
              const value = entry.stats![stat];

              return value === undefined
                ? []
                : [t(`Civilopedia.stat.${stat}`, { count: value })];
            }),
          ]),
      ...(entry.cost === null
        ? []
        : [t('Civilopedia.cost', { cost: entry.cost })]),
    ];

  // What a concept, or any entry, says of itself (#1821), from the translations: `Civilopedia.text.<key>`, with the
  //  values a plugin gives its own entries to say (their numbers, from its rules), as `replace`, so none can be taken
  //  for one of i18next's own options (`ns`, `context`, `count`…).
  const textKey = `Civilopedia.text.${entry.text ?? entry.key}`,
    text = i18next.exists(textKey)
      ? `<p class="entry-text">${t(textKey, {
          replace: entry.values ?? {},
        })}</p>`
      : '';

  const lines = [
    text,
    // A leader's (#2361): who they lead.
    entry.leader?.civilization
      ? `<p class="entry-text">${escape(
          plainText('Civilopedia.leader.leads', {
            civilization: civilizationPlural(entry.leader.civilization),
          })
        )}</p>`
      : '',
    facts.length === 0 ? '' : `<p class="entry-facts">${facts.join(' · ')}</p>`,
    // And where they stand on each scale their traits have a place on, in the words of the scale's ends.
    section(
      t('Civilopedia.heading.personality'),
      Object.entries(entry.leader?.places ?? {}).map(([scale, place]) =>
        escape(
          plainText('Civilopedia.leader.place', {
            scale: plainText(`Personality.${scale}`, {
              defaultValue: scale.replace(/Scale$/, ''),
            }),
            stands: standsAt(scale, place),
          })
        )
      )
    ),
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
      unique(
        (entry.links ?? [])
          .map((key) => linked(key, entries))
          .filter((html): html is string => html !== null)
      )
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
 * The Civilopedia as a window: an index beside the entry being read, as the model has it (`CivilopediaModel`). Both
 *  interfaces' `reports` slot opens it.
 */
export class Civilopedia extends FilterableWindow {
  #model: CivilopediaModel;
  #entry: HTMLElement = s('<article class="entry"></article>');
  #index: HTMLElement = s('<nav class="index"></nav>');

  constructor(model: CivilopediaModel) {
    super(t('Civilopedia.title'), s(`<p>${t('Civilopedia.loading')}</p>`), {
      classes: 'civilopedia',
      groupSelector: '.index-section',
      rowSelector: '.index li',
    });

    this.#model = model;

    model.onChange((what) => this.#changed(what));

    if (model.status() !== 'loading') {
      this.#changed('loaded');
    }
  }

  #changed(what: CivilopediaChange): void {
    if (what !== 'loaded') {
      this.#render(what === 'entry');

      return;
    }

    const data = this.#model.data();

    if (data === null) {
      super.update(s(`<p>${t('Civilopedia.failed')}</p>`));

      return;
    }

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
          this.#model.back();

          return;
        }

        if (link.matches('button.every-case')) {
          this.#model.toggleEveryCase();

          return;
        }

        this.#model.show(link.dataset.key!);
      },
    });

    this.#render(true);
  }

  // `fresh`: another entry, or the same one asked for again, read from its top.
  #render(fresh: boolean): void {
    const page = this.#model.page(),
      data = this.#model.data();

    if (page === null || data === null) {
      delete this.#entry.dataset.key;
      this.#entry.innerHTML = `<p class="choose">${t(
        'Civilopedia.choose'
      )}</p>`;
      this.element().classList.remove('showing-entry');

      return;
    }

    this.#entry.dataset.key = page.entry.key;
    this.#entry.innerHTML = `<button class="btn-quiet back">${t(
      'Civilopedia.back'
    )}</button>${entryHtml(page.entry, data)}${
      page.everyCase === null
        ? ''
        : `<button class="btn-quiet every-case">${t(
            page.everyCase
              ? 'Civilopedia.what-applies'
              : 'Civilopedia.every-case'
          )}</button>`
    }`;

    drawYieldIcons(this.#entry);

    if (fresh) {
      // On a narrow screen the entry takes the index's place; Back returns to it.
      this.element().classList.add('showing-entry');
      this.#entry.scrollTop = 0;
    }
  }

  focus(): void {
    this.element().focus();
  }
}

export default Civilopedia;
