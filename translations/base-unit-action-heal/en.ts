import i18next from 'i18next';

// The Heal order (base-unit-action-heal, docs/promotions-plan.md §7), in any game that has it: it holds a damaged unit
//  where it is until it has healed, busy `Healing` as a sleeping unit is busy `Sleeping`.
i18next.addResources('en', 'unit', {
  'Action.HealUnit.name': 'Heal',
  'Action.HealUnit.icon': 'H',
  'Busy.Healing.name': 'Healing',
  'Busy.Healing.icon': 'H',
});
