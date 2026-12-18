// The page's fixed elements, looked up once in `Renderer.init` before any game exists. Cast without null checks, as
//  they always were: `index.html` has them all. What's inside `gameArea` is the interface's (`gameScreen`).
export interface AppElements {
  notificationArea: HTMLElement;
  mainMenuElement: HTMLElement;
  gameArea: HTMLElement;
}

export const appElements = (): AppElements => ({
  notificationArea: document.getElementById('notification') as HTMLElement,
  mainMenuElement: document.getElementById('mainmenu') as HTMLElement,
  gameArea: document.getElementById('game') as HTMLElement,
});

export default appElements;
