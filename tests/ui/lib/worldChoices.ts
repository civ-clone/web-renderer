// The choices rules with a generator of their own offer about the world, as the worker sends them: made up, so that the
//  setup is shown to know nothing of any game's.
export const madeUpChoices = [
  {
    key: 'seas',
    values: [
      { key: 'shallow', value: -1 },
      { key: 'deep', value: 1 },
    ],
  },
  {
    key: 'wind',
    values: [
      { key: 'calm', value: 0 },
      { key: 'wild', value: 'gale' },
    ],
  },
];

/** What a setup's Advanced section holds: each control's name and value, a held one marked. */
export const advancedControls = (root: Element): string[] =>
  Array.from(
    root.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      '.advanced input, .advanced select, .ui-game-setup-advanced input, .ui-game-setup-advanced select'
    )
  ).map(
    (control) =>
      `${control.name}=${control.value}${
        control.disabled || control.getAttribute('aria-disabled') === 'true'
          ? ' (held)'
          : ''
      }`
  );
