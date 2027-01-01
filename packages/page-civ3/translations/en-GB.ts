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
  'Improvement.ApolloProgramme.name': 'Apollo Programme',
  'Improvement.CivilDefence.name': 'Civil Defence',
  'Improvement.StrategicMissileDefence.name': 'Strategic Missile Defence',
});

i18next.addResources('en-GB', 'wonder', {
  'ApolloProgramme.name': 'Apollo Programme',
  'StrategicMissileDefence.name': 'Strategic Missile Defence',
});

i18next.addResources('en-GB', 'world', {
  'Feature.Aluminium.name': 'Aluminium',
});

i18next.addResources('en-GB', 'default', {
  'Actions.Mobilise.title': 'Mobilise for war',
  'Actions.Mobilise.body':
    'Turn everything to making war? While a city builds a unit that fights, each tile it works that makes shields makes one more. But our cities can start only units and military buildings, and make half the culture. It lasts until we end a war with a peace, or an enemy of ours is destroyed. Mobilise?',
  'Actions.Mobilise.confirm': 'Mobilise',
  'Agents.civilization': 'Civilisation',
  'Resources.about':
    'Each source our capital is joined to, by road, Harbour or Airport, supplies every city joined to it. One is enough to build with.',
  'City.people.raze-body':
    'The city will be gone for good, and any Wonders in it with it. Half its people, rounded down, become captured Workers, and every civilisation that knows us will think less of us. It can be razed only on the turn it was taken. Raze it?',
  'Civilopedia.text.UpgradeUnit_civ3':
    'A unit with moves left can be upgraded in a city of yours that has the building for its kind: a Barracks for land units, a Harbour for ships, an Airport for aircraft. It becomes the best of its line that the city could build, for 3 gold for each shield between the two, or half that for whoever has Leonardo’s Workshop. An Elite unit becomes a Veteran one.',
  'GameOver.culture.body_unknown':
    'A civilisation you never met has won by culture, in {{year}}.',
  'GameOver.domination.body_unknown':
    'A civilisation you never met holds two thirds of the world, and wins by domination in {{year}}.',
});

i18next.addResources('en-GB', 'notification', {
  'Civ3.demobilised.title': 'Mobilisation over',
  'Civ3.demobilised.body':
    'We are mobilised for war no longer. Our cities can build anything again.',
  'Civ3.colony.unmet.body':
    'The borders of a civilisation we haven’t met have reached one of our colonies, and it is lost.',
  'Unit.nuclear-stopped.missile-defence.body':
    'A nuclear attack by the $t(Generic.civilization-name.plural, { "civilization": "{{player.civilization._}}", "ns": "default" }) was stopped by the Strategic Missile Defence.',
  'Unit.nuclear-stopped.missile-defence.ours.body':
    'Our {{unit, unitName}} was stopped by the Strategic Missile Defence and lost.',
});
