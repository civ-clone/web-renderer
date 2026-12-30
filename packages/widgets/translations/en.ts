// The widgets package's own text (#825).
import i18next from 'i18next';

i18next.addResources('en', 'default', {
  // What a list of things to do says of each to a screen reader, whose sight of the tick is this.
  'CheckList.done': 'Done',
  'CheckList.locked': 'Locked',
  'CheckList.to-do': 'To do',
  'Generic.cancel': 'Cancel',
  'Generic.close': 'Close',
  // The padlock by each rate (#1058): its name for a screen reader, and its tooltip.
  'LockedSlider.lock-rate': 'Lock {{- label}}',
  'LockedSlider.lock-title':
    'Lock this rate: it stays where it is while you move the others.',
  // A rate's maximum under the government (Civ2's), beside its name.
  'LockedSlider.max': '(at most {{max}}%)',
  'ReportTable.total': 'Total',
  'SelectionWindow.default-body': 'Please choose one of the following:',
  'Window.maximize': 'Maximize',
  'Window.minimize': 'Minimize',
  'Window.close': '$t(Generic.close)',
  'Window.Eyebrow.city': 'City',
  'Window.Eyebrow.diplomacy': 'Diplomacy',
  'Window.Eyebrow.government': 'Government',
  'Window.Eyebrow.production': 'Production',
  'Window.Eyebrow.reference': 'Reference',
  'Window.Eyebrow.reference_key': 'Reference · {{- key}}',
  'Window.Eyebrow.report': 'Report',
  'Window.Eyebrow.report_key': 'Report · {{key}}',
  'Window.Eyebrow.science': 'Science',
  'Window.Eyebrow.units': 'Units',
  'Window.filter': 'Filter',
  'Window.filter-empty': 'Nothing matches.',
  'Window.filter-placeholder': 'Filter (press /)',
  'LeaveGuard.body':
    'Leaving this page will end the game in progress. Any unsaved progress will be lost.',
  'LeaveGuard.title': 'Leave the game?',
});
