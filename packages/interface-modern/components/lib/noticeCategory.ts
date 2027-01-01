// What a notice is about, for its tint on the notification rows and the Next Turn button (#416): military, science,
//  gold, Wonders and civics, or diplomacy. By the notice's key, as its text is: a key, or the keys under it, in the
//  first group that names it. Anything else is a plain notice, in the notice tint.

import { Notice } from '@civ-clone/ui-client/game/Notices';
import { PlayerAction } from '@civ-clone/ui-protocol/types';

export type NoticeCategory =
  | 'civics'
  | 'diplomacy'
  | 'gold'
  | 'military'
  | 'science';

const categories: [NoticeCategory, string[]][] = [
  [
    'gold',
    [
      'Barbarians.ransom',
      'City.plundered',
      'City.plundered-by-us',
      'City.plundered-by-us-in-revolt',
      'City.plundered-in-revolt',
      'City.improvement-unsupported',
      // Civilization III's treasury keeps its units (#2548).
      'Civ3.unpaid',
      'GoodyHut.action-performed.Gold',
      'Unit.trade-route-delivered',
      'Unit.trade-route-established',
      'Unit.trade-route-received',
    ],
  ],
  [
    'science',
    [
      'Diplomat.advance-stolen',
      'Diplomat.no-technology-found',
      'GoodyHut.action-performed.Advance',
      'Player.age-reached',
      'Player.research-complete',
      'Player.spaceship-landed',
      'Spaceship',
    ],
  ],
  [
    'military',
    [
      'Barbarians',
      'City.abandoned',
      'City.captured-by-us',
      'City.captured-from-us',
      'City.destroyed',
      'City.destroyed-by',
      'City.nuclear-meltdown',
      'City.partisans',
      'City.partisans-against-us',
      'City.sdi-protected',
      'City.shrink-defender-lost',
      // Civilization III's raids and risings (#2548).
      'Civ3.camp-scattered',
      'Civ3.ransacked',
      'Civ3.uprising',
      'Diplomat',
      // Civ2's Diplomats and Spies (M2d part 2).
      'Espionage',
      'GoodyHut.action-performed.Barbarians',
      // Civ2's civil war (M2e).
      'Player.civil-war',
      'Player.civil-war-ours',
      'Player.defeated',
      // A sneak attack, and a unit lost defending (#2283).
      'Player.sneak-attacked',
      'Unit.airlift-shot-down',
      'Unit.defeated',
      'Unit.lost-at-sea',
      'Unit.nuclear-attack',
      'Unit.nuclear-stopped',
      'Unit.out-of-fuel',
      'Unit.promoted',
      'Unit.upgraded',
    ],
  ],
  [
    'civics',
    [
      'City.building-complete.wonder',
      'City.celebration-growth',
      'City.civil-disorder',
      'City.leader-celebration',
      'City.leader-celebration-ended',
      'City.order-restored',
      // Civilization III's Golden Ages, captured citizens and weariness of war (#2548).
      'Civ3.demobilised',
      'Civ3.golden-age',
      'Civ3.resistance',
      'Civ3.resistance-ended',
      'Civ3.war-weary',
      'CityImprovement.obsolete',
      'Player.government-collapsed',
      'Wonder',
      // Civ2's global warming (M2e).
      'World',
    ],
  ],
  [
    'diplomacy',
    [
      // A city given on a deal (#2133).
      'City.given-by-us',
      'City.given-to-us',
      // Civilization III's pacts, alliances and embargoes (#2548).
      'Civ3.agent',
      'Civ3.aid',
      'Civ3.alliance',
      'Civ3.embargo',
      'Civ3.vote',
      'Civ3.peace-ended',
      // An agreement with another player that's over (#2133).
      'Deals',
      // Civ2's treaties, wars and Senate (M2d).
      'Diplomacy',
      // What became of an offer to another person (#1835).
      'Offers',
      'Player.declaration-broken',
      'Player.declaration-expired',
      // Another civilization's government, told through an embassy (#1840).
      'Player.government-changed',
      'Player.government-overthrown',
    ],
  ],
];

export const noticeCategory = (key: string): NoticeCategory | null =>
  categories.find(([, keys]) =>
    keys.some((name) => key === name || key.startsWith(`${name}.`))
  )?.[0] ?? null;

/** Marks `element` with its notice's category, for its tint: `data-category`, or none for any other action. */
export const setNoticeCategory = (
  element: HTMLElement,
  action: PlayerAction
): void => {
  const category =
    action._ === 'Notice'
      ? noticeCategory((action.value as unknown as Notice).notification.key)
      : null;

  if (category === null) {
    delete element.dataset.category;
  } else {
    element.dataset.category = category;
  }
};

export default noticeCategory;
