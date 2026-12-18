// The screen the interface in use lays out (`gameScreen`), started with stand-ins for what a suite doesn't give it.
import gameScreen, {
  GameScreen,
  GameScreenDeps,
} from '@civ-clone/ui-hud/components/gameScreen';

export const startScreen = (
  host: HTMLElement,
  deps: Partial<GameScreenDeps> = {}
): GameScreen => {
  const screen = gameScreen.current()(host);

  screen.start({
    player: () => ({ actions: [], cities: [] } as any),
    cities: () => [],
    portal: {} as any,
    transport: { send: () => {}, receive: () => () => {} } as any,
    centreActiveUnit: () => {},
    dismiss: () => {},
    setActiveUnit: () => {},
    unitAction: () => {},
    gameMenu: () => ({
      game: [],
      reports: [],
      reference: [],
      cheats: [],
      end: [],
    }),
    ...deps,
  });

  return screen;
};

export default startScreen;
