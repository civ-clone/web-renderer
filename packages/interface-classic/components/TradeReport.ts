import { City as CityData, Player } from '@civ-clone/ui-protocol/types';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import Transport from '@civ-clone/ui-client/Transport';
import FilterableWindow from '@civ-clone/ui-component-window/FilterableWindow';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import interfaceArt, {
  interfaceSpriteKey,
} from '@civ-clone/ui-assets/lib/interfaceArt';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { collectsNoGold } from '@civ-clone/ui-client/lib/empireTotals';
import { groupIcons } from '@civ-clone/ui-assets/lib/groupIcons';
import { s } from '@dom111/element';
import { t } from 'i18next';
import watchPlayer, { tradeIds } from '@civ-clone/ui-client/lib/watchPlayer';
import {
  cityGold,
  maintenance,
  totalGold,
  treasuryFigures,
} from '@civ-clone/ui-client/lib/tradeFigures';

export class TradeReport extends FilterableWindow {
  #cities: CityData[];
  #player: Player;
  #portal: MapPortal;
  #unwatch: () => void;

  constructor(player: Player, portal: MapPortal, transport: Transport) {
    super(t('TradeReport.title'), s('<div class="loading"></div>'), {
      classes: 'trade-report',
      rowSelector: 'tr',
    });

    this.#cities = player.cities;
    this.#player = player;
    this.#unwatch = watchPlayer(player, tradeIds, (player) => {
      this.#cities = player.cities;
      this.#player = player;

      this.update();
    });
    this.#portal = portal;

    this.update();
  }

  override close() {
    this.#unwatch();

    return super.close();
  }

  override async update() {
    const goldIcon = await assetStore
        .shownAtURL(interfaceSpriteKey(groupIcons.Gold), interfaceArt().ui.icon)
        .then((url) => `<img src="${url}">`),
      cityList = s(`<table class="city-list"></table>`),
      improvementList = s(`<table class="improvement-list"></table>`),
      totals = totalGold(this.#cities),
      // The treasury's parts in place of the cities' totals, where it has more than those (#2281).
      figures: [string, number][] = treasuryFigures(this.#player)?.map(
        ({ label, perTurn }) => [escape(label), perTurn]
      ) ?? [
        [t('TradeReport.ImprovementList.income-title'), totals.income],
        [t('TradeReport.ImprovementList.cost-title'), totals.upkeep],
        [t('TradeReport.ImprovementList.surplus-title'), totals.left],
      ];

    cityList.append(
      ...this.#cities.map((city) => {
        const { income, left } = cityGold(city),
          row = document.createElement('tr');

        h(row, {
          click: () => this.#portal.openCity(city),
        });

        row.append(
          ...[
            // Escaped: the cells are set as HTML, and a name not on its founder's list is the player's own text, or a
            //  save file's (#849).
            escape(cityName(city)),
            `${goldIcon} ${t('CityStatus.totals', {
              total: income,
              free: left,
              context: left === income ? 'equal' : 'unequal',
            })}`,
          ].map((content) => {
            const element = document.createElement('td');

            element.innerHTML = content;

            return element;
          })
        );

        return row;
      })
    );

    improvementList.append(
      ...maintenance(this.#cities).map(({ count, name, total }) => {
        const row = document.createElement('tr');

        row.append(
          ...[
            t('TradeReport.ImprovementList.item', {
              count,
              name,
            }) as string,
            t('TradeReport.ImprovementList.cost', {
              icon: goldIcon,
              total,
            }) as string,
          ].map((content) => {
            const element = document.createElement('td');

            element.innerHTML = content;

            return element;
          })
        );

        return row;
      })
    );

    super.update(
      s(
        '<div></div>',
        ...(collectsNoGold(this.#player)
          ? [s(`<p class="anarchy">${t('TradeReport.anarchy')}</p>`)]
          : []),
        s(
          `<div class="two-column-wrapper"></div>`,
          s('<div></div>', cityList),
          s(
            '<div></div>',
            improvementList,
            s(`    <dl class="totals">
      ${figures
        .map(
          ([title, count]) => `<dt>${title}</dt>
      <dd>${t('TradeReport.ImprovementList.income-value', {
        icon: goldIcon,
        count,
      })}</dd>`
        )
        .join('\n      ')}
    </dl>
`)
          )
        )
      )
    );
  }
}

export default TradeReport;
