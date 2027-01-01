// The client package's own text, as en-GB has it where it differs from en (#825).
import i18next from 'i18next';

i18next.addResources('en-GB', 'default', {
  'ChooseFromList.choose-civilization.title': 'Choose your civilisation',
  'Negotiation.group.favour': 'Ask a favour…',
  'CustomizeWorld.title': 'Customise world',
  'NewGameWindow.civilizations_one': '1 civilisation',
  'NewGameWindow.civilizations_other': '{{count}} civilisations',
  'ChoiceWindow.ChooseFromList.choose-civilization.random':
    'Play as a random civilisation',
  'GameMenu.retire-confirm':
    'Retiring ends the game now, and you see your Civilisation Score. You can keep playing afterwards, but nothing more is scored.',
  'City.tile.held-by-unmet':
    'inside the borders of a civilisation you haven’t met',
  'Civilopedia.text.Palace':
    'A civilisation has only one Palace: building it in another city moves it there.',
  'GameMenu.civilization-score': 'Civilisation Score',
  'GameOver.destroyed.title': 'Your civilisation is destroyed',
  'GameOver.rating':
    'Sire, your Civilisation Rating of {{rating}}% exceeds even that of {{famousLeader}}!',
  'GameOver.rating_none': 'Sire, your Civilisation Rating is {{rating}}%.',
  'GameOver.rating_title':
    'Sire, your Civilisation Rating of {{rating}}% ranks you alongside {{title}}.',
  'GameOver.spaceship.body_unknown':
    'A civilisation we have never met has reached Alpha Centauri first. The stars will have to wait for the {{nation}}.',
  'Actions.Revolution.body':
    'Overthrow your government? Your civilisation will fall into Anarchy for a few turns before you can choose a new one.',
  'Actions.Revolution.active-turns_one':
    'Overthrow your government? As you have the {{wonder}}, your civilisation will be in Anarchy for only {{count}} turn before you can choose a new one.',
  'Actions.Revolution.active-turns_other':
    'Overthrow your government? As you have the {{wonder}}, your civilisation will be in Anarchy for only {{count}} turns before you can choose a new one.',
  'Senate.overruled': 'Overruled by the Senate. Action cancelled.',
  'Diplomat.plant-device.may-be-found':
    'If the world finds out who planted it, every civilisation in contact with us will declare war on us.',
});
