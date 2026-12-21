// What the client's modules share (#449): one object, made once by `DataTransferClient`'s constructor, which every
//  registrar and every module that reads the game is given. Each module still says what it reads of it, as a `Pick` of
//  this with the registries it calls narrowed by `Registries` (`CheatsContext`, `RequestsContext`, …), so that a test
//  can hand it a plain object with only those.

import { AdvanceRegistry } from '@civ-clone/core-science/AdvanceRegistry';
import { AvailableCityBuildItemsRegistry } from '@civ-clone/core-city-build/AvailableCityBuildItemsRegistry';
import { CityBuildRegistry } from '@civ-clone/core-city-build/CityBuildRegistry';
import { CityGrowthRegistry } from '@civ-clone/core-city-growth/CityGrowthRegistry';
import { CityImprovementRegistry } from '@civ-clone/core-city-improvement/CityImprovementRegistry';
import { CityRegistry } from '@civ-clone/core-city/CityRegistry';
import { ClientRegistry } from '@civ-clone/core-client/ClientRegistry';
import { CurrentPlayerRegistry } from '@civ-clone/core-player/CurrentPlayerRegistry';
import { GameDifficultyRegistry } from '@civ-clone/core-difficulty/GameDifficultyRegistry';
import { GameResultRegistry } from '@civ-clone/core-turn-based-game/GameResultRegistry';
import { InteractionRegistry } from '@civ-clone/core-diplomacy/InteractionRegistry';
import { PathFinderRegistry } from '@civ-clone/core-world-path/PathFinderRegistry';
import Player from '@civ-clone/core-player/Player';
import Government from '@civ-clone/core-government/Government';
import PlayerGovernment from '@civ-clone/core-government/PlayerGovernment';
import { PlayerRegistry } from '@civ-clone/core-player/PlayerRegistry';
import { PlayerResearchRegistry } from '@civ-clone/core-science/PlayerResearchRegistry';
import { PlayerTreasuryRegistry } from '@civ-clone/core-treasury/PlayerTreasuryRegistry';
import { PlayerWorldRegistry } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import { SpecialistRegistry } from '@civ-clone/core-city/SpecialistRegistry';
import Tile from '@civ-clone/core-world/Tile';
import { Turn } from '@civ-clone/core-turn-based-game/Turn';
import Unit from '@civ-clone/core-unit/Unit';
import { UnitLossRegistry } from '@civ-clone/core-unit/UnitLossRegistry';
import { UnitRegistry } from '@civ-clone/core-unit/UnitRegistry';
import { WonderRegistry } from '@civ-clone/core-wonder/WonderRegistry';
import { Year } from '@civ-clone/core-game-year/Year';
import Transport from '@civ-clone/core-data-client/Transport';
import ActionsState from './ActionsState';
import Automation from './Automation';
import { CityNewsCollector } from './cityNews';
import { CivilizationScore } from '@civ-clone/ui-protocol/reports';
import { DataFilter } from './visibilityFilter';
import Notifier from './Notifier';
import PlayerPatches from './PlayerPatches';
import Talks from './Talks';
import { View } from './View';

// The engine's registries the client reads (see `registries.ts`), typed as narrowly as its modules read them: the union
//  of what each one reads (see `Registries` below).
export interface ClientRegistries {
  advances: Pick<AdvanceRegistry, 'entries' | 'filter'>;
  availableCityBuildItems: Pick<AvailableCityBuildItemsRegistry, 'entries'>;
  cities: Pick<CityRegistry, 'entries' | 'getBy' | 'getByPlayer' | 'getByTile'>;
  cityBuilds: Pick<CityBuildRegistry, 'getBy'>;
  cityGrowths: Pick<CityGrowthRegistry, 'getByCity'>;
  cityImprovements: CityImprovementRegistry;
  clients: Pick<ClientRegistry, 'getBy' | 'getByPlayer'>;
  currentPlayers: Pick<CurrentPlayerRegistry, 'entries'>;
  difficulties: GameDifficultyRegistry;
  gameResults: GameResultRegistry;
  interactions: InteractionRegistry;
  pathFinders: Pick<PathFinderRegistry, 'entries'>;
  players: Pick<PlayerRegistry, 'entries'>;
  playerResearches: Pick<PlayerResearchRegistry, 'getByPlayer'>;
  playerTreasuries: Pick<
    PlayerTreasuryRegistry,
    'getBy' | 'getByPlayerAndType'
  >;
  playerWorlds: PlayerWorldRegistry;
  rules: RuleRegistry;
  specialists: SpecialistRegistry;
  turn: Turn;
  unitLosses: Pick<UnitLossRegistry, 'getByPlayer'>;
  units: Pick<UnitRegistry, 'getBy' | 'getByPlayer' | 'getByTile'>;
  wonders: WonderRegistry;
  year: Year;
}

