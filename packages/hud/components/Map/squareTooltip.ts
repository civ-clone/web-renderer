import { GlyphName, glyph } from '@civ-clone/ui-platform/lib/glyphs';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import {
  TooltipContent,
  TooltipText,
} from '@civ-clone/ui-component-tooltip/Tooltip';
import { City, Tile } from '@civ-clone/ui-protocol/types';
import { cityNameText } from '@civ-clone/ui-client/components/lib/city';
import tileSummary from '@civ-clone/ui-client/lib/tileTooltip';
import cityBannerTooltip, { plateBadgeRows } from './cityBannerTooltip';
import {
  SquareTooltipContext,
  SquareTooltipText,
  pluginSquareRows,
} from '@civ-clone/ui-client/lib/squareTooltipRows';
import { withText } from '@civ-clone/ui-city/components/lib/drawnLines';
import { s } from '@dom111/element';
import { yieldIcon } from '@civ-clone/ui-city/components/lib/cityYields';

// What a map square is, as the Civilopedia and the square itself would tell you (#748): its terrain and special
//  resource, what it yields now, what it does for a unit there, what's been built on it, and the city on it or working
//  it. All of it is what the client already holds or the engine sends with the terrain (#274). Not its units: the map
//  draws the one on top, and a rival's stack says no more than that. Nor which rival city works it, which the map doesn't
//  show either: only your own.

// A yield's icon with its name for a screen reader, as the unit card's figures have (#743), then its amount: read as
//  "Food: 2".
const iconed = (icon: Element, name: string, value: string): HTMLElement => {
  const element = s(
    '<span class="yield-amount"><span class="visually-hidden"></span></span>'
  );

  element.firstElementChild!.textContent = plainText('SquareTooltip.named', {
    name,
  });
  element.prepend(icon);
  element.append(value);

  return element;
};

// A unit's figure on the square, then its glyph, as `2 »`: the row's label names it, so the glyph is decorative.
const stat = (value: string, name: GlyphName): TooltipText => {
  const element = s('<span class="yield-amount"></span>');

  element.append(value, s(glyph(name)));

  return element;
};

// What a plugin's row says, as the tooltip shows it: its words, after their picture.
const said = (text: SquareTooltipText): TooltipText =>
  typeof text === 'string' || text instanceof Node
    ? text
    : withText(
        s('<span class="yield-amount"></span>'),
        text.text,
        text.picture
      );

export const squareTooltip = (
  tile: Tile,
  playerId: string | null,
  // What a game's plugins can ask about the square (#1992).
  context?: SquareTooltipContext,
  // Whether it says what city is on it: not under that city's own tooltip (`cityTileTooltip`), which doesn't say whose it
  //  is, as it's yours, but for someone watching several civilizations.
  withCity = true
): TooltipContent => {
  const {
      city,
      defenceBonus,
      features,
      improvements,
      movementCost,
      rival,
      terrain,
      workedBy,
      yields,
    } = tileSummary(tile, playerId),
    rows: TooltipContent['rows'] = [
      [
        plainText('SquareTooltip.yields'),
        yields.length
          ? s(
              '<span class="tooltip-amounts"></span>',
              ...yields.flatMap(({ _, value }, index) => [
                // Between them, for a screen reader: "Food: 2, Trade: 1".
                ...(index > 0
                  ? [s('<span class="visually-hidden">, </span>')]
                  : []),
                iconed(
                  yieldIcon(_),
                  plainText(`${_}.name`, { defaultValue: _, ns: 'yield' }),
                  plainText('SquareTooltip.value', { value })
                ),
              ])
            )
          : '–',
      ],
    ];

  if (defenceBonus !== null) {
    rows.push([
      plainText('SquareTooltip.defence'),
      stat(
        plainText('SquareTooltip.defence-bonus', {
          bonus: defenceBonus,
        }),
        'stat-defence'
      ),
    ]);
  }

  if (movementCost !== null) {
    rows.push([
      plainText('SquareTooltip.movement-cost'),
      stat(
        plainText('SquareTooltip.value', { value: movementCost }),
        'stat-moves'
      ),
    ]);
  }

  if (improvements.length) {
    rows.push([
      plainText('SquareTooltip.improvements'),
      plainText('SquareTooltip.list', {
        items: improvements.map((name) =>
          plainText(`Improvement.${name}.name`, {
            defaultValue: name,
            ns: 'world',
          })
        ),
      }),
    ]);
  }

  if (city) {
    if (withCity) {
      rows.push([plainText('SquareTooltip.city'), cityNameText(city)]);
    }

    // A rival's city says whose it is, which the map otherwise shows only in the colour around it (#2004).
    if (rival) {
      rows.push([
        plainText('SquareTooltip.owner'),
        plainText('Generic.civilization-name.plural', {
          civilization: city.player.civilization._,
          // Named by its class where it has no plural of its own, as everywhere else that names one.
          player: city.player,
          ns: 'default',
        }),
      ]);
    }

    if (withCity) {
      rows.push(...plateBadgeRows(city));
    }
  } else if (workedBy) {
    rows.push([plainText('SquareTooltip.worked-by'), cityNameText(workedBy)]);
  }

  // A game's plugins' rows, such as who holds the square (#1992).
  rows.push(
    ...pluginSquareRows(tile, playerId, context).map(
      ([label, value]): TooltipContent['rows'][number] => [
        said(label),
        said(value),
      ]
    )
  );

  return {
    title: plainText('SquareTooltip.list', {
      items: [
        plainText(`${terrain}.name`, {
          defaultValue: terrain,
          ns: 'world',
        }),
        ...features.map((name) =>
          plainText(`Feature.${name}.name`, { defaultValue: name, ns: 'world' })
        ),
      ],
    }),
    rows,
  };
};

/** A city seen in full, as your own are, as its banner's tooltip has it, and under it the tile it's on. */
export const cityTileTooltip = (
  city: City,
  tile: Tile,
  playerId: string | null,
  context?: SquareTooltipContext
): TooltipContent => {
  const { title, rows } = squareTooltip(tile, playerId, context, false);

  return { ...cityBannerTooltip(city), under: { title, rows } };
};

export default squareTooltip;
