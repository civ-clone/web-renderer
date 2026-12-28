// What a save says of its seats (#608), read on both sides: the worker makes each player's client from it, and the
//  page lists it for the person to reassign before the game goes on. Nothing here touches the engine, so the page can
//  import it.

import { ClientDescriptor, SaveGame } from '@civ-clone/core-save-game/SaveGame';
import { Seat, cleanSeat, isSeat } from './seats';
import { opensAs } from './passedOn';

/**
 * The class name `save` records for the human player's client.
 *
 * `core-save-game` writes a descriptor per client — the player's id and the class that was serving them — because a
 * client is a live connection and cannot be saved. It cannot know which of them is a person. A save made since #608
 * says so itself (`kind: 'human'`, and the person's name); one made before has `kind: 'ai'` throughout, and this
 * class name is what tells, since only one class ever served a person: such a save is fixed by it (`saveRepairs.ts`).
 */
export const HUMAN_CLIENT = 'DataTransferClient';

/** The barbarians' client (#169): their player is spawned by the rules, with no seat to show or reassign. */
export const BARBARIAN_CLIENT = 'BarbarianClient';

/** Whether a saved client was a person's, as the file says. */
export const isHumanDescriptor = ({
  kind,
}: Pick<ClientDescriptor, 'kind' | 'module'>): boolean => kind === 'human';

/**
 * The seat a saved client was played from: a person's, with their name, or a computer's with the AI client that
 * served it, by class name, as a seat names one (`seats.ts`). The class is what the save has of the AI package, and a
 * build without it falls back to its default (`Game.load`).
 */
export const seatFromDescriptor = (
  descriptor: Pick<ClientDescriptor, 'kind' | 'module' | 'name'>
): Seat =>
  isHumanDescriptor(descriptor)
    ? cleanSeat({
        kind: 'human',
        ...(descriptor.name === undefined ? {} : { name: descriptor.name }),
      })
    : { kind: 'computer', ai: descriptor.module };

/** A seat as the file has it, with the civilization and leader its player has, by class name, for the page to show. */
export type SavedSeat = {
  playerId: string;
  seat: Seat;
  civilization: string | null;
  leader: string | null;
  // Whether the page may name it (#955): a person's seat, or one every person's seat in the file has met, so that
  //  loading a game spoils no one else in it. With no person's seat, every seat is known. In a game passed between
  //  people (#2128), saved at one's turn: that person's seat, or one they have met.
  known: boolean;
  // Whether the file was saved at this player's turn: in a game passed between people, who it is opened as.
  current: boolean;
};

type Entity = {
  id: string;
  type?: string;
  state?: { [field: string]: unknown };
};

/**
 * The seats a save has, in its players' order: every client but the barbarians', for a player the file still has,
 * with the civilization and leader from the file's entities (a `Player`'s `_civilization` is a reference to its
 * `Civilization`, whose `type` is the class, and whose `_leader` is the same again).
 */
export const savedSeats = (
  file: Pick<SaveGame, 'clients'> & {
    engine?: { plugins?: { [name: string]: unknown } };
    entities: Entity[];
    registries?: {
      players?: string[];
      currentPlayers?: string[];
      interactions?: unknown;
    };
    opensAs?: unknown;
  }
): SavedSeat[] => {
  // A file hand-edited, or not a save at all: nothing listed rather than a throw, and the worker says what it makes
  //  of it (#470).
  const clients = Array.isArray(file.clients) ? file.clients : [],
    entities = new Map<string, Entity>(
      (Array.isArray(file.entities) ? file.entities : [])
        .filter(
          (entity): entity is Entity =>
            typeof entity === 'object' &&
            entity !== null &&
            typeof entity.id === 'string'
        )
        .map((entity) => [entity.id, entity])
    ),
    players = new Set<string>(
      Array.isArray(file.registries?.players) ? file.registries!.players : []
    ),
    referenced = (value: unknown): Entity | null =>
      typeof value === 'object' &&
      value !== null &&
      typeof (value as { $ref?: unknown }).$ref === 'string'
        ? entities.get((value as { $ref: string }).$ref) ?? null
        : null;

  const seated = clients.filter(
      (descriptor) =>
        typeof descriptor === 'object' &&
        descriptor !== null &&
        typeof descriptor.playerId === 'string' &&
        descriptor.module !== BARBARIAN_CLIENT &&
        (players.size === 0 || players.has(descriptor.playerId))
    ),
    people = seated
      .filter((descriptor) => isHumanDescriptor(descriptor))
      .map(({ playerId }) => playerId),
    met = metInFile(file, entities),
    cityStates = cityStatesInFile(entities),
    // Who the file opens as (#2128), which the worker works out the same way.
    current = opensAs(file, people),
    // Whose knowledge says what may be named: theirs alone, in a game passed between people, as the file is theirs
    //  to open.
    readers = current === undefined ? people : [current];

  return seated.map((descriptor): SavedSeat => {
    const player = entities.get(descriptor.playerId),
      civilization = referenced(player?.state?._civilization),
      leader = referenced(civilization?.state?._leader),
      seat = seatFromDescriptor(descriptor);

    return {
      playerId: descriptor.playerId,
      seat:
        seat.kind === 'computer' && cityStates.has(descriptor.playerId)
          ? { ...seat, cityState: true }
          : seat,
      civilization: civilization?.type ?? null,
      leader: leader?.type ?? null,
      known:
        readers.includes(descriptor.playerId) ||
        readers.every((person) =>
          met.has(meetingOf(person, descriptor.playerId))
        ),
      current: descriptor.playerId === current,
    };
  });
};

