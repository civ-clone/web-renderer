// What a click on a square of the map does, and the window that asks for a square, on either map (docs/3d-renderer.md
//  §9.2): the 2D map's portal (`GamePortal`) and the 3D map, through `MapView3DDeps['squares']`, so a click opens the
//  same city, the same units and the same windows on both.

import { City, Tile, Unit } from '@civ-clone/ui-protocol/types';
import { MapPortal } from '@civ-clone/ui-map/MapPortal';
import { MapSquares } from '@civ-clone/ui-map/MapView3DFactory';
import { openUnitSelection } from '@civ-clone/ui-client/lib/choices';
import { tell } from '@civ-clone/ui-client/lib/messages';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import mapMenus from '@civ-clone/ui-client/lib/mapMenus';
import {
  TooltipContent,
  hideTooltip,
  showTooltipOver,
  tooltipOpenOver,
} from '@civ-clone/ui-component-tooltip/Tooltip';
import cityBannerTooltip from '@civ-clone/ui-hud/components/Map/cityBannerTooltip';
import { squareHolder } from '@civ-clone/ui-map/lib/territory';
import squareTooltip, {
  cityTileTooltip,
} from '@civ-clone/ui-hud/components/Map/squareTooltip';
import { hasFeature } from '@civ-clone/ui-platform/lib/interfaceMode';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import World from '@civ-clone/ui-client/lib/World';
import clickAnswers from '@civ-clone/ui-client/lib/tileClick';
import {
  TooltipSubject,
  tooltipSubject,
} from '@civ-clone/ui-client/lib/tileTooltip';

/** Carries out what a click on `tile`, or on `bannerCity`'s banner, does (`clickAnswers`): the first that can be done. */
export const clickSquare = (
  portal: MapPortal,
  tile: Tile | null,
  bannerCity: City | null = null
): void => {
  clickAnswers(tile, bannerCity, portal.playerId()).some((answer) => {
    switch (answer.kind) {
      case 'open-city':
        if (!portal.openCity(answer.city)) {
          return false;
        }

        if (answer.centre) {
          portal.setCenter(answer.city.tile.x, answer.city.tile.y);
        }

        return true;

      case 'choose-unit':
        openUnitSelection(answer.units, portal.transport(), (unit: Unit) =>
          portal.emit('activate-unit', unit)
        );

        return true;

      case 'centre':
        portal.setCenter(answer.x, answer.y);

        return true;
    }
  });
};

/** What the tooltip over `tile`, or `city`'s banner, is about, where the interface has them and the player wants them. */
export const tooltipAbout = (
  tile: Tile | null,
  city: City | null
): TooltipSubject | null =>
  tooltipSubject(
    tile,
    city,
    hasFeature('squareTooltips') && options.get('squareTooltips', true)
  );

/** What a tooltip about `subject` says. `world` is the map's, for what a plugin asks of the tile (#1992). */
export const tooltipContent = (
  subject: TooltipSubject,
  playerId: string | null,
  world: World
): TooltipContent => {
  const { tile } = subject,
    context = {
      holder: () =>
        tile === null ? null : squareHolder(world, tile.x, tile.y),
    };

  if (subject.about === 'tile') {
    return squareTooltip(subject.tile, playerId, context);
  }

  return tile === null
    ? cityBannerTooltip(subject.city)
    : cityTileTooltip(subject.city, tile, playerId, context);
};

/**
 * The window that says what a square is being chosen for (a long-range order's target, M2b), whose Cancel, or Escape,
 *  gives up: `closed` is told when it closes, however it does.
 */
export const pickPrompt = (
  prompt: string,
  closed: () => void
): { close(): void } => {
  const asked = tell({
    title: plainText('DistantOrder.square.title'),
    text: prompt,
    answers: [{ label: plainText('Generic.cancel'), cancel: true }],
    name: 'pick-tile',
  });

  asked.on('close', closed);

  return asked;
};

/** What a square does on the 3D map, as on the 2D map: the page's, handed to the 3D map's script. */
export const mapSquares: MapSquares = {
  click: (portal, tile, bannerCity) => clickSquare(portal, tile, bannerCity),
  prompt: pickPrompt,
  // The interface's menu for the active unit over a press held, or a right-click where the interface opens it (#808).
  menu: (launcher, x, y, unit, tile, transport, pressed) =>
    mapMenus.current().unitMenu(launcher, x, y, unit, tile, transport, pressed),
  menuOnRightClick: () => mapMenus.current().unitMenuOnRightClick,
  menuOpen: () => mapMenus.current().isOpen(),
  // As the 2D map's (`GamePortal`): your city's tooltip (#747), with its square's where the interface has them and the
  //  player hasn't turned them off (#748), or the square's alone.
  tooltip: (over, tile, playerId, box, world) => {
    const subject = tooltipAbout(tile, tile.city ?? null);

    if (subject === null) {
      return false;
    }

    showTooltipOver(
      over,
      () => box,
      () => tooltipContent(subject, playerId, world)
    );

    return true;
  },
  endTooltip: (over) => {
    if (tooltipOpenOver(over)) {
      hideTooltip();
    }
  },
};

export default mapSquares;
