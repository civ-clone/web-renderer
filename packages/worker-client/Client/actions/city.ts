// A city's actions (#449), moved out of `DataTransferClient#handleAction`: what it builds, buying it, selling an
//  improvement, and who works where.

import {
  ChangeProduction,
  CityBuild,
} from '@civ-clone/core-city-build/PlayerActions';
import {
  changeSpecialist,
  changeWorkedTile,
  reassignWorkers,
} from '@civ-clone/library-city/lib/assignWorkers';
import BuildItem from '@civ-clone/core-city-build/BuildItem';
import ChangeSpecialist from '@civ-clone/core-city/PlayerActions/ChangeSpecialist';
import ChangeWorkedTile from '@civ-clone/core-city/PlayerActions/ChangeWorkedTile';
import CityBuildItem from '@civ-clone/core-city-build/CityBuild';
import { ActionContext, ActionHandler } from './ActionContext';
import Notification from '@civ-clone/ui-protocol/Notification';
import { buildingCompleteKind } from '../notifications/city';
import City from '@civ-clone/core-city/City';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import { workerRules } from '../../workerRules';
import type { QueueEdit } from '@civ-clone/ui-protocol/cityBuild';
import { withoutTagCharacters } from '@civ-clone/ui-protocol/yieldMark';

// Takes a city off Auto, and, under rules with Auto modes (Civ2's, M2c), forgets its mode.
const takeOffAuto = (cityBuild: CityBuildItem): void => {
  cityBuild.setAuto(false);
  workerRules().autoBuildStopped?.(cityBuild);
};

// Not one of the player's actions, so looked for by name alone, before them.
// TODO: a proper action for this probably...
export const handleReassignWorkers = async (
  ctx: ActionContext,
  action: any
): Promise<boolean> => {
  const [city] = ctx.cities.getBy('id', action.city);

  // Found by its id among every city there is, so only the player's own (#162).
  if (!city || !ctx.view.owns(city.player())) {
    return false;
  }

  reassignWorkers(city);

  ctx.patches.city(city);

  return false;
};

// The longest name a city can be given, as Civ1's "City name" box allows (#676).
export const cityNameMaxLength = 12;

// Renaming one of the player's cities (#676). Not one of the player's actions either, so looked for by name. A rival's
//  city, an empty name or one too long changes nothing. The rules take the new name out of the name pools (#712,
//  #876), as they would however the city came to be renamed.
export const handleRenameCity = async (
  ctx: ActionContext,
  action: any
): Promise<boolean> => {
  const [city] = ctx.cities.getBy('id', action.id),
    // Never a yield's mark (#1995), whole or in part: tag characters are invisible, and a name reaches every player.
    name =
      typeof action.cityName === 'string'
        ? withoutTagCharacters(action.cityName).trim()
        : '';

  if (
    !city ||
    city.player() !== ctx.player() ||
    name === '' ||
    name.length > cityNameMaxLength
  ) {
    return false;
  }

  city.setName(name);

  // Every city of the player's, for the trade routes that name it.
  ctx.cities
    .getByPlayer(ctx.player())
    .forEach((city) => ctx.patches.city(city));

  return false;
};

// Why a city refused an item the player chose: it builds one of it and is building it or has it queued, or it can't build
//  it (now).
export type AddRefusal = 'queued' | 'unavailable';

