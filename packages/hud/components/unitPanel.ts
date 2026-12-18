import { Tile, Unit } from '@civ-clone/ui-protocol/types';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import Transport from '@civ-clone/ui-client/Transport';

// What shows the active unit and its actions in the shared layout's unit section (`gameLayout`, #860). The classic
//  interface has its details there and a strip of buttons at the bottom left of the map; the modern one a card with the
//  buttons in it (#743).

export type UnitPanelDeps = {
  // Opens the unit's home city, as a click on it on the map does.
  portal: Pick<MapPortal, 'openCity'>;
  // For the stack window, which wakes the unit chosen.
  transport: Transport;
  // Makes the unit chosen in the stack window the active one, as choosing it from the map does (#482).
  setActiveUnit: (unit: Unit) => void;
  // A unit's action button clicked: the active unit's controller sends it, as its key would (#543), with what the player
  //  chose for it, for one that offers a choice (M2b).
  unitAction: (unitId: string, unitAction: string, choice?: string) => void;
};

export interface UnitPanel {
  /** Its actions, where they're over the map and not in the section. */
  readonly strip?: HTMLElement;
  /** Shows `unit`, or nothing. */
  update(unit: Unit | null): void;
  /** The actions of `unit`, standing on `tile` as the world holds it, or none. */
  actions(unit: Unit | null, tile: Tile | null): void;
  /** Stops listening, for a game that has ended. */
  dispose(): void;
}
