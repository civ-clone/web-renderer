import i18next from 'i18next';

// The rule sets of the rules where this game plays differently from the original (#954), by id with `:` and `/` as
//  `.`. Each name says what happens with its box ticked, and its description what the original game does instead: the
//  original rules each one replaces are drawn nowhere, so this is all the player is told.
i18next.addResources('en', 'ruleset', {
  'civ1-enhanced.name': 'Enhanced rules',
  'civ1-enhanced.description':
    'Rules where this game can play differently from the original Civilization. One left unticked plays as the original did.',
  'civ1-enhanced.hydro-plant-site.name':
    'A city that stands on a River or Mountains can also build a Hydro Plant',
  'civ1-enhanced.hydro-plant-site.description':
    'In the original, only the eight squares around the city count, not the square it stands on.',
  'civ1-enhanced.barbarian-leader-ransom.name':
    'A Barbarian leader killed with his escort pays his ransom',
  'civ1-enhanced.barbarian-leader-ransom.description':
    'In the original, he pays only when he is the unit that defends and loses.',
  'civ1-enhanced.obsolete-builds.name':
    'A city stops building what it can no longer build',
  'civ1-enhanced.obsolete-builds.description':
    'You choose again when a discovery makes the item obsolete, when the city loses an improvement the item needs, or when you gain the Hoover Dam and the item is a power plant it rules out on its continent. In the original, the city goes on and finishes it.',
  'civ1-enhanced.captured-city-build.name':
    'A city you capture stops building what it was, and you choose again',
  'civ1-enhanced.captured-city-build.description':
    'In the original, you go on building what it was, from no shields and at your price, even something you couldn’t otherwise build. A computer player that captures a city chooses again either way.',
  'civ1-enhanced.pollution-in-every-city.name':
    'Every civilization’s cities can cause pollution',
  'civ1-enhanced.pollution-in-every-city.description':
    'In the original, only yours can: computer players’ cities never pollute.',
  'civ1-enhanced.barbarian-city-builds.name':
    'Barbarian cities build any attacking land unit that at least two civilizations can build',
  'civ1-enhanced.barbarian-city-builds.description':
    'In the original, they build only one unit: a Swordman, or a Knight once anyone has discovered Explosives, and a Warrior when the Barbarians have no units left.',
  'civ1-enhanced.barbarian-uprisings.name':
    'Any civilization’s cities can set off a Barbarian uprising',
  'civ1-enhanced.barbarian-uprisings.description':
    'In the original, only your cities can.',
  'civ1-enhanced.settlers-wait-for-size-two.name':
    'A city of size 1 waits until it is size 2 to complete Settlers',
  'civ1-enhanced.settlers-wait-for-size-two.description':
    'In the original, the city only waits on Chieftain. On other levels your only city builds them and stays at size 1, and any other city is given up, leaving the Settlers on its square.',
  'civ1-enhanced.united-nations-stops-computer-wars.name':
    'The United Nations stops computer players going to war with its owner',
  'civ1-enhanced.united-nations-stops-computer-wars.description':
    'In the original, it only stops computer players going to war with you, not with a computer player that owns it.',
  'civ1-enhanced.even-advance-stealing.name':
    'Every advance a Diplomat could steal is equally likely',
  'civ1-enhanced.even-advance-stealing.description':
    'In the original, a Diplomat takes the first advance it can from a random place in the list of advances, so some are likelier than others.',
  'civ1-enhanced.sdi-defense-spares-cities.name':
    'SDI Defense spares its city from a nuclear attack',
  'civ1-enhanced.sdi-defense-spares-cities.description':
    'In the original, SDI Defense only saves the units inside, and the city is still halved.',
  'civ1-enhanced.defectors-stay-veteran.name':
    'Bribed and defecting units stay veteran',
  'civ1-enhanced.defectors-stay-veteran.description':
    'In the original, a unit that changes sides arrives as a new unit and is no longer a veteran.',
  'civ1-enhanced.fixed-research-costs.name':
    'Each advance has a fixed research cost',
  'civ1-enhanced.fixed-research-costs.description':
    'An advance costs more the more advances it needs, however many others you know, so racing to The Republic costs what learning steadily does. Learning every advance costs the same in total. In the original, each advance costs more for every advance you already know.',
  'civ1-enhanced.ages.name':
    'Civilizations move through eight ages as they learn',
  'civ1-enhanced.ages.description':
    'A civilization enters a new age, from the Ancient Age to the Space Age, with the first advance it learns from a later research tier, and you are told when yours does. The original has no ages.',
  'civ1-enhanced.research-cost-by-age.name':
    'Research costs rise with each age, not from 1 AD',
  'civ1-enhanced.research-cost-by-age.description':
    'Research costs half as much in the Ancient Age, rising with each age to three times in the Space Age, and a civilization’s costs rise once it is in the Renaissance if the leader is ahead of schedule. Rushing ahead makes research dearer from then on, even for the advances you skipped. In the original, research costs double from 1 AD, and rise for everyone from then on if the leader is ahead of schedule.',
  // #973
  'civ1-enhanced.starting-advances-count.name':
    'Advances a civilization starts with count',
  'civ1-enhanced.starting-advances-count.description':
    'Every advance a civilization knows, including those it starts the game with or inherits when it comes back, counts toward its power ranking, its chance of pollution and how far the leading civilization is ahead of the game’s schedule, which makes research dearer for everyone, and, unless each advance has a fixed research cost, toward the cost of its next one. In the original, only the advances gained once the game is under way count, so those a civilization starts with don’t make its research dearer.',
  // #1029
  'civ1-enhanced.railroads-in-cities.name': 'Cities can have a Railroad',
  'civ1-enhanced.railroads-in-cities.description':
    'Settlers can build a Railroad on a city’s square, and a unit moves along a railroad for free only between two squares that both have one. In the original, a city can’t have a Railroad, and a unit leaving a railroad moves for free onto any square with a road, so a train enters a city for free and leaves it for a road move.',
  // #1134
  'civ1-enhanced.railroads-for-everyone.name':
    'Every unit moves along a railroad for free',
  'civ1-enhanced.railroads-for-everyone.description':
    'Every unit, a computer player’s or one on a goto too, moves along a railroad for free. In the original, only your own units do, and only when you move them by hand: a unit on a goto, and every computer player’s unit, pays a road move for each step.',
  // #1059
  'civ1-enhanced.settlers-work-together.name':
    'Settlers on the same tile work together',
  'civ1-enhanced.settlers-work-together.description':
    'Settlers doing the same job on a tile share the work, so two finish it in half the time, whether it’s a road, irrigation, a mine or clearing a forest. In the original, each does the whole job alone, and a second one there saves no time.',
  // #847
  'civ1-enhanced.coastal-wonders.name':
    'Only a coastal city can build the Colossus, the Lighthouse, Magellan’s Expedition or Darwin’s Voyage',
  'civ1-enhanced.coastal-wonders.description':
    'In the original, an inland city can build them too.',
  // #1307
  'civ1-enhanced.random-special-resources.name':
    'Special resources, and the shields on Grassland and River, are placed at random',
  'civ1-enhanced.random-special-resources.description':
    'Each square has its own chance of a special resource, and each Grassland or River square of a shield. In the original, they follow a pattern: one special resource in every block of four by four squares, and a shield on about half of the Grassland and River squares, each worked out from where the square is. A special resource on Grassland or River shows once the land is changed, so planting a forest there can bring out Game.',
  // #1630
  'civ1-enhanced.random-huts.name': 'Huts are placed at random',
  'civ1-enhanced.random-huts.description':
    'Each land square has its own chance of a hut, with no two huts within three squares of each other. In the original, huts follow a pattern: at most one in every block of four by four squares, in about half of the blocks, worked out from where the square is.',
  // #655
  'civ1-enhanced.any-hut-outcome.name':
    'A hut gives any of its outcomes, each as likely',
  'civ1-enhanced.any-hut-outcome.description':
    "A hut gives an advance, a city, gold, or mercenaries or barbarians, each as likely, of those it can give where it is. In the original, a hut picks one of four outcomes, each as likely, and gives gold or mercenaries instead when it can't: so gold comes more often, and an advance never on the first turn or after 1000 AD.",
  // #150
  'civ1-enhanced.no-city-disasters.name': 'Cities are spared disasters',
  'civ1-enhanced.no-city-disasters.description':
    'No disaster strikes a city. In the original, after the first 50 turns, a city of size 5 or more, whose owner has another city, can now and then be struck by an earthquake, plague, a flood, a volcano, famine, fire, pirates or riots. Each but the earthquake and the riots is kept away by an improvement: an Aqueduct, City Walls, a Temple, a Granary or Barracks.',
  // #174
  'civ1-enhanced.computer-players-build-wonders.name':
    'Computer players build their own Wonders',
  'civ1-enhanced.computer-players-build-wonders.description':
    'A computer player builds a Wonder in its cities, as you do. In the original, while a person plays, the computer players build none: each turn the game may give one of their cities a Wonder its player has the advance for, more often the higher the level, and on Chieftain only one you could build yourself.',
  'civ1-enhanced.crowding-keeps-city-spacing.name':
    'Computer players settle no nearer than 4 squares to your cities',
  'civ1-enhanced.crowding-keeps-city-spacing.description':
    'Above Chieftain, a computer player that knows fewer advances than you has its Settlers found cities up against yours, but no nearer than 4 squares to any city. In the original, they settle as near as 2 squares, and the nearer they are, the better the land has to be.',
  // #125
  'civ1-enhanced.civil-war-by-captor.name':
    'Any empire can split in civil war, yours too',
  'civ1-enhanced.civil-war-by-captor.description':
    'A civilization with more than 4 cities that loses its capital to a weaker one splits in two: its farthest cities break away as a new civilization, with half the gold, and the two are at war. In the original, only a computer player’s empire splits, and only when it is stronger than you, whoever took the capital.',
  // #1670
  'civ1-enhanced.computer-players-pay-upkeep.name':
    'Computer players pay upkeep for their city improvements',
  'civ1-enhanced.computer-players-pay-upkeep.description':
    'A computer player pays each turn for the upkeep of its city improvements, as you do. In the original, only a person playing pays upkeep: the computer players keep their improvements for nothing.',
  // #1646
  'civ1-enhanced.random-starting-advances.name':
    'Civilizations start with up to three random advances',
  'civ1-enhanced.random-starting-advances.description':
    'Every civilization starts the game knowing up to three advances, picked at random. In the original, nobody does: each start is rated by its land, its continent and how near its neighbors are, and a civilization on a poorer start than the best is given a second Settlers, advances, or both to make up for it.',
  // #1746
  'civ1-enhanced.diplomats-meet-as-at-borders.name':
    'A Diplomat’s meeting with a leader is an ordinary meeting',
  'civ1-enhanced.diplomats-meet-as-at-borders.description':
    'When your Diplomat meets a leader, the talks go as they do when your units meet theirs. In the original, a hostile leader throws your Diplomat out and declares war, and a leader you are at peace with offers the peace again: refuse it, and unless your Senate overrules you, the treaty is over.',
  // #733
  'civ1-enhanced.talks-before-an-empty-city.name':
    'Talks before an empty city can be taken',
  'civ1-enhanced.talks-before-an-empty-city.description':
    'Any unit next to another player’s city with no units in it, ships and aircraft too, meets the city’s owner, so the two of you can talk before the city can be taken. This applies only when one of you is a person, you are not at peace, and you have not talked in the last 16 turns (32 after a treaty). In the original, an empty city is taken without a word.',
  // #1811
  'civ1-enhanced.contact-by-any-unit.name': 'Any unit makes contact',
  'civ1-enhanced.contact-by-any-unit.description':
    'You make contact with another civilization when any of your units is next to one of its units or cities, an empty city included, ships and aircraft too. In the original, only a land unit on land makes contact, and only with a unit on land that isn’t an aircraft.',
  'civ1-enhanced.talks-by-any-unit.name': 'Any unit meets other leaders',
  'civ1-enhanced.talks-by-any-unit.description':
    'Any of your units next to another civilization’s unit meets its leader, and the two of you may talk, as often as the rules allow: ships and aircraft too, and whoever is next to them, at sea or in the air. In the original, only a land unit on land meets anyone, and only a unit on land that isn’t an aircraft.',
  // #1797, #1788
  'civ1-enhanced.audiences-restart-clock.name':
    'A Diplomat’s meeting, or a call to war, counts as a meeting',
  'civ1-enhanced.audiences-restart-clock.description':
    'When your Diplomat is received by a leader, or a leader sends an emissary to ask you to join its war, the wait before your next meeting with them starts again, as it does after any meeting. In the original, it doesn’t, so that leader can meet you again, or be asked for tribute, as soon as before. For a Diplomat, this applies only when a Diplomat’s meeting with a leader is not an ordinary meeting.',
  // #1008: the set, and the choice of level beneath it. The levels and the choice share their names with Civilization
  //  II's (`translations/civ2-barbarians`), and describe what each does in this game.
  'civ1-enhanced.barbarian-activity.name':
    'You choose how active the Barbarians are',
  'civ1-enhanced.barbarian-activity.description':
    'The Barbarians come as often, as soon and in the numbers you choose below. In the original, they are always Active.',
  'civ1-enhanced.barbarian-activity.level.name':
    '$t(civ2-barbarians.activity.name)',
  'civ1-enhanced.barbarian-activity.level.description':
    '$t(civ2-barbarians.activity.description)',
  'civ1-enhanced.barbarian-activity.level.dormant.name':
    '$t(civ2-barbarians.activity.0.name)',
  'civ1-enhanced.barbarian-activity.level.dormant.description':
    'No raiders land and no uprisings break out: Barbarians come only out of goody huts.',
  'civ1-enhanced.barbarian-activity.level.sporadic.name':
    '$t(civ2-barbarians.activity.1.name)',
  'civ1-enhanced.barbarian-activity.level.sporadic.description':
    'Raiders come a little later, half as often and in smaller numbers, and uprisings are half as likely.',
  'civ1-enhanced.barbarian-activity.level.active.name':
    '$t(civ2-barbarians.activity.2.name)',
  'civ1-enhanced.barbarian-activity.level.active.description':
    'As in the original: raiders land every few turns once the Barbarians appear, and grow in numbers as the game goes on.',
  'civ1-enhanced.barbarian-activity.level.fierce.name':
    '$t(civ2-barbarians.activity.3.name)',
  'civ1-enhanced.barbarian-activity.level.fierce.description':
    'Raiders come a little sooner and in greater numbers, and uprisings are larger.',
  'civ1-enhanced.barbarian-activity.level.random.name':
    '$t(civ2-barbarians.activity.random.name)',
  'civ1-enhanced.barbarian-activity.level.random.description':
    '$t(civ2-barbarians.activity.random.description)',
  // A city's builds (#1813).
  'civ1-enhanced.new-cities-build-nothing.name':
    'A new city builds nothing until you choose',
  'civ1-enhanced.new-cities-build-nothing.description':
    'Otherwise, a city you found starts building a defender: the best you can build, or the original’s Warriors, Musketmen or Riflemen.',
  'civ1-enhanced.best-defender-first.name':
    'A new city builds the best defender it can',
  'civ1-enhanced.best-defender-first.description':
    'A city you found starts building the best defender you can build, such as Spearmen once you know Bronze Working. In the original, it starts on Warriors, Musketmen once you know Gunpowder, or Riflemen once you know Conscription, never Spearmen.',
  'civ1-enhanced.units-dont-repeat.name':
    'A city that finishes a unit asks what to build next',
  'civ1-enhanced.units-dont-repeat.description':
    'In the original, a city keeps building the same unit, whatever it is, until you change it. Whichever you choose, you can have a city carry on by locking its production.',
});

