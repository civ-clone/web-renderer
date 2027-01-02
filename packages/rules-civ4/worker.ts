import Tile from '@civ-clone/core-world/Tile';
import { contribute } from '@civ-clone/ui-worker-client/contributions';

// Borders, which are part of Civilization IV's own rules: a tile goes again as who holds it changes.
contribute('@civ-clone/ui-rules-civ4', {
  tilesChangedBy: [['territory:changed', (_viewer, tile: Tile) => [tile]]],
});
