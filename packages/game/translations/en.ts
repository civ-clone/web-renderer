// The game package's own text (#825).
import i18next from 'i18next';
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

i18next.addResources('en', 'default', {
  // Choosing a square on the map for a long-range order, such as a paradrop (M2b).
  'DistantOrder.square.title': 'Choose a square',
  'GameMenu.cheat.enabled': 'Cheat mode enabled',
  'JoinCity.too-large.body':
    '{{- city}} is too large for {{- settlers}} to join. Only cities smaller than size {{size}} can be joined.',
  'JoinCity.too-large.title': 'City too large',
  // What the loading bar says is being waited for (#1715).
  'Loading.art': 'Fetching the artwork…',
  'Loading.imported': 'Putting what you imported to use…',
  'Loading.loading': 'Loading…',
  'Loading.map-3d': 'Fetching the 3D map…',
  'Loading.saved-game': 'Loading the saved game…',
  // The 3D map, chosen in Options (Map), which this browser can't draw, couldn't be fetched, or couldn't be made on the
  //  map's canvas: the game is drawn in 2D instead.
  // Said once, in the first game on the 3D map, where it timed itself and found it slow: it now draws less. The
  //  levels are named as Options names them (`GameOptions.quality-choice`), and the option as it does.
  'Map3D.detail-lowered_low':
    'The 3D map was drawing slowly here, so its detail is now Low. You can change "Detail on the 3D map" in Options.',
  'Map3D.detail-lowered_medium':
    'The 3D map was drawing slowly here, so its detail is now Medium. You can change "Detail on the 3D map" in Options.',
  'Map3D.detail-lowered-title': 'Detail on the 3D map',
  'Map3D.fell-back-title': 'The map is 2D',
  'Map3D.no-webgl2':
    "This browser can't draw the 3D map, which needs WebGL 2, so the map is 2D.",
  'Map3D.not-loaded': "The 3D map couldn't be loaded, so the map is 2D.",
  'Map3D.not-started':
    "The 3D map couldn't be drawn in this browser, so the map is 2D.",
  'Meeting.title': 'Meeting with {{- leader}}',
  // The talks' lines, each with who said it, and the button that says the player's one answer (#751).
  'Negotiation.continue': 'Continue',
  'Negotiation.speaker': '{{- speaker}}:',
  'Observer.watching': 'Watching: the computer players are taking their turns…',
  // The turn has come of a person who plays at a page of their own (#2128): the game is theirs to be sent, as a file.
  'PassOn.body':
    'If they play somewhere else, download the game and send them the file. They open it with Load Game, play their turn, and pass it on in the same way. If they are here with you, they can take their turn at this page.',
  'PassOn.agree': 'Agree that the computer plays for them',
  'PassOn.computer': 'Let the computer play for them',
  // With more than two people in the game, it takes more than half of the others.
  'PassOn.vote': 'Ask for the computer to play for them',
  'PassOn.votes':
    'It has been asked that the computer play for them until they are back. Agreed so far: {{agreed, number}} of the {{needed, number}} it takes. The others can agree from their own pages, or when they open the game at theirs.',
  'PassOn.votes.none':
    'If they have stopped playing, the computer can play for them until they are back, once {{needed, number}} of the other players agree.',
  // Asked of a player at a page of their own, once somebody has asked for it.
  'PlayFor.agree': 'Agree',
  'PlayFor.body':
    'Another player has asked for the computer to play for them until they are back. Agreed so far: {{agreed, number}} of the {{needed, number}} it takes.',
  // Nobody has asked yet: of a guest whose connection has gone, any of the others can.
  'PlayFor.ask': 'Ask for the computer to play',
  // Theirs is the only say.
  'PlayFor.body.alone':
    'If they have stopped playing, the computer can play for them until they are back.',
  'PlayFor.body.none':
    'If they have stopped playing, the computer can play for them until they are back, once {{needed, number}} of the other players agree. You can ask for that.',
  'PlayFor.not-now': 'Not now',
  'PlayFor.title': 'Let the computer play?',
  'PlayFor.who.civilization':
    'The game is waiting for the $t({{civilization}}.plural, { "defaultValue": "{{civilization}}", "ns": "civilization" }), whose player isn’t there.',
  'PlayFor.who.named': 'The game is waiting for {{- name}}, who isn’t there.',
  'PlayFor.who.unknown': 'The game is waiting for a player who isn’t there.',
  'PassOn.done': 'I have the file',
  'PassOn.download': 'Download the game',
  'PassOn.download-again': 'Download it again',
  // Whoever it is was playing from a page of their own, and its connection has gone.
  'PassOn.gone':
    'Their connection has gone. The game waits for them, and goes on by itself if they come back.',
  // Or they take their turn at this same page (#161).
  'PassOn.here': 'They’re here',
  'PassOn.here.back': 'Back',
  'PassOn.here.body':
    'Change places now. The game is hidden until the next player says they are ready.',
  'PassOn.here.opening': 'Opening the game…',
  'PassOn.here.start': 'Start my turn',
  'PassOn.here.title': 'The next player’s turn',
  'PassOn.here.title.named': '{{- name}}’s turn',
  'PassOn.not-saved':
    'The game couldn’t be saved to pass on. It waits here until it has been.',
  'PassOn.only-copy':
    'The file is the only copy with your turn in it, so keep it until they have it. This game closes once you say you have the file.',
  'PassOn.title': 'Pass the game on',
  'PassOn.try-again': 'Try again',
  'PassOn.turn.civilization':
    'It’s now the turn of the $t({{civilization}}.plural, { "defaultValue": "{{civilization}}", "ns": "civilization" }).',
  'PassOn.turn.named': 'It’s now {{- name}}’s turn.',
  'PassOn.turn.unknown': 'It’s now another player’s turn.',
  'ReloadGuard.body': 'Are you sure you want to reload?',
  'ReloadGuard.title': 'Reload',
  'SavedGame.could-not-load':
    'That save could not be loaded, so you are back at the main menu: {{- error}}',
  'SavedGame.downloaded-instead':
    'The browser would not keep your save ({{- error}}), so it has been downloaded instead.',
  'SavedGame.repair.failed':
    'That save couldn’t be fixed, so you are back at the main menu, and the original is unchanged. What went wrong: {{- error}}',
  'SavedGame.saved': 'Saved in this browser: {{- name}}',
  'StartFailure.body':
    'The game could not start. Reload the page to try again.',
  'StartFailure.reload': 'Reload',
  // A saved game whose load stopped before it began (#1114): left, rather than tried again.
  'StartFailure.menu': 'Back to the menu',
  // One that trying again isn't sure to help, as art has to be imported first (#1193).
  'StartFailure.not-loaded': 'That save could not be loaded.',
  'Welcome.you-have-risen':
    '$t(Generic.leader-name, { "leader": "{{player.civilization.leader._}}", "ns": "default" }), you have risen to become leader of $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }).',
  // What a poor start was given as the game was set up, under Civ1's own rules (#1781).
  'Welcome.start-helped.advances':
    'To make up for a poor start, you have been given knowledge of {{advances, list}}.',
  'Welcome.start-helped.both':
    'To make up for a poor start, you have been given a second {{- settlers}} unit, and knowledge of {{advances, list}}.',
  'Welcome.start-helped.settlers':
    'To make up for a poor start, you have been given a second {{- settlers}} unit.',
  'Welcome.your-people-have-knowledge-of':
    'Your people have knowledge of {{advances, list}}.',
  'WorkerFailure.body':
    'Something went wrong in the game. It may carry on; if nothing happens, reload the page.',
  'WorkerFailure.not-answering':
    'The game has stopped answering. It may be busy and carry on; if nothing happens, reload the page.',
  'WorkerFailure.title': 'Something went wrong',
  'GameMenu.cheat.choose-advances': 'Advances',
  'GameMenu.cheat.click-map': 'Click the map to fill in the coordinates.',
  'GameMenu.cheat.create': 'Create',
  'GameMenu.cheat.create-unit': 'Create Unit',
  'GameMenu.cheat.enter-gold-amount': `Enter the amount of ${yieldMark(
    'Gold'
  )}gold`,
  'GameMenu.cheat.grant': 'Grant',
  'GameMenu.cheat.grant-advance': 'Grant Advance',
  'GameMenu.cheat.grant-gold': `Grant ${yieldMark('Gold')}Gold`,
  'GameMenu.cheat.no-advances': 'None available',
  'GameMenu.cheat.player': 'Player',
  'GameMenu.cheat.reveal-map': 'Reveal Map',
  'GameMenu.cheat.unit-type': 'Unit type',
  'GameMenu.cheat.x': 'X',
  'GameMenu.cheat.y': 'Y',
  'GameMenu.cheat.you': 'You',
});
