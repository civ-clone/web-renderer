// The grid a game's map is on, read from the game as it arrives and before it is rebuilt (#162): a player somewhere
//  else learns it from the game itself, and the art the map is drawn with has to be ready before the game is drawn.

type Ref = { '#ref': string };

const isRef = (value: unknown): value is Ref =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Ref)['#ref'] === 'string';

export const topologyOf = (gameData: unknown): string => {
  const { hierarchy, objects } = (gameData ?? {}) as {
      hierarchy?: unknown;
      objects?: { [id: string]: unknown };
    },
    resolve = (value: unknown): any =>
      isRef(value) ? objects?.[value['#ref']] : value,
    topologyId = resolve(
      resolve(resolve(hierarchy)?.player)?.world
    )?.topologyId;

  return typeof topologyId === 'string' ? topologyId : 'square';
};

export default topologyOf;
