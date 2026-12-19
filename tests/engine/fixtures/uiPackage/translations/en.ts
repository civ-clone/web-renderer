// The test-only UI package's text (#1823), in its own namespace: its labels name it, as `fixtureUiPackage:faith`.
import i18next from 'i18next';

i18next.addResources('en', 'fixtureUiPackage', {
  faith: 'Faith',
  shrines: 'Shrines & <b>altars</b>',
});