// Applies an edit to what the city builds after its current item (#774). An item added while the city builds nothing
//  is started instead, taking it off Auto as choosing does. One the city can't build, one it can't queue (an
//  improvement or a Wonder already built or queued, #949), a position that isn't a whole number, or a `queued` that
//  isn't the queue as it is now (even on one of two of the same item) changes nothing. Returns why an item couldn't be
//  added (#2025): `queued`, or `unavailable`. Nothing is said of an edit to what's queued already, whose `queued` is
//  there so a second click sent before the first's update does nothing.
export const editQueue = (
  cityBuild: CityBuildItem,
  edit: QueueEdit
): AddRefusal | null => {
  const isIndex = (value: unknown): value is number =>
      Number.isInteger(value) && (value as number) >= 0,
    isAt = (index: unknown, queued: unknown): index is number =>
      isIndex(index) &&
      index < cityBuild.queued().length &&
      Array.isArray(queued) &&
      queued.length === cityBuild.queued().length &&
      cityBuild
        .queued()
        .every((Item, position) => Item.name === queued[position]);

  if (edit.op === 'add') {
    if (edit.index !== undefined && !isIndex(edit.index)) {
      return null;
    }

    const [buildItem] = cityBuild
      .available()
      .filter((buildItem: BuildItem) => buildItem.item().name === edit.chosen);

    if (!buildItem) {
      return 'unavailable';
    }

    if (cityBuild.building() === null) {
      cityBuild.choose(buildItem.item());
      takeOffAuto(cityBuild);
      // A choice by hand, as below: off any lock too (#1833).
      cityBuild.setLocked(false);

      return null;
    }

    if (!cityBuild.canEnqueue(buildItem.item())) {
      return 'queued';
    }

    cityBuild.enqueue(buildItem.item(), edit.index);

    return null;
  }

  if (edit.op === 'remove' && isAt(edit.index, edit.queued)) {
    cityBuild.dequeue(edit.index);

    return null;
  }

  if (edit.op === 'move' && isAt(edit.index, edit.queued) && isIndex(edit.to)) {
    cityBuild.requeue(edit.index, edit.to);

    return null;
  }

  if (edit.op === 'clear') {
    cityBuild.clearQueue();
  }

  return null;
};

// Tells the player the city didn't take the item they chose (#2025): the list they chose it from has closed, and was
//  worked out when it opened, so what it offered may have been built or queued since.
const tellRefused = (
  { availableCityBuildItems, notifier }: ActionContext,
  cityBuild: CityBuildItem,
  chosen: unknown,
  refusal: AddRefusal
): void => {
  const Item = availableCityBuildItems
    .entries()
    .find((Item): boolean => Item.name === chosen) as Function | undefined;

  notifier.notify(
    new Notification(
      `City.build-refused.${refusal}.${buildingCompleteKind(Item?.prototype)}`,
      {
        city: cityBuild.city(),
        item: { _: Item?.name ?? null },
      }
    )
  );
};

export const handleCityBuild: ActionHandler<
  CityBuild | ChangeProduction
> = async (ctx, action, playerAction) => {
  const cityBuild = playerAction.value() as CityBuildItem,
    { auto, autoMode, chosen, lock, queue } = action;

  // What the city is building, which is all a choice changes (#411).
  ctx.patches.cityBuild(cityBuild);

  if (queue && typeof queue === 'object') {
    const edit = queue as QueueEdit,
      refusal = editQueue(cityBuild, edit);

    if (refusal !== null && edit.op === 'add') {
      tellRefused(ctx, cityBuild, edit.chosen, refusal);
    }

    return false;
  }

  // Auto: the city chooses its improvements itself, starting now if it's building nothing (#194).
  if (typeof auto === 'boolean') {
    if (!auto) {
      takeOffAuto(cityBuild);

      return false;
    }

    cityBuild.setAuto(true);
    workerRules().autoBuild(
      cityBuild,
      ctx.rules,
      typeof autoMode === 'string' ? autoMode : undefined
    );

    return false;
  }

  // The lock (#1815): the city starts the same item again once it's finished. Locking takes it off Auto, as the engine
  //  does, and, under rules that keep more than the flag, forgets its mode.
  if (typeof lock === 'boolean') {
    // Nothing to start again: while the city builds nothing, a lock can only be taken off.
    if (lock && cityBuild.building() === null) {
      return false;
    }

    const wasAuto = cityBuild.auto();

    cityBuild.setLocked(lock);

    if (lock && wasAuto) {
      workerRules().autoBuildStopped?.(cityBuild);
    }

    return false;
  }

  if (!chosen) {
    console.warn(`no build item specified`);

    return false;
  }

  const [buildItem] = cityBuild
    .available()
    .filter((buildItem: BuildItem) => buildItem.item().name === chosen);

  if (!buildItem) {
    console.log(`build item not available: ${chosen}`);

    tellRefused(ctx, cityBuild, chosen, 'unavailable');

    return false;
  }

  // The player's choice: the first queued item, if it's that, leaves the queue (#774).
  const previous = cityBuild.building()?.item() ?? null;

  cityBuild.choose(buildItem.item());
  // Choosing a build by hand takes the city off Auto, and choosing another takes it off its lock, which was for what it
  //  built before (#1833). Confirming the same item, as the Change window offers it, leaves the lock on.
  takeOffAuto(cityBuild);

  if (buildItem.item() !== previous) {
    cityBuild.setLocked(false);
  }

  return false;
};

