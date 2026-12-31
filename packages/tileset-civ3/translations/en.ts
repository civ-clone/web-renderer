// The Civ3 tileset package's own text (#2548): what its import window says of Civilization III's files.
import i18next from 'i18next';

i18next.addResources('en', 'default', {
  // The game its files come from, as the library says the set comes from the player's copy of it (#1063).
  'TilesetCiv3.game': 'Civilization III',
  'TilesetCiv3.import':
    'Choose the folder Civilization III is installed in, to draw the isometric map with its art. Your browser may call that uploading, but its pictures are only stored in this browser and go nowhere else.',
  'TilesetCiv3.missing':
    'That folder doesn’t have all of Civilization III’s ground in it. Missing: {{files, list}}.',
  'TilesetCiv3.unreadable':
    '{{file}} can’t be read, so nothing was imported. Check that it is the file that came with the game, and try again.',
  'TilesetCiv3.drawing':
    'Drawing pictures: {{done, number}} of {{total, number}}…',
  'TilesetCiv3.reading': 'Reading {{file}}…',
});
