import { BuildItem, CityBuild } from '@civ-clone/ui-protocol/types';
import { ActionWindowActions } from '@civ-clone/ui-component-window/ActionWindow';
import { openCityBuildUnavailable } from '@civ-clone/ui-reports/components/CityBuildUnavailableWindow';
import SelectionWindow from '@civ-clone/ui-component-selection-window/SelectionWindow';
import Transport from '@civ-clone/ui-client/Transport';
import {
  chooseBuild,
  getAutoLabel,
  getClearedLabel,
  toggleAuto,
  autoModeChoices,
} from '@civ-clone/ui-client/components/lib/cityBuild';
import { buildOptions } from '@civ-clone/ui-client/lib/buildOptions';
import { s } from '@dom111/element';
import { t } from 'i18next';

type onCompleteHandler = (hasSelected: boolean, ...args: any[]) => void;

export class CityBuildSelectionWindow extends SelectionWindow {
  #onComplete: onCompleteHandler;
  #transport: Transport;

  constructor(
    cityBuild: CityBuild,
    // What the city can build is not part of `cityBuild` (#324): the opener fetches it with a `CityBuildAvailable`.
    available: BuildItem[],
    transport: Transport,
    onComplete: onCompleteHandler = () => {},
    additionalActions: ActionWindowActions = {}
  ) {
    super(
      t('Actions.CityBuildSelectionWindow.title', {
        city: cityBuild.city,
      }),
      // In the engine's order, a heading over each section (#432), and a unit's numbers on its line (#381). One a rule
      //  would hold says so on its line (#970): after its turns, or, for the build the city is already waiting on, paid for,
      //  in their place.
      //  A unit that carries others says how many.
      //  An item that makes gold in place of completing (Capitalization, M2c) says how much, and one a change to would
      //  lose shields (Civ2's change penalty) says how many, as the engine says it.
      buildOptions(cityBuild, available).map(
        ({ key, name, group, stats, cost, turns, goldPerTurn, hold, loss }) => {
          const described =
              goldPerTurn !== null
                ? t('City.Build.build-gold', { item: name, count: goldPerTurn })
                : t(stats ? 'City.Build.build-unit' : 'City.Build.build-item', {
                    item: name,
                    cost,
                    turns,
                    ...(stats ?? {}),
                    ...(hold
                      ? {
                          context: hold.now ? 'waiting' : 'held',
                          held: hold.text,
                        }
                      : {}),
                  }),
            label =
              stats?.capacity === undefined
                ? described
                : t('City.Build.carries', {
                    label: described,
                    count: stats.capacity,
                  });

          return {
            ...(group
              ? { group: t(`City.Build.group.${group}`) as string }
              : {}),
            label: (loss > 0
              ? t('City.Build.change-loses', { label, count: loss })
              : label) as string,
            value: key,
          };
        }
      ),
      (selection) => {
        if (!selection) {
          return;
        }

        chooseBuild(cityBuild, transport, selection);

        this.close(true);
      },
      // Why it has opened (#716), when the city is building nothing and that's known.
      (() => {
        const cleared = getClearedLabel(cityBuild);

        if (cleared === null) {
          return null;
        }

        const reason = s('<p class="build-cleared"></p>');

        reason.textContent = cleared;

        return reason;
      })(),
      {
        actions: {
          ...additionalActions,
          // Auto, next to the city's own screen, from the city screen and the turn's prompt alike (#194).
          auto: {
            label: getAutoLabel(cityBuild),
            action: (window) => {
              toggleAuto(cityBuild, transport);

              (window as CityBuildSelectionWindow).close(true);
            },
          },
          // Under rules with a choice of what an Auto city chooses from (Civ2's, M2c), the other two ways.
          ...Object.fromEntries(
            autoModeChoices(cityBuild).map(({ mode, label }) => [
              `auto-${mode}`,
              {
                label,
                action: (window) => {
                  toggleAuto(cityBuild, transport, mode);

                  (window as CityBuildSelectionWindow).close(true);
                },
              },
            ])
          ),
          // What the city can't build, and why (#183). The list stays open behind it.
          unavailable: {
            label: t('City.Build.unavailable'),
            action: () => {
              openCityBuildUnavailable(this, cityBuild, transport);
            },
          },
        },
        // Starting a build is worth seeing, and the window also offers the
        //  city's own screen.
        autoChooseSingle: false,
        displayAll: true,
      }
    );

    this.#onComplete = onComplete;
    this.#transport = transport;
  }

  override close(hasSelected: boolean = false): void {
    super.close();

    if (hasSelected) {
      this.#onComplete(hasSelected);
    }
  }
}

export default CityBuildSelectionWindow;
