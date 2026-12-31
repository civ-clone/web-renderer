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
  'Civ3.colony.unmet.body':
    'The borders of a civilisation we haven’t met have reached one of our colonies, and it is lost.',
  'GameOver.culture.body_unknown':
    'A civilisation you never met has won by culture, in {{year}}.',
  'GameOver.domination.body_unknown':
    'A civilisation you never met holds two thirds of the world, and wins by domination in {{year}}.',
});
