// What happened to each city during one engine call, told to the player once it is over (#400, #420, #449), moved out
//  of `DataTransferClient`: a city lost or starved gets one notice. So does a defender lost in a city that shrinks for
//  it (#2288). A loss is told as the engine tells it, once, as
//  `city:lost` (#627): a size 1 city razed in its capture is one loss, by the capturer. A size 1 city that its own
//  Settlers remove is said to be abandoned, once, rather than to have built Settlers and then been destroyed (#969).
//  The gold plundered in a capture is told after the capture, though the engine takes it first (#1612).

import City from '@civ-clone/core-city/City';
import Notification from '@civ-clone/ui-protocol/Notification';
import Player from '@civ-clone/core-player/Player';
import Unit from '@civ-clone/core-unit/Unit';

// A city that a player lost, taken or destroyed, as `city:lost` says (#627).
export type CityLoss = {
  // Whose loss it is: the player who held the city.
  from: Player;
  // Who took or destroyed it, or `null` if nobody did (it starved, or was abandoned).
  by: Player | null;
  destroyed: boolean;
};

// The gold a captured city's loser gave up, as `city:plundered` says, and whether the city was incited to revolt
//  (#1612).
export type CityPlunder = {
  captor: Player;
  loser: Player;
  amount: number;
  incited: boolean;
};

// What happened to a city during one engine call (#400, #420).
export type CityNews = {
  // Whose it was when it was first heard of.
  ours: boolean;
  // Lost by us, if it was (#627).
  lost: CityLoss | null;
  famine: boolean;
  // The unit the famine cost the city in place of a citizen, as the engine says (#969), or `null`.
  famineUnitLost: Unit | null;
  // Removed by its own Settlers (#969): the engine says so before the build is announced and the city destroyed.
  abandoned: boolean;
  // Plundered in its capture, if it was (#1612).
  plundered: CityPlunder | null;
  // Its loss has a notice of its own, so it isn't told as a capture too: it left us for the barbarians, incited or of
  //  its own accord, and is told as declaring independence (#1712), or a rule set's notice says how it went (`told`).
  told: boolean;
  // Destroyed by its own player's order (Civilization III), which a rule set's notice says (`toldGone`).
  toldGone: boolean;
};

// A defender of ours lost to `attack`, and the city that shrank for it, if one has. `tell` words the one notice.
type LostDefender = {
  attack: object;
  city: City | null;
  tell: (city: City | null) => Notification;
};

// A lost city waits beside End Turn, as an improvement going obsolete does (#420). Famine stops play, as in Civ1.
export const cityNewsNotifications = (
  entries: [City, CityNews][],
  player: Player,
  // Whose cities are ours: the player's, unless a view of several says otherwise (#613).
  owns: (other: Player) => boolean = (other) => other === player
): Notification[] => {
  const notifications: Notification[] = [];

  entries.forEach(
    ([
      city,
      { ours, lost, famine, famineUnitLost, abandoned, told, toldGone },
    ]) => {
      // A loss, which outweighs a famine in the same call.
      if (lost !== null) {
        if (!owns(lost.from)) {
          return;
        }

        // Removed by its own Settlers: told once, here, as the Settlers it built aren't (`Client/notifications/city.ts`).
        if (lost.destroyed && abandoned && lost.by === null) {
          notifications.push(
            new Notification('City.abandoned', { city }, true)
          );

          return;
        }

        if (lost.destroyed && toldGone) {
          return;
        }

        if (lost.destroyed) {
          notifications.push(
            lost.by
              ? new Notification(
                  'City.destroyed-by',
                  { city, player: lost.by },
                  true
                )
              : new Notification('City.destroyed', { city }, true)
          );

          return;
        }

        // Told already, as `city:incited` is (`Client/notifications/diplomat.ts`).
        if (told) {
          return;
        }

        notifications.push(
          new Notification(
            'City.captured-from-us',
            {
              city,
              capturingPlayer: lost.by,
              originalPlayer: lost.from,
            },
            true
          )
        );

        return;
      }

      if (!ours) {
        return;
      }

      // With the unit it cost, "Settlers lost.", or else "Famine feared." (#969).
      if (famine) {
        notifications.push(
          famineUnitLost
            ? new Notification('City.food-storage-exhausted.unit-lost', {
                city,
                unit: famineUnitLost,
              })
            : new Notification('City.food-storage-exhausted', {
                city,
              })
        );
      }
    }
  );

  // The gold plundered, after the capture or revolt it was part of (#1612), told to the captor, or else the loser, in
  //  words of its own for a city incited to revolt.
  entries.forEach(([city, { plundered }]) => {
    if (plundered === null) {
      return;
    }

    const { captor, loser, amount, incited } = plundered,
      kind = incited ? '-in-revolt' : '';

    if (owns(captor)) {
      notifications.push(
        new Notification(`City.plundered-by-us${kind}`, { city, amount }, true)
      );
    } else if (owns(loser)) {
      notifications.push(
        new Notification(`City.plundered${kind}`, { city, amount }, true)
      );
    }
  });

  return notifications;
};

