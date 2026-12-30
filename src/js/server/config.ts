import { join, resolve } from 'path';
import { totalmem } from 'os';

const number = (name: string, otherwise: number, least: number = 0): number => {
  const value = process.env[name];

  if (value === undefined || value === '') {
    return otherwise;
  }

  const read = Number(value);

  if (!Number.isFinite(read) || read < least) {
    throw new TypeError(
      `${name} must be a number, ${least} or more, not '${value}'.`
    );
  }

  return read;
};

export type Config = {
  host: string;
  port: number;
  /** Where the rooms and their saves are kept. */
  data: string;
  /** The folder with the page this server serves: the build it was made with. */
  page: string;
  /** This server's address as players have it, `https://…`, which the links it makes are to. */
  address: string;
  /** What whoever makes a room has to show. */
  createKey: string;
  /** Other sites whose pages may join, as origins: this server's own always may. */
  origins: string[];
  /** The engine's own memory for a game, in MB: a process takes about twice it while it saves. */
  heap: number;
  /** The most games being played at once. */
  games: number;
  /** The most rooms kept, played or not. */
  rooms: number;
  /** The most connections from one address, and whether to believe what is in front of the server about whose. */
  perAddress: number;
  /** The most connections altogether. */
  connections: number;
  proxied: boolean;
  /** How long each wait is, in ms. */
  emptyFor: number;
  idleFor: number;
  stuckFor: number;
  forgetAfter: number;
};

const MINUTE = 60 * 1000,
  DAY = 24 * 60 * MINUTE;

/** The settings, from the environment, on a machine with `memory` bytes. */
export const config = (memory: number = totalmem()): Config => {
  const heap = number('GAME_HEAP_MB', 256, 64),
    port = number('PORT', 8090);

  return {
    host: process.env.HOST ?? '127.0.0.1',
    port,
    data: resolve(process.env.DATA_DIR ?? 'server-data'),
    page: resolve(process.env.PAGE_DIR ?? join(__dirname, '..', '..')),
    address: (process.env.ADDRESS ?? `http://localhost:${port}`).replace(
      /\/+$/,
      ''
    ),
    createKey: process.env.CREATE_KEY ?? '',
    origins: (process.env.ORIGINS ?? '').split(',').filter(Boolean),
    heap,
    // Three quarters of the machine, at what a late game's process takes.
    games: number(
      'MAX_GAMES',
      Math.max(1, Math.floor((memory / 1048576) * (0.75 / (heap * 2))))
    ),
    rooms: number('MAX_ROOMS', 200),
    perAddress: number('MAX_PER_ADDRESS', 12),
    connections: number('MAX_CONNECTIONS', 500),
    proxied: process.env.PROXIED === '1',
    emptyFor: number('EMPTY_MINUTES', 2) * MINUTE,
    idleFor: number('IDLE_MINUTES', 45) * MINUTE,
    stuckFor: number('STUCK_SECONDS', 120) * 1000,
    forgetAfter: number('FORGET_DAYS', 90) * DAY,
  };
};

export default config;
