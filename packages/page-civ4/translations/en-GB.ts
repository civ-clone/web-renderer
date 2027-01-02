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
