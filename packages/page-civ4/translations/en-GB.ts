import i18next from 'i18next';

// Where en-GB has it otherwise than `en.ts`.
i18next.addResources('en-GB', 'city', {
  'Improvement.Theatre.name': 'Theatre',
});

i18next.addResources('en-GB', 'science', {
  'FiberOptics.name': 'Fibre Optics',
});

i18next.addResources('en-GB', 'wonder', {
  'AluminumCo.name': 'Aluminium Co.',
  'CivilizedJewelersInc.name': 'Civilised Jewellers, Inc.',
});

i18next.addResources('en-GB', 'default', {
  'Civics.kind.Labor': 'Labour',
  'Civics.name.Decentralization': 'Decentralisation',
  'Civics.name.OrganizedReligion': 'Organised Religion',
  'Civics.effect.civicPercentAnger':
    'People of civilisations without it are unhappy',
  'Civics.effect.noForeignTrade': 'No trade routes with other civilisations',
});

i18next.addResources('en-GB', 'notification', {
  'Unit.nuclear-attack.unmet.body':
    'Nuclear weapons have been used by a civilisation we have never met!',
  'Unit.nuclear-stopped.sdi.unmet.body':
    'A nuclear attack by a civilisation we have never met was stopped by SDI.',
  'Civ4.project-completed.unmet.body':
    'A civilisation we have never met has completed $t(city:Improvement.{{project}}.name).',
  'Civ4.spaceship-launched.unmet.body_one':
    'The spaceship of a civilisation we have never met is due at Alpha Centauri in {{count, number}} turn, in {{year, number(useGrouping: false)}}.',
  'Civ4.spaceship-launched.unmet.body_other':
    'The spaceship of a civilisation we have never met is due at Alpha Centauri in {{count, number}} turns, in {{year, number(useGrouping: false)}}.',
  'Civ4.spaceship-lost.unmet.body':
    'The spaceship of a civilisation we have never met will not reach Alpha Centauri.',
});
