// The game setup's Map view: Options' Map (2D or 3D), asked where the game's set up too, under both interfaces.

import { MAP_CHOICES, MAP_OPTION } from '@civ-clone/ui-client/lib/map3dOptions';
import { hasWebGL2, map3dSettled } from '@civ-clone/ui-client/lib/map3dChoice';
import { option, select } from './setupControls';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import { optionValue } from '@civ-clone/ui-client/lib/gameOptions';
import { t } from 'i18next';

/**
 * The Map view's select, kept as it's chosen, or nothing where this browser can't draw the 3D map and it isn't chosen.
 *  Once this page has drawn a map, the other takes a new page (`map3dHere`), which would lose the setup: it's shown
 *  but can't be changed here, only in Options.
 */
export const mapViewSelect = ({
  webgl2 = hasWebGL2,
  settled = map3dSettled,
}: {
  webgl2?: () => boolean;
  settled?: () => boolean;
} = {}): HTMLSelectElement | null => {
  const current = optionValue('map');

  if (current === '2d' && !webgl2()) {
    return null;
  }

  const element = select(
    'mapView',
    MAP_CHOICES.map((choice) =>
      option(choice, t(`GameOptions.map-choice.${choice}`), {
        selected: choice === current,
      })
    )
  );

  element.disabled = settled();
  element.addEventListener('change', () =>
    options.set(MAP_OPTION, element.value)
  );

  return element;
};

export default mapViewSelect;