// Buying what a city is building, and selling one of its improvements, are a rule set's own actions (Civ1's are in
//  civ1-treasury), which its worker rules hand these (#865).
export const handleCompleteProduction: ActionHandler<
  PlayerAction<CityBuildItem>
> = async (ctx, action, playerAction) => {
  const cityBuild = playerAction.value(),
    [playerTreasury] = ctx.playerTreasuries.getBy('id', action.treasury);

  // Their own treasury and no other's (#162): the id is the page's to send.
  if (!playerTreasury || playerTreasury.player() !== ctx.player()) {
    console.warn(`No playerTreasury found for id: ${action.treasury}.`);

    return false;
  }

  playerTreasury.buy(cityBuild.city());

  ctx.patches.playerObject(playerTreasury);
  ctx.patches.cityBuild(cityBuild);

  return false;
};

// Selling one of the city's improvements (#31): the rules decide whether it can be sold, and for what.
export const handleSellImprovement: ActionHandler<PlayerAction<City>> = async (
  ctx,
  action,
  playerAction
) => {
  const city = playerAction.value(),
    [playerTreasury] = ctx.playerTreasuries.getBy('id', action.treasury),
    [cityImprovement] = ctx.cityImprovements
      .getByCity(city)
      .filter((cityImprovement) => cityImprovement.id() === action.improvement);

  if (
    !playerTreasury ||
    playerTreasury.player() !== ctx.player() ||
    !cityImprovement
  ) {
    console.warn(
      `No playerTreasury (${action.treasury}) or improvement (${action.improvement}) found.`
    );

    return false;
  }

  playerTreasury.sell(cityImprovement);

  // Every city: what an improvement does for other cities is the rules' to say, and some reach them all, a Palace by
  //  corruption (#460) and, in Civ2, an Airport by the capital link and trade routes.
  ctx.patches.playerObject(playerTreasury);
  ctx.cities
    .getByPlayer(ctx.player())
    .forEach((city) => ctx.patches.city(city));
  // And the units in it, as an improvement can be part of their defence (City Walls, #743).
  ctx.patches.onTiles(city.tile());

  return false;
};

export const handleChangeWorkedTile: ActionHandler<ChangeWorkedTile> = async (
  ctx,
  action,
  playerAction
) => {
  const city = playerAction.value(),
    [playerTile] = ctx.view.world().filter((tile) => tile.id() === action.tile);

  if (!playerTile) {
    console.log(`tile not found: ${action.tile}`);

    return false;
  }

  if (changeWorkedTile(city, playerTile.tile()) === 'none') {
    return false;
  }

  ctx.patches.city(city);

  return false;
};

export const handleChangeSpecialist: ActionHandler<ChangeSpecialist> = async (
  ctx,
  action,
  playerAction
) => {
  const city = playerAction.value().city();

  changeSpecialist(playerAction.value());

  ctx.patches.city(city);

  return false;
};
