// The network package's own text (#162): a game played from more than one page, which isn't offered yet.
import i18next from 'i18next';

i18next.addResources('en', 'default', {
  'Network.connecting': 'Found the host. Connecting…',
  'Network.finding': 'Looking for the host…',
  'Network.waiting': 'Connected. Waiting for the host to start the game…',
  'Network.lost':
    'The connection to the host has gone and couldn’t be made again. Load the page again to try once more.',
  'Network.noCarry':
    'a game played in somebody else’s page is theirs to carry over. Load the page again to join it as it is',
  'Network.noCopy':
    'The host hasn’t sent you the game to keep a copy of, so there is nothing to save yet.',
  'Network.noArt':
    'The art this game’s map is drawn with couldn’t be loaded, so you have left the game. Load the page again to try once more.',
  'Network.Host.about':
    'Send this link to the players you want in your game, then start it. Whoever has joined when the game starts plays in a computer player’s place. To carry on a saved game with them, close this, then Continue or Load game: you say which seat is whose as it loads.',
  'Network.Host.copy': 'Copy',
  'Network.Host.failed':
    'A game for other players couldn’t be opened just now, so there is no link to send. Load the page again to try once more.',
  'Network.Host.joined_zero': 'Nobody has joined yet.',
  'Network.Host.joined_one': '{{count, number}} player has joined.',
  'Network.Host.joined_other': '{{count, number}} players have joined.',
  'Network.Host.limits':
    'This is an early test. The game is in your browser, so the others play for as long as this page is open, and the computer plays for anyone whose connection goes.',
  'Network.Host.link': 'The link to your game',
  'Network.Host.name': 'Your name',
  'Network.Host.named': '{{name}} (player {{number, number}})',
  'Network.Host.name-needed': 'Type your name to get the link.',
  'Network.Host.start': 'Start game',
  'Network.Host.title': 'A game with other players',
  'Network.Host.unnamed': 'Player {{number, number}}',
  'Network.Host.who': 'Who has joined',
  'Network.Join.about':
    'What are you called? The host sees this beside your seat.',
  'Network.Join.join': 'Join',
  'Network.Join.name': 'Your name',
  'Network.Join.title': 'Join a game',
  'Network.Menu.invite': 'Play with others',
  'Network.Menu.key.invite': 'W',
  'Network.settingUp': 'The host is setting the game up…',
  'Network.Host.unreachable':
    'Nowhere to meet new players can be reached just now, so nobody new can join.',
  'Network.Host.unsteady_one':
    '{{count, number}} of them has an unsteady connection.',
  'Network.Host.unsteady_other':
    '{{count, number}} of them have an unsteady connection.',
});