export class CityNewsCollector {
  #defenders: LostDefender[] = [];
  #news: Map<City, CityNews> = new Map();
  #notify: (notification: Notification) => void;
  #owns: (other: Player) => boolean;
  #player: () => Player;
  #queued = false;

  constructor(
    player: () => Player,
    notify: (notification: Notification) => void,
    owns: (other: Player) => boolean = (other) => other === player()
  ) {
    this.#player = player;
    this.#notify = notify;
    this.#owns = owns;
  }

  // The news of `city` in the engine call under way, sent once it is over.
  of(city: City): CityNews {
    if (!this.#news.has(city)) {
      this.#news.set(city, {
        ours: this.#owns(city.player()),
        lost: null,
        famine: false,
        famineUnitLost: null,
        abandoned: false,
        plundered: null,
        told: false,
        toldGone: false,
      });
    }

    this.#queue();

    return this.#news.get(city)!;
  }

  // A defender of ours lost to `attack` (#2283). Its notice waits for the engine call to be over, as the city may yet
  //  shrink for it (#2288): the rules shrink it after they say the unit is defeated.
  lostDefender(attack: object, tell: LostDefender['tell']): void {
    this.#defenders.push({ attack, city: null, tell });
    this.#queue();
  }

  // `city` shrank as its defender lost to `attack`. Answers whether that defender's notice is still to go, and will say
  //  so; otherwise the city's shrinking is for the caller to tell.
  shrankFor(attack: object, city: City): boolean {
    const defender = this.#defenders.find(
      (defender) => defender.attack === attack && defender.city === null
    );

    if (defender === undefined) {
      return false;
    }

    defender.city = city;

    return true;
  }

  // The loss of `city` in the engine call under way is told by the caller, in words of its own.
  told(city: City): void {
    this.of(city).told = true;
  }

  // As `told`, for one that is destroyed.
  toldGone(city: City): void {
    this.of(city).toldGone = true;
  }

  // Whether `city` was abandoned in the engine call under way (#969), without making news of it.
  abandoned(city: City): boolean {
    return this.#news.get(city)?.abandoned ?? false;
  }

  #queue(): void {
    if (this.#queued) {
      return;
    }

    this.#queued = true;

    // The engine handles a capture, a battle, a turn's famines and the rest synchronously, so this runs once they are
    //  done.
    queueMicrotask(() => this.#send());
  }

  #send(): void {
    const news = Array.from(this.#news),
      defenders = this.#defenders.splice(0);

    this.#news.clear();
    this.#queued = false;

    defenders.forEach(({ city, tell }) => this.#notify(tell(city)));

    cityNewsNotifications(news, this.#player(), this.#owns).forEach(
      (notification) => this.#notify(notification)
    );
  }
}

export default CityNewsCollector;
