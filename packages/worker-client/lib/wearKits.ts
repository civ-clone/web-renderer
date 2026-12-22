// Puts each player in its away kit (`awayKits`, #2298) for this game: its civilization's `colors`, as every page reads
//  them, set on its civilization alone (`Civilization.setAttribute`). A player is given its kit once, and keeps it for
//  the whole game, whoever joins or leaves later. The kits are kept here, by player, and written into a save beside
//  the game (`Game#saveReceived`), as the attribute itself isn't saved. A player joining is kept clear of those still
//  in the game, not of the departed, so a civilization that returns (respawned, or in a civil war) has its own
//  colours back unless someone still playing wears them. A save made before there were kits has none, and its
//  players are given theirs again, in the order the game has them.

import { AttributeRegistry } from '@civ-clone/core-civilization/AttributeRegistry';
import { Colours, KitSeat, kitFor } from './awayKits';
import Barbarian from '@civ-clone/base-civilization-barbarian/Barbarian';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Player from '@civ-clone/core-player/Player';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';

// Hex colours only, as the rules give them: the only ones a kit can be measured by, and, from a save, all a file can
//  send the pages.
const isColours = (value: unknown): value is Colours =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every(
    (colour) =>
      typeof colour === 'string' &&
      /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(colour)
  );

// An attribute of the civilization's class, as the rules registered it, not as a kit may have set it.
const ofClass = (
  attributes: AttributeRegistry,
  CivilizationType: typeof Civilization,
  name: string
): unknown =>
  attributes
    .getByCivilization(CivilizationType)
    .find((attribute) => attribute.name() === name)
    ?.value();

const civilizationOf = (player: Player): Civilization | null => {
  try {
    return player.civilization();
  } catch {
    return null;
  }
};

export class Kits {
  #by = new Map<string, Colours>();

  /**
   * Each of `players`, the players still in the game, in its kit: the one it has been given, or, for one that has
   *  none yet, in the order given, the first that's clear of the kits of the others and of the barbarians' colours.
   *  The barbarians wear their own.
   */
  wear(players: Player[], attributes: AttributeRegistry): void {
    const barbarians = ofClass(attributes, Barbarian, 'colors'),
      taken: Colours[] = [
        ...(isColours(barbarians) ? [barbarians] : []),
        ...players.flatMap((player) => {
          const kit = this.#by.get(player.id());

          return kit === undefined ? [] : [kit];
        }),
      ];

    players.forEach((player) => {
      const civilization = civilizationOf(player);

      if (civilization === null) {
        return;
      }

      let kit = this.#by.get(player.id());

      if (kit === undefined) {
        const CivilizationType =
            civilization.sourceClass<typeof Civilization>(),
          home = ofClass(attributes, CivilizationType, 'colors'),
          away = ofClass(attributes, CivilizationType, 'awayColors');

        if (!isColours(home)) {
          return;
        }

        const seat: KitSeat = {
          home,
          away: Array.isArray(away) ? away.filter(isColours) : [],
        };

        kit = isBarbarian(player) ? home : kitFor(seat, taken);

        this.#by.set(player.id(), kit);
        taken.push(kit);
      }

      const current = civilization
        .attributes()
        .find((attribute) => attribute.name() === 'colors')
        ?.value();

      if (
        !isColours(current) ||
        current[0] !== kit[0] ||
        current[1] !== kit[1]
      ) {
        civilization.setAttribute('colors', [...kit]);
      }
    });
  }

  /** None, for a new game. */
  clear(): void {
    this.#by.clear();
  }

  /** As a save keeps them: each player's kit, by its id, in the order they were given. */
  toJSON(): [string, Colours][] {
    return [...this.#by.entries()];
  }

  /** As a save kept them: anything that isn't a player's kit is left out, and a save with none has none. */
  restore(saved: unknown): void {
    this.#by.clear();

    if (!Array.isArray(saved)) {
      return;
    }

    saved.forEach((entry) => {
      if (
        Array.isArray(entry) &&
        typeof entry[0] === 'string' &&
        isColours(entry[1])
      ) {
        this.#by.set(entry[0], [entry[1][0], entry[1][1]]);
      }
    });
  }
}

export const instance = new Kits();

export default Kits;
