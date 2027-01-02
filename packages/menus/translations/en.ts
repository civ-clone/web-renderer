// The menus package's own text (#825).
import i18next from 'i18next';
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

i18next.addResources('en', 'default', {
  'ChoiceWindow.NewGame.start': 'Start with {{- players}}',
  'CustomizeWorld.height': '$t(Generic.height)',
  'CustomizeWorld.land-coverage': 'Land coverage',
  'CustomizeWorld.land-size': 'Land size',
  'CustomizeWorld.max-iterations': 'Max iterations',
  'CustomizeWorld.width': '$t(Generic.width)',
  'DifficultyWindow.title': 'Difficulty level',
  // Scenarios (#2353): games with a map, powers and opening of their own. The menu's item and its key, the list of
  //  them, then who to play as. A scenario's own line under its name is `Scenario.<set>.description`, where its
  //  package gives one.
  'Scenarios.menu': 'Scenarios',
  'Scenarios.key': 'S',
  'Scenarios.title': 'Which scenario?',
  'Scenarios.play-as': 'Play as…',
  'Scenarios.seat': '{{- civilization}} ({{- leader}})',
  'Scenarios.play': 'Play {{- scenario}}',
  'Scenarios.play-as-seat': 'Play as {{- civilization}}',
  'Scenarios.start': 'Start at {{- difficulty}}',
  // Campaigns: scenarios played one after another. The menu's item and its key, the list of them, a campaign, then a
  //  chapter's briefing. A campaign's own words are `Campaign.<id>.…`, which its package gives.
  'Campaigns.menu': 'Campaigns',
  'Campaigns.key': 'A',
  'Campaigns.title': 'Which campaign?',
  'Campaigns.line': '{{- campaign}} ({{- progress}} chapters won)',
  'Campaigns.chapters-won': 'Chapters won',
  'Campaigns.progress': '{{won, number}}/{{count, number}}',
  'Campaigns.open': 'Open {{- campaign}}',
  'Campaigns.play-chapter': 'Play {{- chapter}}',
  'Campaigns.when': 'When and where',
  'Campaigns.play-as': 'You play',
  'Campaigns.play': 'Play',
  'Campaigns.back': 'Back',
  'Campaigns.no-scenario':
    'This chapter’s scenario can’t be played here: its art may be missing.',
  // Multiplayer (#162, #2128, #165): the menu's item and its key, then each way to play with others: its name, what it
  //  asks of them, and what the button that chooses it says.
  'Multiplayer.menu': 'Multiplayer',
  'Multiplayer.key': 'M',
  'Multiplayer.title': 'Play with other people',
  'Multiplayer.host.label': 'Host a game in this browser',
  'Multiplayer.host.about':
    'The others join from a link you send them, and play for as long as this page is open.',
  'Multiplayer.host.primary': 'Host',
  'Multiplayer.server.label': 'Make a game on a server',
  'Multiplayer.server.about':
    'The server keeps the game, so nobody has to stay for the others to play. You need its address and its key.',
  'Multiplayer.server.primary': 'Choose the server',
  'Multiplayer.turns.label': 'Take turns, by file or on this computer',
  'Multiplayer.turns.about':
    'Each person plays their turn, then passes the game on. Nobody has to be online at once.',
  'Multiplayer.turns.primary': 'Set up',
  'Multiplayer.join.label': 'Join with a link',
  'Multiplayer.join.about':
    'A game you were invited to, in the host’s browser or on a server.',
  'Multiplayer.join.primary': 'Enter the link',
  'Multiplayer.file.label': 'Open a game file you were sent',
  'Multiplayer.file.about':
    'A game passed on to you, for you to play your turn.',
  'Multiplayer.file.primary': 'Choose the file',
  'GameMenu.label': 'Game menu',
  'GameOptions.title': '$t(GameMenu.options)',
  'GameOptions.auto-end-turn': 'Auto End of Turn?',
  // The window's tabs.
  'GameOptions.tab.game': 'Game',
  'GameOptions.tab.map': 'Map',
  'GameOptions.tab.map3d': '3D map',
  'GameOptions.tab.interface': 'Interface',
  'GameOptions.tab.sound': 'Sound',
  'GameOptions.tab.art-and-sound': '$t(LibraryWindow.title)',
  'GameOptions.show-help': 'Show help as you play',
  // The new interface's Assets row (#749): whether the tileset's sprites are imported, and the import.
  'GameOptions.assets': 'Assets',
  'GameOptions.assets-checking': 'Checking…',
  'GameOptions.assets-imported':
    '{{tileset}} assets imported · {{count, number}} sprites',
  'GameOptions.assets-missing': '{{tileset}} assets not imported',
  'GameOptions.library': 'Import and choose…',
  'GameOptions.art-and-sound-hint':
    'civ.one comes with its own art. Import the art and music from your own copies of the original games, and choose the art each map is drawn with.',
  'GameOptions.art-and-sound-hint-in-game':
    'Choose the art each map is drawn with, and the theme. Art and music are imported from Options on the main menu.',
  'GameOptions.library-in-game': 'Choose…',
  'GameOptions.autosave': 'Autosave',
  'GameOptions.autosave-choice.10': 'Game start, then every 10 turns',
  'GameOptions.autosave-choice.20': 'Game start, then every 20 turns',
  'GameOptions.autosave-choice.5': 'Game start, then every 5 turns',
  'GameOptions.autosave-choice.off': 'Off',
  'GameOptions.autosave-choice.start': 'Game start',
  'GameOptions.colour-scheme': 'Colors',
  'GameOptions.colour-scheme-choice.dark': 'Dark',
  'GameOptions.colour-scheme-choice.light': 'Light',
  'GameOptions.colour-scheme-choice.system': 'System default',
  // Which map a game is drawn on: the 2D map or the 3D map. A change during a game that can't be carried over to a new
  //  page now (waiting for the turn) waits for the next load.
  'GameOptions.map': 'Map',
  'GameOptions.map-choice.2d': '2D',
  'GameOptions.map-choice.3d': '3D',
  'GameOptions.map-next-load': 'The map changes the next time the page loads.',
  'GameOptions.interface': 'Interface',
  'GameOptions.interface-choice.classic': 'Classic',
  'GameOptions.interface-choice.modern': 'Modern',
  'GameOptions.interface-next-load':
    'The interface changes the next time the page loads.',
  'GameOptions.lock-vertical-edges': 'Stop the map at the poles',
  // Civilization's music from the player's ASOUND.CVL (#126).
  'GameOptions.sound': 'Sound',
  'GameOptions.sound-unavailable':
    'Import {{file}} from the original Civilization files, in Options’ Art and sound tab on the main menu, to hear its music.',
  'GameOptions.sound-volume': 'Sound volume',
  'GameOptions.square-tooltips': 'Describe the map tile under the mouse',
  'GameOptions.theme': 'Theme',
  'GameOptions.theme-art-next-load':
    "The theme's icons change the next time the page loads.",
  'GameOptions.unit-edge-margin':
    'Keep the active unit this many tiles from the edge',
  'GameOptions.unit-marker': 'Unit awaiting orders',
  'GameOptions.unit-marker-choice.blink': 'Blink',
  'GameOptions.unit-marker-choice.both': 'Ring and blink',
  'GameOptions.unit-marker-choice.ring': 'Ring',
  'GameOptions.unit-marker-choice.theme': "The theme's way",
  // How the 3D map's units move from square to square, and whether other players' are shown moving.
  'GameOptions.walks': 'Units moving on the 3D map',
  'GameOptions.walks-choice.fast': 'Walk quickly',
  'GameOptions.walks-choice.normal': 'Walk',
  'GameOptions.walks-choice.off': 'Move at once',
  'GameOptions.rivals-walk': "Show other players' units moving on the 3D map",
  'GameOptions.grid-lines': 'Grid lines on the 3D map',
  'GameOptions.tile-icons': 'Icons over the tiles',
  'GameOptions.landmark-names': 'Names of rivers, ranges and seas on the map',
  'GameOptions.colours': 'Colors on the 3D map',
  'GameOptions.colours-choice.filmic': 'Filmic',
  'GameOptions.colours-choice.neutral': 'Neutral',
  'GameOptions.colours-choice.soft': 'Soft',
  'GameOptions.quality': 'Detail on the 3D map',
  'GameOptions.quality-choice.high': 'High',
  'GameOptions.quality-choice.low': 'Low',
  'GameOptions.quality-choice.medium': 'Medium',
  'GameOptions.unit-bases': 'Bases under units on the 3D map',
  // How big the 3D map draws its units, and the size they're at: 1.25×.
  'GameOptions.unit-size': 'Size of units on the 3D map',
  'GameOptions.unit-size-value': '{{size}}×',
  // The map's zoom (#1063), and what it's at: 1.4×.
  'GameOptions.zoom': 'Zoom',
  'GameOptions.zoom-value': '{{zoom}}×',
  'GameSetup.add-on-conflicts': 'Can’t be played with {{names, list}}.',
  'GameSetup.add-on-core': 'Part of these rules.',
  'GameSetup.add-ons': 'Add-ons',
  'GameSetup.add-seat': 'Add a seat',
  'GameSetup.advanced': 'Advanced',
  // A computer seat's personality (#2361): each scale, and its two ends where they have names of their own.
  'Personality.less': 'Less',
  'Personality.more': 'More',
  'Personality.AggressionScale': 'Aggression',
  'Personality.AggressionScale-low': 'Friendly',
  'Personality.AggressionScale-high': 'Aggressive',
  'Personality.DevelopmentScale': 'Development',
  'Personality.DevelopmentScale-low': 'Perfectionist',
  'Personality.DevelopmentScale-high': 'Expansionist',
  'Personality.MilitarismScale': 'Militarism',
  'Personality.MilitarismScale-low': 'Civilized',
  'Personality.MilitarismScale-high': 'Militaristic',
  'Personality.LearningScale': 'Learning',
  'Personality.BuildingScale': 'Building',
  'Personality.ArmyScale': 'Army',
  'Personality.WarWearinessScale': 'War weariness',
  'Personality.SettlingScale': 'Settling',
  'Personality.SeafaringScale': 'Seafaring',
  'Personality.BoldnessScale': 'Boldness',
  'Personality.StewardshipScale': 'Stewardship',
  'GameSetup.ai': 'AI',
  'GameSetup.civilization': 'Civilization',
  'GameSetup.choose-city-states': 'Choose city states',
  // A control in a city state's row, read out by a screen reader: “Leader, city state 2”.
  'GameSetup.city-state-control': '{{control}}, city state {{number}}',
  'GameSetup.city-state-type': 'Type',
  'GameSetup.city-state-type-random': 'Any type',
  'GameSetup.city-states': 'City states',
  'GameSetup.civilizations': 'Civilizations',
  'GameSetup.computer': 'Computer',
  'GameSetup.earth-holds-size': 'Earth’s size and land are set by its map.',
  // Which game the setup is for (#668), shown once there is more than one.
  'GameSetup.game': 'Game',
  'GameSetup.game-failed': 'That game couldn’t be set up: {{- error}}',
  'GameSetup.game-failed-title': 'Couldn’t set up the game',
  // The legend of a game's Original and Enhanced rules (#1248), read out by a screen reader.
  'GameSetup.game-rules': '{{game}} rules',
  'GameSetup.difficulty': '$t(DifficultyWindow.title)',
  'GameSetup.fewer-city-states': 'Fewer city states',
  'GameSetup.grid': 'Map grid',
  'GameSetup.human': 'Human',
  'GameSetup.kind': 'Played by',
  'GameSetup.leader': 'Leader',
  'GameSetup.map': 'Map',
  'GameSetup.view': 'Map view',
  'GameSetup.view-hint': 'You can change this in Options at any time.',
  'GameSetup.more-city-states': 'More city states',
  'GameSetup.name': 'Name',
  'GameSetup.personality': 'Personality',
  'GameSetup.personality-code': 'Code',
  'GameSetup.personality-code-hint':
    'This personality as text: copy it, or put in another, or a link to one',
  'GameSetup.personality-code-over':
    'Costs {{cost}} points, and there are {{budget}}. Untick “Stay within {{budget}}” to use it.',
  'GameSetup.personality-code-unknown': 'Not understood: {{- parts}}',
  'GameSetup.personality-copy': 'Copy link',
  'GameSetup.personality-copied':
    'Link copied. Whoever opens it can keep this personality.',
  'GameSetup.personality-copy-by-hand': 'Copy this link:',
  'GameSetup.personality-delete': 'Delete',
  'GameSetup.personality-delete-confirm':
    'Delete the personality “{{name}}”? This cannot be undone.',
  'GameSetup.personality-keep': 'Keep',
  'GameSetup.personality-kept': 'Kept',
  'GameSetup.personality-kept-choose': 'Choose one…',
  'GameSetup.personality-limit': 'Stay within {{budget}}',
  'GameSetup.personality-link': 'Link',
  'GameSetup.personality-name': 'Name',
  'GameSetup.personality-not-deleted':
    'It couldn’t be deleted: this browser won’t keep the change.',
  'GameSetup.personality-not-kept':
    'This browser won’t keep it. Copy its link instead.',
  'GameSetup.personality-was-kept': 'Kept.',
  'GameSetup.personality-leave': 'Leave to its leader',
  'GameSetup.personality-left': 'As its leader',
  'GameSetup.personality-middle': 'In the middle',
  'GameSetup.personality-points': 'Points: {{cost}}',
  'GameSetup.personality-points-hint':
    'Steps from the middle cost {{costs}}. A dial left to its leader is free.',
  'GameSetup.personality-points-of': 'Points: {{cost}} of {{budget}}',
  'GameSetup.personality-points-over':
    'Points: {{cost}} of {{budget}}, {{over}} too many',
  'GameSetup.personality-points-short': 'Not enough points left for that.',
  'GameSetup.personality-towards': '{{steps}} of {{of}} towards {{- end}}',
  'GameSetup.random': 'Random',
  'GameSetup.remove-city-state': 'Remove this city state',
  'GameSetup.remove-seat': 'Remove this seat',
  'GameSetup.rules': 'Rules',
  // A game's two sets of rules (#1248): the original game's own, or with civ.one's fixes and additions, each of which
  //  is listed beneath it and can be switched off.
  // How many of the enhanced rules' changes are on, folded beneath Enhanced rules.
  'GameSetup.rules-changes':
    'Changes from the original: {{on}} of {{count}} on',
  'GameSetup.rules-enhanced': 'Enhanced rules',
  'GameSetup.rules-enhanced-description':
    'civ.one’s fixes and additions to the original, each of which can be switched off.',
  // Where they can't be, one by one: a game that is made on a server (#165).
  'GameSetup.rules-enhanced-whole-description':
    'civ.one’s fixes and additions to the original.',
  'GameSetup.rules-original': 'Original rules',
  'GameSetup.rules-original-description':
    'The rules and civilizations as the original game has them.',
  'GameSetup.seat': '#',
  'GameSetup.seats': 'Seats',
  'GameSetup.start': 'Start',
  'GameSetup.make': 'Make the game',
  'GameSetup.title': 'Game setup',
  'ResumeGame.intro':
    'Who plays each civilization? Take over a computer seat, or hand yours to the computer, before the game goes on.',
  // A game passed between people (#2128): what the page says of a file that is old, that carried on differently
  //  from what this browser has seen, or that is opened as somebody it isn't for.
  'ResumeGame.by-computer': 'the computer, for {{name}}',
  'ResumeGame.by-computer-unnamed': 'the computer, for another player',
  'ResumeGame.old-file':
    'This file is an old one. This browser has seen the game passed on since it was saved, last at turn {{turn}} by {{name}}. Playing on from it splits the game in two.',
  'ResumeGame.opens-as-other':
    'This file was saved for another player to open. Playing on as anybody else splits the game in two if they play on too.',
  'ResumeGame.somebody': 'another player',
  'ResumeGame.split':
    'This game has split in two. This browser last saw it passed on at turn {{mineTurn}} by {{mine}}; this file has it passed on at turn {{theirsTurn}} by {{theirs}} instead. Nothing is merged: agree with the other players which to keep. Resuming keeps this file’s game here.',
  // A game passed between people (#2128): whose seat this page plays, by its number in the table, and their name.
  'ResumeGame.opens-as':
    'More than one person plays this game. It opens here as seat {{number}}, and stops when another person’s turn comes, to be passed on to them.',
  'ResumeGame.opens-as-hosted':
    'More than one person plays this game. Seat {{number}} is played at this page.',
  'ResumeGame.opens-as-hosted-named':
    'More than one person plays this game. {{name}} (seat {{number}}) plays at this page.',
  'ResumeGame.opens-as-named':
    'More than one person plays this game. It opens here as {{name}} (seat {{number}}), and stops when another person’s turn comes, to be passed on to them.',
  'ResumeGame.hosting_one':
    '{{count, number}} player has joined. Say which seat is theirs under “Playing from”. A person’s seat that nobody here plays waits for them: the game stops at their turn, to be passed on as a file.',
  'ResumeGame.hosting_other':
    '{{count, number}} players have joined. Say which seat is whose under “Playing from”. A person’s seat that nobody here plays waits for them: the game stops at their turn, to be passed on as a file.',
  'ResumeGame.resume': 'Resume',
  'ResumeGame.where': 'Playing from',
  'ResumeGame.where-away': 'Away',
  'ResumeGame.where-guest': 'Player {{number}} who joined',
  'ResumeGame.where-guest-named': '{{name}} (player {{number}} who joined)',
  'ResumeGame.where-here': 'This page',
  'ResumeGame.title': 'Resume game',
  'ResumeGame.unknown-leader': 'Unknown leader',
  'ResumeGame.unmet-player': 'Unmet player {{number}}',
  'Grid.hex-odd-r': 'Hex',
  'Grid.square': 'Square',
  'Grid.staggered-iso': 'Isometric',
  'ImportAssetsWindow.brave':
    '<p>It looks like you\'re using Brave and due to the use of <code>HTMLCanvasElement</code>\'s <code>getImageData</code> and <code>toDataURL</code> functions, please put Shields down while importing, and playing, otherwise any color-replaced icons won\'t look correct. <strong>Remember to put them back up after!</strong></p><p><a href="https://brave.com/privacy-updates/4-fingerprinting-defenses-2.0/#2-fingerprinting-protections-20-farbling-for-great-good" target="_blank">Read more about "farbling".</a></p>',
  'ImportAssetsWindow.choose': 'Choose files',
  // For a set that reads the game's whole folder.
  'ImportAssetsWindow.choose-folder': 'Choose folder',
  'ImportAssetsWindow.chosen': '{{files, list}}',
  'ImportAssetsWindow.done':
    'Done! Please reload the page to utilize the fresh assets.',
  'ImportAssetsWindow.done-here': 'Done!',
  'ImportAssetsWindow.failed':
    'Importing the assets failed ({{error}}). Try again, and check that the browser lets this site store data.',
  'ImportAssetsWindow.missing-files': `Please provide all files to generate assets: {{files, list}}.`,
  // None of the files chosen is one the set reads (#1063).
  'ImportAssetsWindow.none-of-its-files':
    'None of those files is for {{name}}: choose {{files, list(type: disjunction)}}.',
  'ImportAssetsWindow.not-its-folder':
    'That folder doesn’t have {{name}} in it: choose the one it is installed in.',
  'ImportAssetsWindow.no-folder-chosen': 'No folder chosen',
  'ImportAssetsWindow.none-chosen': 'No files chosen',
  'ImportAssetsWindow.missing-data':
    'Not all expected data was written. Might need to try again... Missing: {{files, list}}.',
  'ImportAssetsWindow.progress-building': 'Building image assets...',
  'ImportAssetsWindow.progress-writing': 'Writing to database...',
  'ImportAssetsWindow.replace-existing': 'Replace existing assets?',
  'ImportAssetsWindow.storage-blocked':
    "Your browser is blocking this site from storing data, so imported assets can't be kept. Allow site data (cookies and storage) for this site, then reload the page.",
  // One set's import (#1063), by the set's name.
  'ImportAssetsWindow.title': 'Import {{name}}',
  'ImportAssetsWindow.unsupported-file':
    "{{file}} doesn't look like a supported Civilization file, so no assets were extracted. Check it is the original file from Civilization for DOS and try again.",
  // Civilization's music as a set of its own (#126, #1063): what its import window says of ASOUND.CVL.
  // The game its file comes from, as the library says the set comes from the player's copy of it.
  'Civ1Sound.game': 'Civilization',
  'Civ1Sound.import':
    'Upload {{file}} from the original Civilization files for the music (it will be stored locally).',
  // The library of art and sound (#1063), which replaced Import assets.
  'LibraryWindow.title': 'Art and sound',
  'LibraryWindow.map': 'Map art',
  'LibraryWindow.themes': 'Themes',
  'LibraryWindow.sound': 'Sound',
  'LibraryWindow.models': 'Units on the 3D map',
  // What a set gives the game.
  'LibraryWindow.provides.map': '{{grid}} map art',
  'LibraryWindow.provides.interface': 'Interface art',
  'LibraryWindow.provides.music': 'Music',
  'LibraryWindow.provides.units-3d': 'Units for the 3D map',
  // Where a set comes from.
  'LibraryWindow.imported': 'From your copy of {{game}}',
  'LibraryWindow.hosted': 'Comes with civ.one',
  'LibraryWindow.licence': 'License:',
  // Whose work a set is made from: the list a player opens, how many there are, and each work's author.
  'LibraryWindow.credits': 'Credits ({{count}})',
  'LibraryWindow.credit': '{{work}} by {{author}} · {{licence}}',
  // A set's status: ready, the files it still needs (and the optional ones it can add), or nothing of it imported.
  'LibraryWindow.status.ready': 'Ready',
  'LibraryWindow.status.needs': 'Needs {{files, list}}',
  'LibraryWindow.status.optional': 'Optional: {{files, list}}',
  'LibraryWindow.status.none': 'Not imported',
  'LibraryWindow.status.unloaded': 'Couldn’t be loaded',
  'LibraryWindow.import': 'Import…',
  // During a game (#1118), when nothing can be imported.
  'LibraryWindow.import-in-game':
    'Art and sound are imported from Options on the main menu, as importing goes back to it, which would end this game.',
  'LibraryWindow.import-again': 'Import again',
  // The buttons' names for assistive technology, which say whose they are.
  'LibraryWindow.import-set': 'Import {{name}}',
  'LibraryWindow.import-set-again': 'Import {{name}} again',
  'LibraryWindow.use-theme': 'Use {{name}}',
  'LibraryWindow.in-use': 'In use',
  'LibraryWindow.use': 'Use',
  // A map set's choice for its grid (#1063), and its name for assistive technology, which says whose it is.
  'LibraryWindow.use-for-grid': 'Use for {{grid}} maps',
  'LibraryWindow.use-set-for-grid': 'Use {{name}} for {{grid}} maps',
  'LibraryWindow.in-use-for-grid': 'In use for {{grid}} maps',
  // During a game whose rules name their own art for the grid (Civ2's), which outranks the player's choice (#1144).
  'LibraryWindow.rule-set-art':
    'This game’s rules draw {{grid}} maps with {{name}}, so other art for them can be chosen only outside this game.',
  // Whose interface art a theme draws with now (#1063): an imported set's by its game, one that ships with civ.one by
  //  its name, unless it has words of its own here.
  'LibraryWindow.theme-art.imported': 'Uses {{game}}’s art',
  'LibraryWindow.theme-art.set': 'Uses {{name}}',
  'LibraryWindow.theme-art.civ1-pixelart': 'Uses civ.one’s pixel art',
  'LibraryWindow.theme-art.none':
    'Has no art to draw with: civ.one’s own couldn’t be loaded',
  'LoadGame.could-not-delete': 'That save could not be deleted: {{- error}}',
  'LoadGame.delete': 'Delete',
  'LoadGame.delete-confirm': 'Delete “{{name}}”? This cannot be undone.',
  'LoadGame.delete-save': 'Delete {{- name}}',
  'LoadGame.download': 'Download',
  'LoadGame.download-save': 'Download {{- name}}',
  'LoadGame.empty': 'There are no saved games left in this browser.',
  'LoadGame.from-file': 'Load from a file…',
  'LoadGame.kind.autosave': 'Autosave',
  'LoadGame.kind.player': 'Your save',
  'LoadGame.kind.start': 'Game start',
  'LoadGame.load': 'Load',
  'LoadGame.load-save': 'Load {{- name}}',
  'LoadGame.title': '$t(GameMenu.load-game)',
  'MapArt.fell-back':
    '{{failed, list}} couldn’t be loaded ({{- reason}}), so the map is drawn with {{used}} instead.',
  'MapArt.fell-back-title': 'Drawing with other art',
  'MandatorySelection.default-body': '$t(SelectionWindow.default-body)',
  'NewGameWindow.number-of-players': 'How many players?',
  'NewGameWindow.map-grid': 'Which map grid?',
  // New Game's first question once there is more than one game to play (#668).
  'NewGameWindow.game': 'Which game?',
  // New Game's game when there's only the one (#1247), before the worker has been asked which it is.
  'NewGameWindow.default-game': 'Civilization',
  // Under each game in New Game (#1247): what it will start with, as last time or the defaults.
  'NewGameWindow.game-meta':
    'A {{- size}} world on the {{- grid}} grid, {{- civilizations}}',
  // A game and what it starts with, on one line, in a list with no room for more.
  'NewGameWindow.game-line': '{{- game}}: {{- summary}}',
  'NewGameWindow.grid-name.hex-odd-r': 'hex',
  'NewGameWindow.grid-name.square': 'square',
  'NewGameWindow.grid-name.staggered-iso': 'isometric',
  'NewGameWindow.play': 'Play {{- game}}',
  'NewGameWindow.size-name.huge': 'huge',
  'NewGameWindow.size-name.large': 'large',
  'NewGameWindow.size-name.normal': 'normal',
  'NewGameWindow.size-name.small': 'small',
  'NewGameWindow.size-name.tiny': 'tiny',
  'NewGameWindow.no-earth': 'it has no Earth map.',
  // Earth, with no art here for the grids it's on (#1161).
  'NewGameWindow.no-earth-art':
    'the art for Earth’s map couldn’t be loaded. Reload the page to try again.',
  'NewGameWindow.world-size': 'How big a world?',
  // New Game's last row (#749, #1247): the game setup, for everything else.
  'NewGameWindow.customize': 'Customize…',
  'NewGameWindow.customize-meta':
    'Choose the civilizations, seats, rules and the exact world',
  // The games a new game can be (#668), by plugin set: titles, spelled as the games are in every English.
  'PluginSet.civ1': 'Civilization, original rules',
  'PluginSet.civ1-enhanced': 'Civilization',
  'PluginSet.civ2': 'Civilization II, original rules',
  // Civ2's rules with the fixes of the original's slips, which a game can turn off one by one (M2d).
  'PluginSet.civ2-enhanced': 'Civilization II',
  // Offered only where the page's address asks for it (`civ3Asked`, `civ4Asked`).
  'PluginSet.civ3': 'Civilization III (preview)',
  'PluginSet.civ4': 'Civilization IV (preview)',
  'ReleaseWindow.behind-the-scenes': 'Behind the scenes',
  'ReleaseWindow.external-changes': 'External changes',
  'ReleaseWindow.failed': 'The release notes could not be loaded.',
  'ReleaseWindow.loading': 'Loading the release notes…',
  // Why the menus offer no game (#1063): there's no art to draw one with, on a first visit offline with nothing imported.
  'Menus.no-art.interface':
    'There’s no art to draw the game with: civ.one’s own couldn’t be loaded. Check your connection and reload the page, or import Civilization’s art in Options, under Art and sound.',
  'Menus.no-art.map':
    'There’s no art to draw a map with: civ.one’s own couldn’t be loaded. Check your connection and reload the page, or import Civilization’s art in Options, under Art and sound.',
  'ReleaseWindow.title': 'Releases',
  // A game carried over to a new page for new art (#1118) that couldn't be: it goes on as it was.
  'SavedGame.could-not-carry-over':
    'The game could not be carried over to a new page, so it goes on as it was, and the new art is drawn from the next time the page loads: {{- error}}',
  'SavedGame.could-not-hand-over':
    'That save could not be handed to the reloading page, so the game has not been loaded: {{- error}}',
  'SavedGame.could-not-read': 'That save could not be read: {{- error}}',
  'SavedGame.could-not-write': 'That save could not be written: {{- error}}',
  'SavedGame.needs-grid':
    'That save is on a {{- grid}} map, which can’t be drawn here, so it has not been loaded.',
  // A save on a grid whose pack's art hasn't been imported (#97), named by its tileset.
  'SavedGame.needs-import':
    'That save’s map is {{- grid}}, drawn with art from {{- tileset}}, which hasn’t been imported, so it has not been loaded. Import it in Options, under Art and sound, then load the save again.',
  // A save whose rule set needs art of its own that hasn't been imported (#97): a Civ2 game without Civ2's art.
  'SavedGame.needs-rules-art':
    'That save is a game of {{- game}}, drawn with art from {{- tileset}}, which hasn’t been imported, so it has not been loaded. Import it in Options, under Art and sound, then load the save again.',
  // A save whose map is drawn with art that ships with civ.one, which couldn't be loaded (#1193): with no other to
  //  draw it with, or with a pack's art that could be imported instead.
  'SavedGame.art-not-loaded':
    'That save’s map is {{- grid}}, drawn with {{- art}}, which couldn’t be loaded ({{- reason}}), so the save has not been loaded. Check that you’re online, then load it again.',
  'SavedGame.art-not-loaded-or-import':
    'That save’s map is {{- grid}}, drawn with {{- art}}, which couldn’t be loaded ({{- reason}}), so the save has not been loaded. Check that you’re online, then load it again, or import {{- tileset}} in Options, under Art and sound.',
  // A save of another game (#1193), when which art draws it couldn't be found out.
  'SavedGame.rules-art-unknown':
    'That save is a game of {{- game}}, and the art it’s drawn with couldn’t be found out, so it has not been loaded: {{- error}}',
  'SavedGame.no-decompression':
    'this browser cannot read compressed saves — it has no `DecompressionStream`',
  'SavedGame.not-a-save': 'the file is not a civ-clone save',
  'SavedGame.unsupported-format':
    'it was saved in format {{format}}, and this version only reads format {{reads}}',
  // A save made by an older version, which isn't loaded as it is, and can be fixed: the fixed copy is kept beside it.
  'SavedGame.repair.title': 'Saved by an older version',
  'SavedGame.repair.body':
    'This game was saved by an older version, and can’t be loaded as it is. Fixing it loads a copy that’s kept as a new save, and leaves this one as it was.',
  'SavedGame.repair.could-not-fix':
    'That save couldn’t be fixed, and the original is unchanged. What went wrong: {{- error}}',
  'SavedGame.repair.fix': 'Try to fix this save',
  'SavedGame.repair.name': '{{- name}} (fixed)',
  // About civ.one: the project, its aims and its history, from the main menu's footer.
  'About.title': 'About civ.one',
  'About.open': 'About',
  'About.intro':
    'civ.one is civ-clone in your browser: an open source clone of Sid Meier’s Civilization (1991), written in TypeScript, where every rule is a plugin that can be swapped for another. It is free to play, needs no account, and runs entirely on your device.',
  'About.heading.aims': 'What it’s for',
  'About.aim.clone':
    'A working clone of the original Civilization, with version 474.05 as the reference where its rules are in question, and a modern interface over the top where the original’s gets in the way.',
  'About.aim.extensible':
    'An engine where ideas from any Civilization game can be written and switched on or off: Civilization II’s rules on a hex map, say, or religion and cultural borders as add-ons.',
  'About.aim.renderer':
    'An engine kept apart from whatever draws it, so the same game can play itself headless for testing, run in a browser on a square, isometric, hex or 3D map, and one day be played over a network.',
  'About.aim.plugins':
    'Open to everyone: each part is a small package of its own, and plugins from anyone are welcome.',
  'About.heading.history': 'How it got here',
  'About.history.2016.when': '2016',
  'About.history.2016.what':
    'The first experiments: a basic engine, shown in Electron, already planned as a small core with everything else supplied by plugins.',
  'About.history.2017.when': '2017',
  'About.history.2017.what':
    'Almost everything moved out into plugins, combat and a fog of war arrived, and the code went up on GitHub.',
  'About.history.2018.when': '2018 and 2019',
  'About.history.2018.what':
    'A conversion to modern JavaScript, the start of a world generator and a computer player, then a rewrite that began moving away from Electron.',
  'About.history.2020.when': '2020',
  'About.history.2020.what':
    'Early in the year a game of computer players could be watched as a map drawn in the terminal. In the autumn came a second rewrite, into small TypeScript packages, each in a repository of its own: the engine as it is today.',
  'About.history.2021.when': '2021',
  'About.history.2021.what':
    'The first version a person could play: a desktop app that drew the map from the original game’s own files, with a new computer player.',
  'About.history.2022.when': '2022',
  'About.history.2022.what':
    'The rest of the tech tree, city improvements and Wonders, and railroads; in November the first version in a browser, and in December the spaceship.',
  'About.history.2023.when': '2023',
  'About.history.2023.what':
    'The first diplomacy, a translatable interface and the move to civ.one, then a pause of almost three years.',
  'About.history.2026-spring.when': 'Spring and summer 2026',
  'About.history.2026-spring.what':
    'Work began again, with an experimental rewrite of the interface whose lessons fed the one you’re using.',
  'About.history.2026-autumn.when': 'September and October 2026',
  'About.history.2026-autumn.what':
    'Saving and loading, and the rest of Civilization’s rules, from caravans and diplomats to barbarians, pollution, the space race and conquest; the Civilopedia; and a game setup seat by seat.',
  'About.history.2026-november.when': 'November 2026',
  'About.history.2026-november.what':
    'A new interface, the original’s music and battle sounds, civ.one’s own pixel art so that nothing needs importing, isometric and hex maps, and Civilization II’s rules as a game of their own.',
  'About.history.2026-december.when': 'December 2026',
  'About.history.2026-december.what':
    'A hex Earth, a 3D map, and the first add-ons to tick in a new game: Religion, Natural Wonders, Promotions, Culture, Upgrades and Strategic resources.',
  'About.heading.links': 'Find out more',
  'About.link.source': 'The source code, on GitHub',
  'About.link.history': 'The full history, with screenshots',
  'About.link.issues': 'Report a problem, or suggest an idea',
  'About.link.discussions': 'Ask a question',
  'About.link.forum': 'Updates on the CivFanatics forums',
  // Said to assistive technology after each link's name.
  'About.new-tab': '(opens in a new tab)',
  // How to play (#1270): the first turns and the controls, by device. Keys are shown from what the game binds.
  'HowToPlay.or': ' or ',
  'HowToPlay.device.label': 'Describe the controls for',
  'HowToPlay.device.touch': 'Touch screen',
  'HowToPlay.device.desktop': 'Mouse and keyboard',
  'HowToPlay.heading.first-turns': 'Your first turns',
  'HowToPlay.heading.controls': 'Controls',
  'HowToPlay.heading.more': 'Finding out more',
  'HowToPlay.first.turns':
    'Each turn, you give your units their orders and choose what your cities build. The unit waiting for its orders is shown in the Active Unit panel. Once every unit has had its orders, the turn ends by itself, unless you turn that off in Options.',
  'HowToPlay.first.move_desktop':
    'Move the active unit with the arrow keys or the numeric keypad. To send it further, press and hold on the tile it should go to, and choose Go to.',
  'HowToPlay.first.move_touch':
    'Move the active unit by pressing and holding a tile next to it, and choosing what to do there. Press and hold a tile further away, and choose Go to, to send it there.',
  'HowToPlay.first.city':
    '{{- settlers}} build cities: with your {{- settlers}} active, choose “$t(unit:Action.FoundCity.name)”, from the unit’s buttons or its menu, and a city is built where they stand.',
  'HowToPlay.first.production':
    'Each city builds one thing at a time. Open a city, on the map or from the Cities list, to choose what it builds and which tiles its people work.',
  'HowToPlay.first.end-turn':
    'To end the turn yourself, use the end-of-turn button.',
  'HowToPlay.first.screen':
    'The top bar shows your treasury, your research and your government. The sidebar has the map of the world, the active unit, your cities and how you compare with the other civilizations.',
  'HowToPlay.touch.tap-city': 'Tap one of your cities to open it.',
  'HowToPlay.touch.tap-units':
    'Tap a tile with your units on it to choose which of them to give orders.',
  'HowToPlay.touch.tap-elsewhere': 'Tap anywhere else to center the map there.',
  'HowToPlay.touch.hold':
    'Press and hold a tile to see what the active unit can do there: move, attack, or go further.',
  'HowToPlay.touch.drag': 'Drag the map to move it.',
  'HowToPlay.touch.buttons':
    'The active unit’s order buttons give it its orders.',
  'HowToPlay.touch.show-keys': 'Keyboard shortcuts',
  'HowToPlay.desktop.click-city': 'Click one of your cities to open it.',
  'HowToPlay.desktop.click-units':
    'Click a tile with your units on it to choose which of them to give orders.',
  'HowToPlay.desktop.click-elsewhere':
    'Click anywhere else to center the map there.',
  'HowToPlay.desktop.hold':
    'Press and hold on a tile to see what the active unit can do there: move, attack, or go further.',
  'HowToPlay.desktop.hold_right':
    'Right-click a tile, or press and hold on it, to see what the active unit can do there: move, attack, or go further.',
  'HowToPlay.desktop.drag': 'Drag the map to move it.',
  'HowToPlay.desktop.wheel':
    'Scroll the mouse wheel, or pinch the trackpad, to zoom in and out.',
  'HowToPlay.desktop.hover':
    'Rest the pointer on one of your cities to see what it’s building.',
  'HowToPlay.desktop.hover_squares':
    'Rest the pointer on one of your cities to see what it’s building and the tile it’s on, or on any tile to see what’s there.',
  'HowToPlay.keys.intro':
    'The arrow keys, and the numeric keypad, move the active unit.',
  'HowToPlay.keys.move.straight':
    'Move up, down, left or right (on a hex map, up and down don’t move)',
  'HowToPlay.keys.move.diagonal': 'Move diagonally',
  'HowToPlay.keys.game': 'On the map:',
  'HowToPlay.keys.unit':
    'The active unit’s orders, which its buttons show too (some are Civilization II’s alone):',
  'HowToPlay.keys.windows':
    'A city and the lists have keys of their own, shown on their buttons, and {{key}} closes a window.',
  'HowToPlay.key.endTurn': 'End the turn, or go on to what’s waiting',
  'HowToPlay.key.wait': 'Wait, and give the next unit its orders',
  'HowToPlay.key.centre': 'Center the map on the active unit',
  'HowToPlay.key.findCity': 'Find a city',
  'HowToPlay.key.zoomIn': 'Zoom in and out',
  'HowToPlay.key.toggleUnits': 'Show or hide the units',
  'HowToPlay.key.toggleYields': 'Show or hide what each tile yields',
  'HowToPlay.key.toggleTileIcons': 'Show or hide the icons over the tiles',
  'HowToPlay.key.toggleLandmarkNames':
    'Show or hide the names of rivers, ranges and seas on the map',
  'HowToPlay.key.firstAction': 'Go to the turn’s buttons',
  'HowToPlay.key.tradeRates': `Change your ${yieldMark('Gold')}tax, ${yieldMark(
    'Luxuries'
  )}luxuries and ${yieldMark('Research')}science rates`,
  'HowToPlay.key.civilopedia': 'The Civilopedia',
  'HowToPlay.key.cityStatus': '$t(GameMenu.city-status)',
  'HowToPlay.key.militaryReport': '$t(GameMenu.military-report)',
  'HowToPlay.key.intelligenceReport': '$t(GameMenu.intelligence-report)',
  'HowToPlay.key.happinessReport': '$t(GameMenu.happiness-report)',
  'HowToPlay.key.tradeReport': '$t(GameMenu.trade-report)',
  'HowToPlay.key.scienceReport': '$t(GameMenu.science-report)',
  'HowToPlay.key.wondersReport': '$t(GameMenu.wonders-report)',
  'HowToPlay.key.topCities': '$t(GameMenu.top-cities)',
  'HowToPlay.key.civilizationScore': '$t(GameMenu.civilization-score)',
  'HowToPlay.key.saveGame': 'Save the game',
  'HowToPlay.more.civilopedia':
    'The Civilopedia, in the Game menu, says what every advance, unit, building and Wonder does, and what each needs.',
  'HowToPlay.more.reports':
    'The reports, in the Game menu, show your cities, your armies, your trade, your research and how you stand.',
  'HowToPlay.more.saves':
    'The game is saved as you play, and the title screen picks it up where you left off. Save Game, in the Game menu, keeps a copy as a file.',
  'HowToPlay.more.new-game':
    'A new game asks for a level of difficulty, from the easiest to the toughest. $t(NewGameWindow.customize) chooses your civilization, the world and the rules too.',
  'HowToPlay.more.options':
    'Options changes how the game looks, sounds and plays.',
  // A personality opened from somebody's link (#2361).
  'SharedPersonality.dismiss': 'Dismiss',
  'SharedPersonality.keep': 'Keep',
  'SharedPersonality.kept':
    'Kept as “{{name}}”. To use it, customize a new game and open a computer player’s Personality.',
  'SharedPersonality.not-kept':
    'This browser won’t keep it. In a new game, put its link in a computer player’s Personality, under Code.',
  'SharedPersonality.offer':
    'A leader’s personality was shared with you: “{{name}}”.',
  'SharedPersonality.unnamed': 'Shared leader',
  'HowToPlay.prompt.question': 'New to the game?',
  'HowToPlay.prompt.open': 'How to play',
  'HowToPlay.prompt.dismiss': 'Dismiss',
  // The help as the game is played (#1295): a sentence or two at each moment, How to play holding the rest.
  'GameTip.title': 'Help',
  'GameTip.stop': 'Don’t show help again',
  'GameTip.found-city_desktop':
    'Your {{- settlers}} can build your first city where they stand: press {{key}}, or choose “$t(unit:Action.FoundCity.name)”. How to play, in the Game menu, has the rest of the controls.',
  'GameTip.found-city_touch':
    'Your {{- settlers}} can build your first city where they stand: choose “$t(unit:Action.FoundCity.name)” from their buttons. How to play, in the Game menu, has the rest of the controls.',
  'GameTip.city-founded_desktop':
    'Your first city. Click it to choose what it builds and which tiles its people work.',
  'GameTip.city-founded_touch':
    'Your first city. Tap it to choose what it builds and which tiles its people work.',
  'GameTip.unit-built_desktop':
    'A new unit is ready. Move it with the arrow keys or the numeric keypad, or press and hold on a tile further away and choose Go to.',
  'GameTip.unit-built_touch':
    'A new unit is ready. Press and hold a tile next to it to move there, or one further away and choose Go to.',
  'GameTip.fortify_desktop':
    'A unit fortified in a city defends it better: press {{key}}, or choose “$t(unit:Action.Fortify.name)”. Keep one in each city.',
  'GameTip.fortify_touch':
    'A unit fortified in a city defends it better: choose “$t(unit:Action.Fortify.name)”. Keep one in each city.',
  'GameTip.research':
    'Choose what your people study next. Each advance brings new units, buildings or ways to govern.',
  'GameTip.expand':
    'More cities mean more of everything. Build {{- settlers}} to found them, and to farm, mine and build roads on the land between.',
  'GameTip.disorder':
    'A city in disorder builds nothing. Open it and make some of its people entertainers, or build a Temple there.',
  // In a game with no Temple to build.
  'GameTip.disorder_no-temple':
    'A city in disorder builds nothing. Open it and make some of its people entertainers.',
  'GameTip.starving': `A city with no ${yieldMark(
    'Food'
  )}food left shrinks. Open it and have its people work tiles with more ${yieldMark(
    'Food'
  )}food, or irrigate the land around it.`,
  'GameTip.barbarians':
    'Barbarians attack the cities nearest them. Keep a defender fortified in each city.',
});

// What the setup says about the rule sets themselves (#954), beside the sets' own names, which are their packages'.
//  Under `RuleSets.`, which no package's id can be.
i18next.addResources('en', 'ruleset', {
  'RuleSets.conflict':
    '{{- first}} and {{- second}} can’t both be on. Switch one of them off.',
  'RuleSets.not-loaded':
    '{{- name}} refers to a rule or rule set that isn’t loaded.',
  'RuleSets.replaced-by': 'replaced by {{names, list}}',
  'RuleSets.unusable':
    'The rule sets can’t be used as they are: a package that provides them needs fixing.',
});