// That `knower` has met, or learned of, `known`.
const meetingOf = (knower: string, known: string): string =>
  JSON.stringify([knower, known]);

/**
 * Whether a saved interaction is one of the records the rules keep about a pair (`RelationRecord`s), which `hasMet`
 *  doesn't count as meeting: every one named `…Record`, and civ1-diplomacy's `WarCall`.
 */
const isRelationRecord = (type: unknown): boolean =>
  typeof type !== 'string' || type.endsWith('Record') || type === 'WarCall';

/** A `$ref` to a player, as its id. */
const playerIdOf = (player: unknown): string | null =>
  typeof player === 'object' &&
  player !== null &&
  typeof (player as { $ref?: unknown }).$ref === 'string'
    ? (player as { $ref: string }).$ref
    : null;

/** The players the file has as city states (#2299), each by the `CityState` base-city-state keeps for it. */
const cityStatesInFile = (entities: Map<string, Entity>): Set<string> =>
  new Set(
    [...entities.values()]
      .filter(({ type }) => type === 'CityState')
      .map(({ state }) => playerIdOf(state?._player))
      .filter((player): player is string => player !== null)
  );

/**
 * Who the file shows has met, or learned of, whom (#955), as `meetingOf` pairs, as `hasMet` counts them: any
 *  interaction two players are both party to (a contact, a negotiation, a declaration, an embassy), both ways, but the
 *  records the rules keep about a pair (`RelationRecord`s, `isRelationRecord`), which can be kept before they've met;
 *  and a `Sighting` (a city seen, under Civ1's rules), one way, its seer's of the seen, as is a `TemporaryEmbassy`
 *  (a Wonder's embassy with everyone while it's owned, under Civ2's, #2050), its holder's of the host. Not a `Sighting`
 *  in a game played with Civ2's rules (one that has `civ2-wonder`), which keep none now: one there is left over from a
 *  version that did, and loading the game drops it (#2050). Read from the file alone, so it can't see the rest of what
 *  `hasMet` counts (an embassy a rule gives, or a city seen or a Wonder held in a save from before the rules kept a
 *  record of it, until it's been played and saved again): a seat met only that way stays unnamed, which hides too much
 *  rather than too little.
 */
const metInFile = (
  file: {
    engine?: { plugins?: { [name: string]: unknown } };
    registries?: { interactions?: unknown };
  },
  entities: Map<string, Entity>
): Set<string> => {
  const met = new Set<string>(),
    interactions = file.registries?.interactions,
    keepsSightings =
      typeof file.engine?.plugins?.['@civ-clone/civ2-wonder'] !== 'string';

  (Array.isArray(interactions) ? interactions : []).forEach((id) => {
    const interaction = typeof id === 'string' ? entities.get(id) : undefined;

    if (!interaction || isRelationRecord(interaction.type)) {
      return;
    }

    if (interaction.type === 'Sighting') {
      if (!keepsSightings) {
        return;
      }

      const seer = playerIdOf(interaction.state?._seer),
        seen = playerIdOf(interaction.state?._seen);

      if (seer !== null && seen !== null && seer !== seen) {
        met.add(meetingOf(seer, seen));
      }

      return;
    }

    if (interaction.type === 'TemporaryEmbassy') {
      const holder = playerIdOf(interaction.state?._holder),
        host = playerIdOf(interaction.state?._host);

      if (holder !== null && host !== null && holder !== host) {
        met.add(meetingOf(holder, host));
      }

      return;
    }

    const players = interaction.state?._players,
      list = Array.isArray(players)
        ? players
        : Array.isArray((players as { $set?: unknown } | undefined)?.$set)
        ? (players as { $set: unknown[] }).$set
        : [],
      ids = list
        .map(playerIdOf)
        .filter((player): player is string => player !== null);

    ids.forEach((a) =>
      ids.forEach((b) => {
        if (a !== b) {
          met.add(meetingOf(a, b));
        }
      })
    );
  });

  return met;
};

/**
 * Seats reassigned on Load, by player id: only `kind`, `name` and `ai` count, as every player has its civilization, and
 *  where a person's seat is played from in a game hosted for others (`here`, `remote`).
 */
export type SeatChanges = { [playerId: string]: Seat };

export const isSeatChanges = (value: unknown): value is SeatChanges =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value as Record<string, unknown>).every(isSeat);
