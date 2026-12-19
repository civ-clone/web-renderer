import { yieldRowNames } from '@civ-clone/ui-assets/lib/yieldKinds';
import { City as CityData, PlainObject } from '@civ-clone/ui-protocol/types';
import { t } from 'i18next';
import { splitYield, yieldGroup } from '@civ-clone/ui-client/lib/yieldMap';
import { addsGold } from '@civ-clone/ui-client/lib/empireTotals';
import isAnarchy from '@civ-clone/ui-client/lib/government';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { s } from '@dom111/element';
import { yieldIcon } from './cityYields';

// The city's yields as bars (#746), which both city screens draw.

// The yield rows the city screen draws, one a group. This is the screen's layout, not a rule: the groups themselves come
//  from the engine's class ancestry.
// The yields with a row of their own, in order: the built-in ones and a game's plugins' (#1820).
const yieldRows = (): string[] => yieldRowNames();

// The groups drawn elsewhere on the screen: the rows above, and the citizens, which show Happiness and Unhappiness.
const drawnYieldGroups = (): string[] => [
  ...yieldRows(),
  'Happiness',
  'Unhappiness',
];

const yieldName = (group: string): string =>
  t(`${group}.name`, {
    defaultValue: group,
    ns: 'yield',
  });

// A tick every one of a yield, as Civ1 draws an icon each, while they stay apart: every 5 or 10 for a large city.
const yieldTick = (scale: number): number =>
  scale <= 30 ? 1 : scale <= 150 ? 5 : 10;

/**
 * One yield as a row (#719): its icon, a bar of what the city makes, and the figures. The bar's first part is what the
 *  city uses of it (the food eaten, the shields supporting units, the trade lost to corruption, the gold for upkeep),
 *  then what's left over, or, past the end of what it makes, a red part for what it's short. Every row is drawn to
 *  `scale`, so the bars compare. `labelled` shows the yield's name after its icon, as the new layout does (#746).
 */
const renderYieldRow = (
  group: string,
  { used, deficit, free }: { used: number; deficit: number; free: number },
  scale: number,
  summary: string,
  labelled: boolean,
  link: YieldLink | null
): HTMLElement => {
  const row = s(
      `<div class="yield-row" data-yield="${group}"><span class="visually-hidden"></span></div>`
    ),
    percent = (value: number) => `${(value / scale) * 100}%`,
    bar = s(
      `<span class="bar" aria-hidden="true"><span class="used"></span><span class="free"></span><span class="deficit"></span></span>`
    ),
    [usedPart, freePart, deficitPart] = Array.from(bar.children) as [
      HTMLElement,
      HTMLElement,
      HTMLElement
    ];

  usedPart.style.width = percent(used);
  freePart.style.width = percent(free);
  deficitPart.style.width = percent(deficit);
  bar.style.setProperty('--tick', percent(Math.min(yieldTick(scale), scale)));

  // Set as text, not markup: a yield's name can be whatever the engine calls it.
  row.setAttribute('title', summary);
  row.firstElementChild!.textContent = summary;

  const icon = yieldIcon(group);

  icon.setAttribute('aria-hidden', 'true');

  const label: HTMLElement[] = [icon];

  if (labelled) {
    const name = s('<span class="name" aria-hidden="true"></span>');

    name.textContent = yieldName(group);

    label.push(name);
  }

  // Its icon and name are a link to its Civilopedia entry where the layout gives one (#2003): named for a screen reader,
  //  as what it holds is hidden from one.
  if (link !== null) {
    row.append(link(group, label, yieldName(group)));
  } else {
    row.append(...label);
  }

  row.append(
    bar,
    s(
      `<span class="figures" aria-hidden="true">${
        used + deficit > 0
          ? `<span class="total">${localeProvider.number(used + free)}</span>`
          : ''
      }<span class="net${
        deficit > 0 ? ' negative' : ''
      }">${localeProvider.number(
        // Signed beside a total, nothing left too (#1223): "4 +0", not "4 0", which reads as forty. A zero is always
        //  formatted as 0, so never -0 (#816).
        deficit > 0 ? -deficit : free,
        used + deficit > 0 ? { signDisplay: 'always' } : {}
      )}</span></span>`
    )
  );

  return row;
};

/**
 * What makes a yield's icon and name a link to its Civilopedia entry (#2003), from a layout, which can reach the
 *  Civilopedia: `group` is the yield's group, as `yieldRowNames` names it, and `content` the icon and name to link.
 */
export type YieldLink = (
  group: string,
  content: HTMLElement[],
  // The yield's name, for a screen reader, as `content` is hidden from one.
  label: string
) => HTMLElement;

/**
 * The city's yields as bars, one row a yield, then its pollution, and any yields the screen has no row for. With
 *  `link`, each row's yield links to its Civilopedia entry (#2003).
 */
export const renderYields = (
  city: CityData,
  {
    labelled = false,
    link = null,
  }: { labelled?: boolean; link?: YieldLink | null } = {}
): Node => {
  const drawn = drawnYieldGroups(),
    rows = yieldRows().map(
      (group) => [group, splitYield(group, city.yields)] as const
    ),
    pollution = Number.isFinite(city.pollution)
      ? Math.max(0, city.pollution!)
      : 0,
    // Wide enough for the most any row makes or uses, so the bars compare, and never nothing.
    scale = Math.max(
      1,
      pollution,
      ...rows.map(([, { used, deficit, free }]) => used + deficit + free)
    );

  return s(
    '<div class="yields-detail"></div>',
    ...rows.map(([group, split]) =>
      renderYieldRow(
        group,
        split,
        scale,
        t('City.Yield.summary', {
          context:
            split.deficit > 0 ? 'short' : split.used > 0 ? undefined : 'made',
          yield: yieldName(group),
          made: split.used + split.free,
          used: split.used + split.deficit,
          spare: split.free,
          short: split.deficit,
        }),
        labelled,
        link
      )
    ),
    // How much the city pollutes, from the engine's `pollution` data (#402), below the yields as one more row. Civ1
    //  draws it as smokestacks at the bottom of its info panel.
    ...(pollution > 0
      ? [
          renderYieldRow(
            'Pollution',
            { used: 0, deficit: 0, free: pollution },
            scale,
            t('City.pollution', { count: pollution }),
            labelled,
            link
          ),
        ]
      : []),
    ...(isAnarchy(city.player)
      ? [
          s(
            `<p class="anarchy">${t('City.anarchy', {
              context: addsGold(city) ? 'taxed' : undefined,
            })}</p>`
          ),
        ]
      : []),
    // Other, unknown yields
    ...Object.entries(
      city.yields
        .filter((cityYield) => !drawn.includes(yieldGroup(cityYield)))
        .reduce((yieldObject, cityYield) => {
          if (!(cityYield._ in yieldObject)) {
            yieldObject[cityYield._] = 0;
          }

          yieldObject[cityYield._] += cityYield.value;

          return yieldObject;
        }, {} as PlainObject)
    ).map(([key, value]) => {
      const other = s(
        '<div class="other-yield"><span></span><span></span></div>'
      );

      other.firstElementChild!.textContent = yieldName(key);
      other.lastElementChild!.textContent = localeProvider.number(
        Number(value)
      );

      return other;
    })
  );
};
