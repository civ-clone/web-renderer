// The High Council (#2122), as the page words it and acts on it: what each adviser's advice says, and what its button
//  does. The advice is the worker's (`worker-client/lib/council.ts`), and no rule is worked out here.

import { City, Player } from '@civ-clone/ui-protocol/types';
import { activatePlayerAction } from '@civ-clone/ui-client/lib/builtInActions';
import { advanceName } from '@civ-clone/ui-client/lib/advances';
import {
  civilizationPlural,
  unitTypeName,
} from '@civ-clone/ui-client/lib/names';
import { cityNameText } from '@civ-clone/ui-client/components/lib/city';
import { CouncilAdvice } from '@civ-clone/ui-protocol/council';
import {
  civilopedia,
  openIntelligenceReport,
  openTradeReport,
} from '@civ-clone/ui-client/lib/reports';
import GameMap from '@civ-clone/ui-client/lib/GameMap';
import { getLabelForBuildableEntity } from '@civ-clone/ui-client/components/lib/cityBuild';
import { parseBooleanParam } from '@civ-clone/ui-client/lib/parseBooleanParam';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import Transport from '@civ-clone/ui-client/Transport';

/** Whether the page's address asks for the council (`?council=1`), which isn't offered yet. */
export const councilAsked = (
  search: string = globalThis.location?.search ?? ''
): boolean =>
  parseBooleanParam(new URLSearchParams(search).get('council'), false);

export type CouncilContext = {
  player: Player;
  portal: GameMap;
  transport: Transport;
};

/** What an adviser says, why, and the button that goes to where it's done: all text, not HTML. */
export type CouncilWords = {
  advice: string;
  why: string;
  act: { label: string; does: () => void } | null;
};

const itemName = (item: string): string =>
    getLabelForBuildableEntity({ _: item } as Parameters<
      typeof getLabelForBuildableEntity
    >[0]),
  governmentName = (government: string): string =>
    plainText(`${government}.name`, {
      defaultValue: government,
      ns: 'government',
    });

// What an advance leads to can be a government as well as something to build.
const giftName = (gift: string): string => {
  const name = itemName(gift);

  return name === gift ? governmentName(gift) : name;
};

const quiet = ({ adviser }: CouncilAdvice): CouncilWords => ({
  advice: plainText(`Council.${adviser}.quiet`),
  why: '',
  act: null,
});

const readAbout = (
  name: string,
  text: string,
  kind: 'advance' | 'government',
  transport: Transport
): CouncilWords['act'] => ({
  label: plainText('Council.act.read', { name: text }),
  does: () => void civilopedia.openNamed(transport, name, [kind]),
});

/** `advice`, for `player`. Advice about a city that's no longer theirs, lost since it was asked for, is none. */
export const councilWords = (
  advice: CouncilAdvice,
  { player, portal, transport }: CouncilContext
): CouncilWords => {
  // One of the actions the engine offers the player now, done as its own button does it.
  const offered = (name: string, label: string): CouncilWords['act'] => {
    const action = player.actions.find(({ _ }) => _ === name);

    return action === undefined
      ? null
      : {
          label: plainText(label),
          does: () => {
            activatePlayerAction(action, { player, portal, transport });
          },
        };
  };

  const say = (
    options: { [name: string]: unknown },
    act: CouncilWords['act'],
    context?: string
  ): CouncilWords => ({
    advice: plainText(`Council.${advice.adviser}.${advice.say}.advice`, {
      ...options,
      context,
    }),
    why: plainText(`Council.${advice.adviser}.${advice.say}.why`, {
      ...options,
      context,
    }),
    act,
  });

  const inCity = (
    id: string,
    words: (city: string) => { [name: string]: unknown },
    context?: string
  ): CouncilWords => {
    const city = player.cities.find((city: City) => city.id === id);

    if (city === undefined) {
      return quiet(advice);
    }

    const name = cityNameText(city);

    return say(
      { city: name, ...words(name) },
      {
        label: plainText('Council.act.city', { city: name }),
        does: () => void portal.openCity(city),
      },
      context
    );
  };

  switch (advice.say) {
    case 'threatened':
      return inCity(advice.city, () => ({
        unit: unitTypeName(advice.unit),
        civilization: civilizationPlural(advice.civilization),
        count: advice.attackers,
        defenders: advice.defenders,
        wanted: advice.wanted,
      }));

    case 'undefended':
      return inCity(advice.city, () => ({}));

    case 'disorder':
      return inCity(advice.city, () => ({ count: advice.cities }));

    case 'unrest':
      return inCity(advice.city, () => ({}));

    case 'hungry':
      return inCity(advice.city, () => ({ short: advice.short }));

    case 'government': {
      const government = governmentName(advice.government);

      return say(
        { government },
        offered('Revolution', 'Council.act.revolution') ??
          readAbout(advice.government, government, 'government', transport)
      );
    }

    case 'bankrupt':
      return say(
        { gold: advice.gold, loss: advice.loss, count: advice.turns },
        offered('AdjustTradeRates', 'Council.act.rates') ?? {
          label: plainText('GameMenu.trade-report'),
          does: () => void openTradeReport(player, portal, transport),
        }
      );

    case 'buy':
      return inCity(
        advice.city,
        () => ({
          item: itemName(advice.item),
          cost: advice.cost,
          gold: advice.gold,
          count: advice.turns ?? 0,
        }),
        advice.turns === null ? 'never' : undefined
      );

    case 'choose':
    case 'next': {
      const advance = advanceName(advice.advance);

      return say(
        { advance, gives: advice.gives.map(giftName) },
        (advice.say === 'choose'
          ? offered('ChooseResearch', 'Council.act.research')
          : null) ?? readAbout(advice.advance, advance, 'advance', transport),
        advice.gives.length > 0 ? 'gives' : undefined
      );
    }

    case 'war':
    case 'treaty':
      return say(
        { civilization: civilizationPlural(advice.civilization) },
        {
          label: plainText('GameMenu.intelligence-report'),
          does: () =>
            void openIntelligenceReport(transport, advice.civilization, player),
        }
      );

    case 'quiet':
      return quiet(advice);
  }
};

export default councilWords;
