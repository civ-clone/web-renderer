import i18next from 'i18next';

// Where en-GB has it otherwise than `en.ts`.
i18next.addResources('en-GB', 'unit', {
  'ModernArmor.name': 'Modern Armour',
});

i18next.addResources('en-GB', 'science', {
  'IntegratedDefense.name': 'Integrated Defence',
  'MotorizedTransportation.name': 'Motorised Transportation',
  'SyntheticFibers.name': 'Synthetic Fibres',
});

i18next.addResources('en-GB', 'city', {
  'Improvement.CivilDefence.name': 'Civil Defence',
});

i18next.addResources('en-GB', 'wonder', {
  'ApolloProgramme.name': 'Apollo Programme',
  'StrategicMissileDefence.name': 'Strategic Missile Defence',
});

i18next.addResources('en-GB', 'world', {
  'Feature.Aluminium.name': 'Aluminium',
});

i18next.addResources('en-GB', 'default', {
  'Civilopedia.text.UpgradeUnit_civ3':
    'A unit with moves left can be upgraded in a city of yours that has the building for its kind: a Barracks for land units, a Harbour for ships, an Airport for aircraft. It becomes the best of its line that the city could build, for 3 gold for each shield between the two, or half that for whoever has Leonardo’s Workshop. An Elite unit becomes a Veteran one.',
  'GameOver.culture.body_unknown':
    'A civilisation you never met has won by culture, in {{year}}.',
  'GameOver.domination.body_unknown':
    'A civilisation you never met holds two thirds of the world, and wins by domination in {{year}}.',
});

i18next.addResources('en-GB', 'notification', {
  'Civ3.colony.unmet.body':
    'The borders of a civilisation we haven’t met have reached one of our colonies, and it is lost.',
  'Unit.nuclear-stopped.missile-defence.body':
    'A nuclear attack by the $t(Generic.civilization-name.plural, { "civilization": "{{player.civilization._}}", "ns": "default" }) was stopped by the Strategic Missile Defence.',
  'Unit.nuclear-stopped.missile-defence.ours.body':
    'Our {{unit, unitName}} was stopped by the Strategic Missile Defence and lost.',
});
