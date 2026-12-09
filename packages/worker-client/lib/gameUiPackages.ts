// The UI packages the game in this worker has (#1823), as its plugins were chosen (`Composition.ui`): sent with the
//  game's data, so the page starts their page parts. A worker plays one composition, so there is one list.
let names: string[] = [];

export const setGameUiPackages = (packages: string[]): void => {
  names = [...packages];
};

export const gameUiPackages = (): string[] => [...names];
