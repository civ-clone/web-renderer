import i18next from 'i18next';

// Civilization II's terrain, specials and tile improvements that Civilization has none of (M2a, #1008). Its River is a
//  feature on any land, where Civilization's is a terrain (`translations/civ1-world`).
i18next.addResources('en', 'world', {
  // Terrains
  'Glacier.name': 'Glacier',

  // Terrain Features
  'Feature.Buffalo.name': 'Buffalo',
  'Feature.Fruit.name': 'Fruit',
  'Feature.Furs.name': 'Furs',
  'Feature.Iron.name': 'Iron',
  'Feature.Ivory.name': 'Ivory',
  'Feature.Peat.name': 'Peat',
  'Feature.Pheasant.name': 'Pheasant',
  'Feature.River.name': 'River',
  'Feature.Silk.name': 'Silk',
  'Feature.Spice.name': 'Spice',
  'Feature.Whales.name': 'Whales',
  'Feature.Wheat.name': 'Wheat',
  'Feature.Wine.name': 'Wine',

  // Improvements
  'Improvement.Airbase.name': 'Airbase',
  'Improvement.Farmland.name': 'Farmland',
  'Improvement.Fortress.name': 'Fortress',

  // What a new game can choose about its world (`WorldChoices`), as the game setup offers it: Civilization III's too, as all
  //  of these are loaded whichever rules are picked.
  'WorldChoice.landMass.name': 'Amount of land',
  'WorldChoice.landMass.small': 'Little',
  'WorldChoice.landMass.normal': 'Average',
  'WorldChoice.landMass.large': 'Plenty',
  'WorldChoice.landForm.name': 'Shape of the land',
  'WorldChoice.landForm.archipelago': 'Scattered islands',
  'WorldChoice.landForm.varied': 'A mixture',
  'WorldChoice.landForm.continents': 'Broad continents',
  'WorldChoice.climate.name': 'Rainfall',
  'WorldChoice.climate.dry': 'Dry',
  'WorldChoice.climate.normal': 'Average',
  'WorldChoice.climate.wet': 'Rainy',
  'WorldChoice.temperature.name': 'Temperature',
  'WorldChoice.temperature.cool': 'Cold',
  'WorldChoice.temperature.temperate': 'Mild',
  'WorldChoice.temperature.warm': 'Hot',
  'WorldChoice.worldAge.name': 'Age of the world',
  'WorldChoice.worldAge.young': 'Young',
  'WorldChoice.worldAge.middle': 'Middle-aged',
  'WorldChoice.worldAge.old': 'Old',
});
