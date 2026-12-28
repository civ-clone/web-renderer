// What the page's menus know of a game hosted for other people (#162), which the network package's code says once
//  it is fetched: nothing of that code is in the page's own script, and the menus don't depend on it.

export type Hosting = {
  /** Who is connected, as the host's page names them, in the order they came. */
  guests(): string[];
  /** What the one connected as `guest` typed as their name, or nothing where they gave none. Only ever a label. */
  name(guest: string): string;
  /** Tells them the host is setting a game up, and that it has yet to start one after all. */
  settingUp(): void;
  waiting(): void;
};

let current: Hosting | null = null;

/** Says what is hosted here, or that nothing is. */
export const setHosting = (hosting: Hosting | null): void => {
  current = hosting;
};

/** What is hosted here, if anything is. */
export const hosting = (): Hosting | null => current;

export default hosting;