// The eight ages (#1076), one for each research tier, named for what each tier holds: `.name` within a sentence, and
//  `.title` on its own.
i18next.addResources('en', 'science', {
  'Age.Ancient.name': 'the Ancient Age',
  'Age.Ancient.title': 'Ancient Age',
  'Age.Classical.name': 'the Classical Age',
  'Age.Classical.title': 'Classical Age',
  'Age.Medieval.name': 'the Medieval Age',
  'Age.Medieval.title': 'Medieval Age',
  'Age.Renaissance.name': 'the Renaissance',
  'Age.Renaissance.title': 'Renaissance',
  'Age.Industrial.name': 'the Industrial Age',
  'Age.Industrial.title': 'Industrial Age',
  'Age.Electric.name': 'the Electric Age',
  'Age.Electric.title': 'Electric Age',
  'Age.Modern.name': 'the Modern Age',
  'Age.Modern.title': 'Modern Age',
  'Age.Space.name': 'the Space Age',
  'Age.Space.title': 'Space Age',
});

// What a build this package's rule holds back says (#959), in the client's words for a held build (`City.Build.Held.*`
//  in `packages/client/translations`), keyed by the rule's id with `:` and `/` as `.`.
i18next.addResources('en', 'default', {
  'City.Build.Held.waiting.civ1-enhanced.city.hold.settlers-until-size-two':
    'Waiting until the city is size 2',
  'City.Build.Held.cannot-complete.civ1-enhanced.city.hold.settlers-until-size-two':
    'Can’t be completed until the city is size 2',
  'City.Build.Held.purchase.civ1-enhanced.city.hold.settlers-until-size-two':
    '{{- item}} can’t be completed until the city is size 2.',
});
