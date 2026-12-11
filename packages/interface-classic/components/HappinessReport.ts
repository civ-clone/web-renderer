import {
  City as CityData,
  CityImprovementContent,
  MartialLaw,
  MilitaryUnhappiness,
  Player,
} from '@civ-clone/ui-protocol/types';
import { groupIcons } from '@civ-clone/ui-assets/lib/groupIcons';
import { reduceKnownYield } from '@civ-clone/ui-client/lib/yieldMap';
import Element from '@dom111/element';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import SupportedUnit from '@civ-clone/ui-hud/components/SupportedUnit';
import Transport from '@civ-clone/ui-client/Transport';
import Unit from '@civ-clone/ui-hud/components/Unit';
import FilterableWindow from '@civ-clone/ui-component-window/FilterableWindow';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import interfaceArt, {
  interfaceSpriteKey,
} from '@civ-clone/ui-assets/lib/interfaceArt';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import { getLabelForBuildableEntity } from '@civ-clone/ui-client/components/lib/cityBuild';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import {
  happinessReasonLabel,
  renderHappinessStages,
  renderPopulation,
} from '@civ-clone/ui-city/components/lib/cityYields';
import { s } from '@dom111/element';
import { t } from 'i18next';
import watchPlayer, {
  cityIds,
} from '@civ-clone/ui-reports/components/lib/watchPlayer';

/** A city's row, which opens on a click to why its citizens are as they are: its stages, or its causes. */
export const buildCityRow = async (
  city: CityData,
  portal: MapPortal,
  transport: Transport
) => {
  const happinessReasons: {
    [key: string]: (cityYield: any) => string | HTMLElement | Element;
  } = {
    CityImprovementContent: (cityYield: CityImprovementContent) =>
      getLabelForBuildableEntity(cityYield.cityImprovement),
    MartialLaw: (cityYield: MartialLaw) => new Unit(cityYield.unit),
    MilitaryUnhappiness: (cityYield: MilitaryUnhappiness) =>
      new SupportedUnit(city, cityYield.unit, ['MilitaryUnhappiness']),
    LuxuryHappiness: () => {
      const luxuriesElement = s(`<span></span>`);

      assetStore
        .shownAtURL(
          interfaceSpriteKey(groupIcons.Luxuries),
          interfaceArt().ui.icon
        )
        .then((url) =>
          luxuriesElement.append(
            s(`<img src="${url}">`),
            localeProvider.number(reduceKnownYield(city.yields, 'Luxuries'))
          )
        );

      return luxuriesElement;
    },
  };

  const reasons = (city.citizens?.causes ?? []).map((cause) =>
    s(
      `<div class="reason"></div>`,
      renderPopulation(city, cause.moods),
      s(
        `<div class="detail"></div>`,
        Object.prototype.hasOwnProperty.call(happinessReasons, cause.yield._)
          ? happinessReasons[cause.yield._]!(cause.yield)
          : happinessReasonLabel(cause.yield)
      )
    )
  );

  // Under rules that work happiness out in stages (Civ2, M2c), the stages, as Civ2's city screen lists them: here
  //  rather than on civ.one's city screen, where Civ1's happiness is (#1166).
  const stages = renderHappinessStages(city),
    reasonWrapper = s(
      '<div class="reasons hidden"></div>',
      ...(stages !== null ? [stages] : reasons)
    );

  return h(
    s(
      `<div class="city${city.celebrateLeader ? ' celebrateLeader' : ''}${
        city.civilDisorder ? ' civilDisorder' : ''
      }"><div class="name">${escape(cityName(city))}</div></div>`,
      renderPopulation(city),
      h(
        s(
          `<button class="btn-secondary">${t('HappinessReport.view-city', {
            city,
          })}</button>`
        ),
        {
          click(event: MouseEvent) {
            event.stopPropagation();

            portal.openCity(city);
          },
        }
      ),
      reasonWrapper
    ),
    {
      click() {
        // Nothing to open: no stages, and no causes either.
        if (stages === null && reasons.length === 0) {
          return;
        }

        reasonWrapper.classList.toggle('hidden');
      },
    }
  );
};

export class HappinessReport extends FilterableWindow {
  #player: Player;
  #portal: MapPortal;
  #transport: Transport;
  #unwatch: () => void;

  constructor(player: Player, portal: MapPortal, transport: Transport) {
    super(t('HappinessReport.title'), s('<div></div>'), {
      classes: 'happiness-report',
      rowSelector: '.city',
    });

    this.element().setAttribute(
      'data-i18n-breakdown',
      t('HappinessReport.breakdown')
    );

    this.#unwatch = watchPlayer(player, cityIds, (player) => {
      this.#player = player;

      this.update();
    });

    this.#player = player;
    this.#portal = portal;
    this.#transport = transport;

    this.update();
  }

  override close() {
    this.#unwatch();

    return super.close();
  }

  override update() {
    Promise.all(
      this.#player.cities.map((city) =>
        buildCityRow(city, this.#portal, this.#transport)
      )
    ).then((rows) => super.update(s('<div></div>', ...rows)));
  }
}

export default HappinessReport;
