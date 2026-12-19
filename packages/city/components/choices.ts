import {
  BuildItem,
  CityBuild,
  Unit as UnitData,
} from '@civ-clone/ui-protocol/types';
import {
  Opened,
  OpenedActions,
  closesWithGame,
} from '@civ-clone/ui-platform/lib/opened';
import Transport from '@civ-clone/ui-client/Transport';
import { defineSlot } from '@civ-clone/ui-platform/lib/interfaceMode';

// Where the "pick one from a list" windows are put together (#735): the interface's `choices` slot (#824), which each
//  interface in `interfaces/` fills (#825): the classic ones or the ones drawn with the choice window (#745). Everything that opens one of these lists comes here, or to
//  `openChoice` (`choiceList.ts` in `client`) for a list of plain rows.

export interface Choices {
  cityBuild(
    cityBuild: CityBuild,
    available: BuildItem[],
    transport: Transport,
    onComplete: (hasSelected: boolean) => void,
    additionalActions: OpenedActions
  ): Opened;
  unitSelection(
    units: UnitData[],
    transport: Transport,
    onComplete: (unit: UnitData) => void
  ): Opened;
}

export const choices = defineSlot<Choices>('choices');

/** What a city builds, from its screen or the turn's prompt. */
export const openCityBuild = (
  cityBuild: CityBuild,
  available: BuildItem[],
  transport: Transport,
  onComplete: (hasSelected: boolean) => void = () => {},
  additionalActions: OpenedActions = {}
): Opened =>
  closesWithGame(
    choices
      .current()
      .cityBuild(cityBuild, available, transport, onComplete, additionalActions)
  );

/** Which unit in a stack to make active. */
export const openUnitSelection = (
  units: UnitData[],
  transport: Transport,
  onComplete: (unit: UnitData) => void = () => {}
): Opened =>
  closesWithGame(choices.current().unitSelection(units, transport, onComplete));
