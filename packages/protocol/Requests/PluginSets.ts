import Request from '@civ-clone/core-data-client/Request';
import { ScenarioDescription } from '../lib/scenario';

/** A set of plugins a new game can be played with (#668), as the worker offers it. */
export type PluginSetOption = {
  id: string;
  /**
   * The art pack (tileset id) its games are drawn with on this page, the first of its own the page has: Civ2's, which
   *  the player imports from their own copy, or else civ.one's isometric pixel art. A game with it is on that pack's
   *  grid. Null for a set drawn with whatever the player picks.
   */
  tileset: string | null;
  /**
   * Every art pack of its own the page has, in the order it prefers them (#1249): the first of them on a grid is the
   *  one its games on that grid are drawn with, and it is played only on grids one of them is for. Empty for a set
   *  drawn with whatever the player picks; left out by an older worker, which has `tileset` alone.
   */
  tilesets?: string[];
  /**
   * The map its games start on where the player has chosen none. Left out for a set that starts on the page's usual, and
   *  by an older worker.
   */
  map?: '2d' | '3d';
  /**
   * The set offered beside it that plays the same game as the original plays it, when this one is that game with its
   *  fixes (#1248): the setup offers the two as one game, with Original and Enhanced rules. Null, or left out by an
   *  older worker, for a set that is a game of its own.
   */
  original?: string | null;
  /**
   * The add-ons its rules are played with, by id: a new game of it has them ticked, and they can't be cleared. Empty,
   *  or left out by an older worker, for a set with none.
   */
  coreAddOns?: string[];
  /**
   * The add-ons a new game of it has ticked unless the player clears them (#2298), by id. Empty, or left out by an older
   *  worker, for a set with none.
   */
  defaultAddOns?: string[];
  /**
   * False for a set New Game doesn't offer (#2352): the page never lists it for a new game, in New Game, Earth or the
   *  setup, and plays it only when it is asked for by its id, as a scenario is from the menu it is chosen in. Left
   *  out for a set that is offered, and by an older worker.
   */
  offered?: boolean;
  /**
   * What it is as a scenario (#2353), for a set that is one: its seats, which the page starts a game of it with, one
   *  of them a person's, and the grid its map is on. Left out for any other set, and by an older worker.
   */
  scenario?: ScenarioDescription;
};

/** An add-on (#1817) as the worker offers it: plugins a new game can be played with on top of its set. */
export type AddOnOption = {
  id: string;
  /** The sets offered here that it can be ticked on. */
  sets: string[];
  /** The add-ons it can't be ticked with. */
  conflictsWith: string[];
};

export type PluginSetsAnswer = {
  /**
   * The sets the page may offer, given the art packs it says it has, in their order: those New Game doesn't offer
   *  (#2352) among them, each saying so.
   */
  sets: PluginSetOption[];
  /** The set a new game is played with unless another is chosen. */
  default: string;
  /**
   * The set this worker has loaded, or is loading, which nothing else can be loaded beside: null until something
   *  needed one.
   */
  chosen: string | null;
  /**
   * The add-ons a game can be played with on top of a set offered here (#1817): unticked, a game has nothing of one.
   *  Left out by an older worker.
   */
  addOns?: AddOnOption[];
  /** The add-ons fixed with `chosen`: none until something needed the plugins. Left out by an older worker. */
  chosenAddOns?: string[];
  /**
   * The plugins that came with `chosen` and `chosenAddOns` without being asked for, as a save records them (`also`):
   *  a save is played in this worker only if its set, add-ons and these are all the same.
   */
  chosenAlso?: string[];
};

// The sets of plugins a new game can be played with (#668), for the art packs the page has (their ids): answered
//  without loading any, so asking fixes nothing.
export class PluginSets extends Request<[string[]], PluginSetsAnswer> {
  constructor(tilesets: string[]) {
    super('pluginSets', tilesets);
  }
}

export default PluginSets;
