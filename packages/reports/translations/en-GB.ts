// The reports package's own text, as en-GB has it where it differs from en (#825).
import i18next from 'i18next';

i18next.addResources('en-GB', 'default', {
  'Civilopedia.section.advance': 'Civilisation Advances',
  'Civilopedia.effect.scope.world': 'for every civilisation',
  'Civilopedia.effect.embassy_with_all':
    'Gives you an embassy with every civilisation',
  'Civilopedia.effect.first_discovery_advances_one':
    'The first civilisation to discover it gets {{count}} free advance',
  'Civilopedia.effect.first_discovery_advances_other':
    'The first civilisation to discover it gets {{count}} free advances',
  'Civilopedia.effect.shared_advances_one':
    'Gives you any advance that {{count}} other civilisation knows',
  'Civilopedia.effect.shared_advances_other':
    'Gives you any advance that {{count}} other civilisations know',
  'Civilopedia.effect.defence_multiplier':
    'Defence of the units in the city ×{{value}}',
  'Civilopedia.effect.defence_bonus':
    'Units defending here: defence ×{{value}}',
  'Civilopedia.effect.square_defence_multiplier':
    'Defence ×{{value}} for {{unit}} here, outside a city, in place of being fortified',
  'Civilopedia.effect.lost_on_capture_founder':
    'Lost when the city is captured, unless by the civilisation that founded it',
  'Civilopedia.effect.lost_on_capture_founder_other':
    'Lost {{percent}}% of the time when the city is conquered, unless by the civilisation that founded it',
  'Civilopedia.effect.reputation_recovers':
    'Every civilisation’s reputation recovers halfway when it’s built, to {{value}} at worst',
  'Civilopedia.kind.advance': 'Civilisation Advance',
  'Civilopedia.stats':
    'Attack: {{attack, number}} · Defence: {{defense, number}} · Moves: {{movement, number}}',
  'Civilopedia.world.requires': '{{line}}, built by any civilisation',
  'Civilopedia.world.obsoletedBy': '{{line}}, once any civilisation has it',
  'Civilopedia.world.other': '{{line}}, for any civilisation',
  'CivilizationScoreReport.title': 'Civilisation Score',
  'GameOver.score': 'Civilisation Score: {{score, number}}',
  'HallOfFame.column.civilization': 'Civilisation',
  'IntelligenceReport.empty': 'We have not met any other civilisations yet.',
  'IntelligenceReport.no-foreign-affairs':
    'No contact with other civilisations.',
  'IntelligenceReport.trait.Civilized': 'Civilised',
});