export interface ClientContext extends ClientRegistries {
  // The player the client is for: the view's primary player.
  player(): Player;
  // Whose units and cities are "own", and what is known of each square (#613). Today the player, and what they know.
  view: View;
  // Whether it's a watcher's client (#607), whose view is of civilizations nobody here plays.
  watching: boolean;
  transport: Transport<TransportDataMap>;
  // The player's actions as the frontend was last sent them, and the unit it has the actions of (#411, #323).
  actions: ActionsState;
  // What the player may see, which every payload goes through.
  dataFilter: DataFilter;
  // The patches queued for the player, and the flush that sends them.
  patches: PlayerPatches;
  // The notifications sent the player, held until the hand-over.
  notifier: Notifier;
  // What happened to each city during the engine call under way, told once it is over (#400, #420).
  cityNews: CityNewsCollector;
  // Whether the player's turns are automated, read as it goes: it is turned on and off mid-game.
  automation: Automation;
  // Talks with other players: those met on the way and a Diplomat's Meet with Leader.
  talks: Talks;
  // Whether we have met a player, which says whether a notice or a report may name them (#59).
  hasMet(player: Player): boolean;
  // Whether we have an embassy with a player, which says whether news from inside their civilization reaches us
  //  (#1840).
  hasEmbassy(player: Player): boolean;
  // Whether we have seen a square, which says whether a rival's wonder is told with its city (#43).
  hasSeen(tile: Tile): boolean;
  // The units on a square: a goody hut is told to the player whose unit found it.
  unitsOn(tile: Tile): Unit[];
  // A player's government.
  government(player: Player): PlayerGovernment;
  // Whether a government is the one the rules put in while a revolution lasts (Anarchy).
  isInterim(government: Government): boolean;
  // Whether a player came into the game this turn: a civil war's rebels, or another civilization in a lost one's place.
  isNewcomer(player: Player): boolean;
  // Whether a player's new government can be chosen now, as the rules' `anarchyTurns` says (`0`): after a collapse
  //  with the Pyramids, the collapse notice says so (#1018).
  governmentChoiceDue(player: Player): boolean;
  // Our Civilization Score, as `civilizationScore` sends it.
  civilizationScore(): CivilizationScore;
  // Acts on what the UI sends on `action` and says whether the turn is over: the client's own `handleAction`.
  handleAction(...args: any[]): Promise<boolean>;
}

// The registries a module reads, each narrowed to the methods it calls of it, as `Registries<{ units: 'getBy' }>`
//  (#503). Picked whole from `ClientRegistries`, a registry is the union of what every module reads of it, so a module
//  that reads one method would ask a test's stand-in for all of them. A registry handed whole to something else (the
//  rules to a `Negotiation`, say) is picked from `ClientContext` as it is.
export type Registries<
  Reads extends {
    [Name in keyof ClientRegistries]?: keyof ClientRegistries[Name];
  }
> = {
  [Name in keyof Reads & keyof ClientRegistries]: Pick<
    ClientRegistries[Name],
    Extract<Reads[Name], keyof ClientRegistries[Name]>
  >;
};

// Undoes what a registrar registered: its engine listeners and its transport receivers.
export type Disposer = () => void;
