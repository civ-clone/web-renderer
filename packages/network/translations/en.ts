// The network package's own text (#162): a game played from more than one page, which isn't offered yet.
import i18next from 'i18next';

i18next.addResources('en', 'default', {
  'Network.connecting': 'Found the host. Connecting…',
  'Network.finding': 'Looking for the host…',
  'Network.waiting': 'Connected. Waiting for the host to start the game…',
  'Network.lost':
    'The connection to the host has gone and couldn’t be made again. Load the page again to try once more.',
  'Network.noCarry':
    'The new art needs the page to be loaded again. The game is in the host’s page, so load this one when you’re ready and you join it again as it is.',
  // The host has gone, and this player holds a copy of the game (#2128).
  'Network.Lost.body':
    'The connection to the host has gone and couldn’t be made again. You have your own copy of the game, as it was at the start of turn {{turn, number}}.',
  'Network.Lost.body.looking':
    'The connection to the host has gone, and they haven’t been found again yet. You have your own copy of the game, as it was at the start of turn {{turn, number}}.',
  'Network.Lost.carryOn': 'Carry on from my copy',
  'Network.Lost.download': 'Download my copy',
  'Network.Lost.name': 'My copy, turn {{turn, number}}',
  'Network.Lost.next':
    'Carrying on opens it here as your own game: you can pass it on as a file, or host it for the others to join. If the host still has the game, agree with them which copy goes on. Or load this page again to look for the host once more.',
  'Network.Lost.next.looking':
    'This page is still looking for the host, and the game goes on if they are found. Or carry on from your copy now: it opens here as your own game, which you can pass on as a file or host for the others to join. If the host still has the game, agree with them which copy goes on.',
  'Network.Lost.title': 'The host has gone',
  'Network.noCopy':
    'The host hasn’t sent you the game to keep a copy of, so there is nothing to save yet.',
  'Network.noArt':
    'The art this game’s map is drawn with couldn’t be loaded, so you have left the game. Load the page again to try once more.',
  'Network.Host.about':
    'Send this link to the players you want in your game, then start it. Whoever has joined when the game starts plays in a computer player’s place. To carry on a saved game with them, close this, then Continue or Load game: you say which seat is whose as it loads.',
  'Network.Host.copy': 'Copy',
  'Network.Host.failed':
    'A game for other players couldn’t be opened just now, so there is no link to send. Choose Multiplayer again to try once more.',
  'Network.Host.joined_zero': 'Nobody has joined yet.',
  'Network.Host.joined_one': '{{count, number}} player has joined.',
  'Network.Host.joined_other': '{{count, number}} players have joined.',
  'Network.Host.limits':
    'This is an early test. The game is in your browser, so the others play for as long as this page is open. Each of them keeps a copy of it, and the game waits for anyone whose connection goes.',
  'Network.Host.link': 'The link to your game',
  'Network.Host.name': 'Your name',
  'Network.Host.named': '{{name}} (player {{number, number}})',
  'Network.Host.name-needed': 'Type your name to get the link.',
  'Network.Host.name-taken':
    'Somebody who has joined is called that too. Type another name to start.',
  'Network.Host.opening': 'Opening a game for others to join…',
  'Network.Host.start': 'Start game',
  'Network.Host.title': 'A game with other players',
  'Network.Host.unnamed': 'Player {{number, number}}',
  'Network.Host.who': 'Who has joined',
  'Network.Join.about':
    'What are you called? The host sees this beside your seat.',
  'Network.Join.join': 'Join',
  'Network.Join.name': 'Your name',
  'Network.Join.taken':
    'Somebody in this game is already called {{name}}. What else are you called?',
  'Network.Join.title': 'Join a game',
  // A link that is pasted, rather than opened.
  'Network.Link.about':
    'Paste the whole link you were sent. This page then goes to that game, in the host’s browser or on a server.',
  'Network.Link.join': 'Join',
  'Network.Link.link': 'The link',
  'Network.Link.title': 'Join with a link',
  'Network.Link.wrong':
    'That isn’t a link to a game. Copy the whole of it, with everything after the #.',
  // Making a game on a server (#165): which one, its key, what it said, and the link.
  'Network.Make.server.title': 'Make a game on a server',
  'Network.Make.server.about':
    'Anybody can run a server for games. Type the address of the one to use, and this page goes there to set the game up.',
  'Network.Make.server.address': 'The server’s address',
  'Network.Make.server.go': 'Go to the server',
  'Network.Make.server.wrong':
    'That isn’t the address of a server. It looks like play.example.com, and has to be https.',
  'Network.Make.key.title': 'Make a game on this server',
  'Network.Make.key.about':
    'Making a game on {{server}} takes its key, which whoever runs it has. This browser remembers it for next time.',
  'Network.Make.key.key': 'The server’s key',
  'Network.Make.key.next': 'Set up the game',
  'Network.Make.not.title': 'The game wasn’t made',
  'Network.Make.not.key': 'That isn’t this server’s key.',
  'Network.Make.not.tries':
    'The server isn’t taking any more tries from here for now. Try again in ten minutes.',
  'Network.Make.not.closed':
    'Games can’t be made from this page. Either there is no server here, or whoever runs it hasn’t allowed it.',
  'Network.Make.not.elsewhere':
    'This server goes by another address, and makes games only there: {{address}}',
  'Network.Make.not.busy':
    'The server has no room for another game just now. Try again in a while.',
  'Network.Make.not.unreachable':
    'The server didn’t answer. Check your connection and try again.',
  'Network.Make.not.failed': 'Something went wrong on the server. Try again.',
  'Network.Make.not.wrong':
    'The server can’t make that game. Change something in it and try again.',
  'Network.Make.not.nobody':
    'A game on a server needs at least one player who isn’t the computer.',
  'Network.Make.made.title': 'Your game is ready',
  'Network.Make.made.about':
    'Send this link to everybody who is playing, and open it yourself. The game starts once everybody has joined.',
  'Network.Make.made.keep':
    'Keep the link: it is the way back to the game, in the same browser each time.',
  'Network.Make.made.join': 'Join the game',
  // A game on a server (#165), and why the server let this page go.
  'Network.Server.broken':
    'This game has stopped working on the server, so it can’t be played for now.',
  'Network.Server.busy':
    'The server is playing as many games as it has room for. Load the page again in a while to try once more.',
  'Network.Server.elsewhere':
    'You have opened this game somewhere else, so this page has left it. Load the page again to play here instead.',
  'Network.Server.full': 'Everybody this game is for has already joined it.',
  'Network.Server.gathering':
    'Connected. The game starts once everybody has joined and chosen who to play as…',
  'Network.Server.idle':
    'Nobody has done anything for a while, so the server has saved the game and put it away. Load the page again to carry on.',
  'Network.Server.kept':
    'The server keeps this game, and saves it as it goes: open the same link again to carry on.',
  // New art was chosen that needs a new page.
  'Network.Server.noCarry':
    'The new art needs the page to be loaded again. The server keeps the game, so load it when you’re ready and you’re back in your seat.',
  'Network.Server.no-room':
    'There is no game at this link. It may have been put away for good after a long time.',
  'Network.Server.out':
    'Your civilization has been destroyed, so you have no more turns in this game.',
  'Network.Server.version':
    'This page and the server have different versions of the game. Load the page again, and if that doesn’t help, the server needs updating.',
  'Network.settingUp': 'The host is setting the game up…',
  'Network.Host.unreachable':
    'Nowhere to meet new players can be reached just now, so nobody new can join.',
  'Network.Host.unsteady_one':
    '{{count, number}} of them has an unsteady connection.',
  'Network.Host.unsteady_other':
    '{{count, number}} of them have an unsteady connection.',
});
