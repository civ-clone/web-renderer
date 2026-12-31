import civ3 from './civ3.json';
import civ3Asked from '@civ-clone/ui-client/lib/civ3';
import civ3Import from './lib/civ3Import';
import { registerPackImport } from '@civ-clone/ui-assets/lib/packImports';
import { registerTileset } from '@civ-clone/ui-assets/lib/tilesets';
import validateDescriptor from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';

// Civilization III's art pack (#2548): the tileset an isometric map is drawn with once the player has imported its
//  sprites from their own copy, and that import. Not offered yet, so both are there only where the page's address asks
//  for Civilization III (`?civ3=1`). The page loads this after Civ1's, the interface's pack.
if (civ3Asked()) {
  registerTileset(validateDescriptor(civ3), { metadata: true });
  registerPackImport(civ3Import);
}
