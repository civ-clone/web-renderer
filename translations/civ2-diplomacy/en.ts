import i18next from 'i18next';

// The talks under Civilization II's rules (M2d, #1007), in our own words: what a person may propose in talks they lead
//  (`_own`), the computer player's answers to them (`Answer.<proposal>.<resolution>`, said to the person), the
//  computer player's own proposals and the person's replies to them, and the computer player's lines
//  (`Dialogue.civ2.*`). Keys only: what Civ1's talks already say (`civ1-diplomacy`) is theirs, and isn't changed here.
//  `interaction.for.0` is the player a proposal is made to.
const advance = (path: string): string =>
    `$t({{${path}._}}.name, { "defaultValue": "{{${path}._}}", "ns": "science" })`,
  unit = (path: string): string =>
    `$t({{${path}._}}.name, { "defaultValue": "{{${path}._}}", "ns": "unit" })`,
  plural = (path: string): string =>
    `$t(Generic.civilization-name.plural, { "civilization": "{{${path}.civilization._}}", "ns": "default" })`,
  leader =
    '$t(Generic.leader-name, { "leader": "{{interaction.by.civilization.leader._}}", "ns": "default" })';

i18next.addResources('en', 'diplomacy', {
  // Our emissary, in talks we open from the Foreign Advisor.
  Initiate_own:
    'You send an emissary to $t(Generic.civilization-name.nation, { "civilization": "{{interaction.for.0.civilization._}}", "ns": "default" }).',

  // What we may propose, the menu's first level.
  ProposeAlliance_own: 'Propose an alliance.',
  OfferPeace_own: 'Propose a peace treaty.',
  OfferCeasefire_own: 'Propose a ceasefire.',
  AskAlly_own: 'Ask our ally for help.',
  DemandWithdrawal_own: 'Demand that they withdraw their units from our land.',
  CancelAlliance_own: 'End our alliance.',
  // The favours.
  ExchangeKnowledge_own: `Propose an exchange of advances, for ${advance(
    'interaction.advances.0'
  )}.`,
  JoinWar_own: `Ask them to declare war on the ${plural(
    'interaction.against'
  )}.`,
  ShareMaps_own: 'Offer to share our maps.',
  // The gifts.
  'Gift_own-gold': 'Give them {{interaction.gift.value, number}} gold.',
  'Gift_own-advance': `Give them ${advance('interaction.gift')}.`,
  'Gift_own-unit': `Give them our ${unit('interaction.gift')}.`,

  // Their answers to us. Not to what Civ1's talks have (an audience, peace, an exchange), which read as they always
  //  have.
  // An exchange, or a call for help, they answered by selling us an advance: nothing more is handed over.
  'Answer.AskAlly.Sold': 'You have what you paid for.',
  'Answer.ExchangeKnowledge.Sold': 'You have what you paid for.',
  'Answer.ProposeAlliance.Accept':
    'Agreed. From today our peoples stand together.',
  'Answer.ProposeAlliance.Decline': 'We have no wish to be your allies.',
  'Answer.OfferCeasefire.Accept':
    'Very well. Our armies will hold their ground.',
  'Answer.OfferCeasefire.Decline': 'There will be no ceasefire.',
  'Answer.AskAlly.Accept': 'We will help you, as allies should.',
  'Answer.AskAlly.Decline': 'We cannot spare anything for you now.',
  'Answer.DemandWithdrawal.Accept':
    'Very well. Our units will leave your land.',
  // Said by one with none there, and by one that answers with war and keeps them there: true of both.
  'Answer.DemandWithdrawal.Decline': 'We see nothing that needs withdrawing.',
  'Answer.CancelAlliance.Accept': 'So be it. Our alliance is at an end.',
  'Answer.CancelAlliance.Decline': 'So be it. Our alliance is at an end.',
  'Answer.JoinWar.Accept': 'Very well. We will march against them.',
  'Answer.JoinWar.Decline': 'We have no quarrel with them.',
  'Answer.ShareMaps.Accept': 'Agreed. Here are our maps.',
  'Answer.ShareMaps.Decline': 'Our maps are our own.',
  'Answer.Gift.Accept': 'We accept your gift, and we will remember it.',
  'Answer.Gift.Decline': 'We want nothing from you.',
  'Answer.ProposeAlliance.Lapsed': 'We would agree, but that can no longer be done.',
  'Answer.OfferCeasefire.Lapsed': 'We would agree, but that can no longer be done.',
  'Answer.AskAlly.Lapsed': 'We would agree, but that can no longer be done.',
  'Answer.DemandWithdrawal.Lapsed': 'We would agree, but that can no longer be done.',
  'Answer.CancelAlliance.Lapsed': 'We would agree, but that can no longer be done.',
  'Answer.JoinWar.Lapsed': 'We would agree, but that can no longer be done.',
  'Answer.ShareMaps.Lapsed': 'We would agree, but that can no longer be done.',
  'Answer.Gift.Lapsed': 'We would agree, but that can no longer be done.',
  'Answer.SellAdvance.Lapsed': 'We would agree, but that can no longer be done.',
  'Answer.SellAdvance.Accept': 'A fair price. It is yours.',
  'Answer.SellAdvance.Decline': 'Then you will do without it.',

  // Their proposals.
  ProposeAlliance:
    'Our peoples have much in common. Will you stand with us in an alliance?',
  OfferCeasefire:
    'This war profits neither of us. Will you agree to a ceasefire?',
  AskAlly: 'Our enemies press us hard. Will you help us, as an ally should?',
  DemandWithdrawal: 'Your units are on our land. Withdraw them at once.',
  CancelAlliance: 'Our alliance is at an end.',
  JoinWar: `The ${plural(
    'interaction.against'
  )} are our enemies. Declare war on them, and we will not forget it.`,
  ShareMaps: 'Shall we share what we know of the world?',
  Gift_gold:
    'Take this gift of {{interaction.gift.value, number}} gold, as a token of our goodwill.',
  Gift_advance: `As a token of our goodwill, we will teach you ${advance(
    'interaction.gift'
  )}.`,
  Gift_unit: `Take this ${unit(
    'interaction.gift'
  )}, as a token of our goodwill.`,
  SellAdvance: `We will teach you ${advance(
    'interaction.advance'
  )}, for {{interaction.price.value, number}} gold.`,

  // Our replies to them.
  'Resolution.ProposeAlliance.Accept_own': 'We accept the alliance.',
  'Resolution.ProposeAlliance.Decline_own': 'We prefer to stand alone.',
  'Resolution.OfferCeasefire.Accept_own': 'Agree to the ceasefire.',
  'Resolution.OfferCeasefire.Decline_own': 'The war goes on.',
  'Resolution.AskAlly.Accept_own': 'We will help you.',
  'Resolution.AskAlly.Decline_own': 'We cannot help you.',
  'Resolution.DemandWithdrawal.Accept_own': 'We will withdraw.',
  'Resolution.DemandWithdrawal.Decline_own': 'Our units stay.',
  'Resolution.CancelAlliance.Acknowledge': 'So be it.',
  'Resolution.JoinWar.Accept_own': 'We will join your war.',
  'Resolution.JoinWar.Decline_own': 'We will not fight your war.',
  'Resolution.ShareMaps.Accept_own': 'Share our maps.',
  'Resolution.ShareMaps.Decline_own': 'Keep our maps to ourselves.',
  // A gift carries its kind, so these are as anyone says them.
  'Resolution.Gift.Accept': 'Accept the gift.',
  'Resolution.Gift.Decline': 'Refuse it.',
  'Resolution.SellAdvance.Accept_own':
    'Pay {{interaction.proposal.price.value, number}} gold.',
  'Resolution.SellAdvance.Decline_own': 'The price is too high.',

  // A deal that was agreed to and couldn't be carried out (#2229).
  'Resolution.ProposeAlliance.Lapsed': 'That can no longer be done.',
  'Resolution.OfferCeasefire.Lapsed': 'That can no longer be done.',
  'Resolution.AskAlly.Lapsed': 'That can no longer be done.',
  'Resolution.DemandWithdrawal.Lapsed': 'That can no longer be done.',
  'Resolution.CancelAlliance.Lapsed': 'That can no longer be done.',
  'Resolution.JoinWar.Lapsed': 'That can no longer be done.',
  'Resolution.ShareMaps.Lapsed': 'That can no longer be done.',
  'Resolution.Gift.Lapsed': 'That can no longer be done.',
  'Resolution.SellAdvance.Lapsed': 'That can no longer be done.',

  // What a computer player says that isn't a proposal.
  // Its emissary received, at talks either side opens, the computer player greets the person: one of four, or one of
  //  four if it holds a vendetta against them (#1938).
  'Dialogue.civ2.greeting.0': `The ${plural(
    'interaction.by'
  )} greet the ${plural('interaction.for.0')}.`,
  'Dialogue.civ2.greeting.1': `Welcome. ${leader} of the ${plural(
    'interaction.by'
  )} receives you.`,
  'Dialogue.civ2.greeting.2': `Greetings to the ${plural(
    'interaction.for.0'
  )}, from ${leader} of the ${plural('interaction.by')}.`,
  'Dialogue.civ2.greeting.3': `The ${plural(
    'interaction.by'
  )} are pleased to see you. Let us talk.`,
  'Dialogue.civ2.greeting-vendetta.0': `So, the ${plural(
    'interaction.for.0'
  )} come to us. We have not forgotten your treachery.`,
  'Dialogue.civ2.greeting-vendetta.1': `${leader} receives you, though the ${plural(
    'interaction.by'
  )} trust you no more than before.`,
  'Dialogue.civ2.greeting-vendetta.2': `We remember what the ${plural(
    'interaction.for.0'
  )} did. Be quick about this.`,
  'Dialogue.civ2.greeting-vendetta.3': `You will find no friends here. Say what you must.`,
  // Its welcome once its business is done and no treaty was made: at its own audience by treaty, at talks the person
  //  opens by treaty or, its patience spent, impatient; after a demand of tribute not paid, displeased but keeping any
  //  treaty (#1938).
  'Dialogue.civ2.welcome': `${leader} values the calm between our two nations.`,
  'Dialogue.civ2.welcome-peace': `${leader} values the peace between the ${plural(
    'interaction.by'
  )} and the ${plural('interaction.for.0')}.`,
  'Dialogue.civ2.welcome-ally': `${leader} celebrates the alliance between our peoples.`,
  'Dialogue.civ2.howdy': `We are glad to talk with the ${plural(
    'interaction.for.0'
  )}.`,
  'Dialogue.civ2.howdy-peace': `Friends of the ${plural(
    'interaction.by'
  )} are always welcome. What brings you to us?`,
  'Dialogue.civ2.howdy-ally': `Our allies are always welcome. What can the ${plural(
    'interaction.by'
  )} do for you?`,
  'Dialogue.civ2.impatient': `${leader} will hear you, but do not waste our time.`,
  'Dialogue.civ2.impatient-ally': `Our allies call on us often. What is it now?`,
  'Dialogue.civ2.attitude': `${leader} will remember that the ${plural(
    'interaction.for.0'
  )} refused us.`,
  'Dialogue.civ2.attitude-peace': `Your manner is hard to bear, but ${leader} will keep to our treaty. For now.`,
  'Dialogue.civ2.attitude-ally': `${leader} expected better of our allies.`,
  'Dialogue.civ2.ally-dismissed':
    'You did not pay what an ally owes. Our alliance is at an end.',
  'Dialogue.civ2.war': 'Enough! Our armies march against you. This means war.',
  'Dialogue.civ2.war-continues': 'Then the war goes on.',
  'Dialogue.civ2.ally-taunts':
    'You ask too much of us. We want no more of this alliance.',
  'Dialogue.civ2.senate-forced-ceasefire':
    'Your Senate has overruled you, and agreed to our ceasefire in your name.',
  'Dialogue.civ2.senate-forced-peace':
    'Your Senate has overruled you, and signed our peace treaty in your name.',
  'Dialogue.civ2.help-refused':
    'You refuse to help your ally? Then you are no ally of ours.',
  'Dialogue.civ2.violators-refused':
    'Our units will stay where they are. If you want them gone, come and move them.',
  // Its patience spent, once we've had the chance to propose something, it ends the talks (#1943).
  'Dialogue.civ2.patience': `${leader} can spare you no more time today. We will speak again.`,
  'Dialogue.civ2.patience-ally':
    'That is all we can do for you today, friend. Come back when there is more to say.',
  // After its greeting: its own nuclear weapons, then ours, `.1` when it has none and `.2` when it has some (#1945).
  'Dialogue.civ2.nuclear-weapons':
    'And know that our words carry the weight of nuclear weapons.',
  'Dialogue.civ2.your-nukes.1':
    'We have watched your nuclear arsenal grow with dread. Be rid of those weapons, before they bring ruin on every nation.',
  'Dialogue.civ2.your-nukes.2': `So we both hold the power to destroy. ${leader} will not threaten you with it. Do not threaten us.`,
  // Once a treaty is made, our worst betrayal of another civilization, `interaction.about`: when we are weaker than
  //  them (`-big`) or not (`-small`) (#1944).
  'Denunciation.civ2.notorious-big': `The ${plural(
    'interaction.about'
  )} have not forgotten what you did to them, and nor have we. Remember that ${leader} is no easy prey.`,
  'Denunciation.civ2.notorious-small': `We have heard how you dealt with the ${plural(
    'interaction.about'
  )}. We may be weaker than you, but we would make you pay dearly for the same.`,
  // Its aggression held back by our Great Wall, or without it our United Nations, it curses the Wonder (#1990).
  'Dialogue.civ2.accursed-wall':
    'Were it not for that accursed Great Wall of yours, our armies would already be at your gates.',
  'Dialogue.civ2.accursed-un':
    'You hide behind your accursed United Nations. Were it not for them, our armies would already be at your gates.',
});

// What a person is told of their diplomacy under Civilization II's rules (M2d), by `ui-rules-civ2`'s notices. A
//  civilization not yet met is `.unmet`, and not named (#59).
const the = (path: string): string =>
    `the $t(Generic.civilization-name.plural, { "civilization": "{{${path}.civilization._}}", "ns": "default" })`,
  The = (path: string): string =>
    `The $t(Generic.civilization-name.plural, { "civilization": "{{${path}.civilization._}}", "ns": "default" })`,
  unknown = '$t(Generic.unknown-civilization, { "ns": "default" })',
  Unknown = '$t(Generic.unknown-civilization-start, { "ns": "default" })';

i18next.addResources('en', 'notification', {
  'Diplomacy.ceasefire-expired.title': 'Ceasefire over',
  'Diplomacy.ceasefire-expired.body': `Our ceasefire with ${the(
    'player'
  )} has run out. We are no longer bound by it, and nor are they.`,
  'Diplomacy.ceasefire-expired.unmet.title': 'Ceasefire over',
  'Diplomacy.ceasefire-expired.unmet.body': `Our ceasefire with ${unknown} has run out.`,
  'Diplomacy.alliance-cancelled.title': 'Alliance ended',
  'Diplomacy.alliance-cancelled.body': `${The(
    'player'
  )} have ended our alliance. Our units in their land, and theirs in ours, have been sent home.`,
  'Diplomacy.alliance-cancelled.unmet.title': 'Alliance ended',
  'Diplomacy.alliance-cancelled.unmet.body': `${Unknown} has ended our alliance.`,
  'Diplomacy.alliance-ended.title': 'Alliance ended',
  'Diplomacy.alliance-ended.body': `Our alliance with ${the(
    'player'
  )} is over. Our units in their land, and theirs in ours, have been sent home.`,
  'Diplomacy.alliance-ended.unmet.title': 'Alliance ended',
  'Diplomacy.alliance-ended.unmet.body': `Our alliance with ${unknown} is over.`,
  'Diplomacy.units-withdrawn.title': 'Units withdrawn',
  'Diplomacy.units-withdrawn.body': `${The(
    'player'
  )} have withdrawn their units from our land.`,
  'Diplomacy.units-withdrawn.unmet.title': 'Units withdrawn',
  'Diplomacy.units-withdrawn.unmet.body': `${Unknown} has withdrawn its units from our land.`,
  'Diplomacy.maps-shared.title': 'Maps shared',
  'Diplomacy.maps-shared.body': `We have shared our maps with ${the(
    'player'
  )}, and they theirs with us.`,
  'Diplomacy.maps-shared.unmet.title': 'Maps shared',
  'Diplomacy.maps-shared.unmet.body': `We have shared our maps with ${unknown}.`,
  'Diplomacy.senate-forced-ceasefire.title': 'The Senate',
  'Diplomacy.senate-forced-ceasefire.body': `The Senate has overruled us, and agreed to a ceasefire with ${the(
    'player'
  )}.`,
  'Diplomacy.senate-forced-ceasefire.unmet.title': 'The Senate',
  'Diplomacy.senate-forced-ceasefire.unmet.body': `The Senate has overruled us, and agreed to a ceasefire with ${unknown}.`,
  'Diplomacy.senate-forced-peace.title': 'The Senate',
  'Diplomacy.senate-forced-peace.body': `The Senate has overruled us, and signed a peace treaty with ${the(
    'player'
  )}.`,
  'Diplomacy.senate-forced-peace.unmet.title': 'The Senate',
  'Diplomacy.senate-forced-peace.unmet.body': `The Senate has overruled us, and signed a peace treaty with ${unknown}.`,
  'Diplomacy.refusal-overruled.ceasefire.title': 'Ceasefire',
  'Diplomacy.refusal-overruled.ceasefire.body': `Our refusal counted for nothing: we are now at a ceasefire with ${the(
    'player'
  )}.`,
  'Diplomacy.refusal-overruled.ceasefire.unmet.title': 'Ceasefire',
  'Diplomacy.refusal-overruled.ceasefire.unmet.body': `Our refusal counted for nothing: we are now at a ceasefire with ${unknown}.`,
  'Diplomacy.refusal-overruled.peace.title': 'Peace',
  'Diplomacy.refusal-overruled.peace.body': `Our refusal counted for nothing: we are now at peace with ${the(
    'player'
  )}.`,
  'Diplomacy.refusal-overruled.peace.unmet.title': 'Peace',
  'Diplomacy.refusal-overruled.peace.unmet.body': `Our refusal counted for nothing: we are now at peace with ${unknown}.`,
  'Diplomacy.war-declared.title': 'War',
  'Diplomacy.war-declared.body': `We are now at war with ${the('player')}.`,
  'Diplomacy.war-declared.unmet.title': 'War',
  'Diplomacy.war-declared.unmet.body': `We are now at war with ${unknown}.`,
  'Diplomacy.war-declared-on-us.title': 'War',
  'Diplomacy.war-declared-on-us.body': `${The(
    'player'
  )} have declared war on us!`,
  'Diplomacy.war-declared-on-us.unmet.title': 'War',
  'Diplomacy.war-declared-on-us.unmet.body': `${Unknown} has declared war on us!`,
  'Diplomacy.treaty-broken-by-war.title': `Treaty broken`,
  'Diplomacy.treaty-broken-by-war.body': `${The(
    'player'
  )} have broken their treaty with us, and declared war!`,
  'Diplomacy.treaty-broken-by-war.unmet.title': 'Treaty broken',
  'Diplomacy.treaty-broken-by-war.unmet.body': `${Unknown} has broken its treaty with us, and declared war!`,
  'Diplomacy.ally-joins-war.title': 'War',
  'Diplomacy.ally-joins-war.body': `${The(
    'player'
  )} stand by their allies, and have declared war on us!`,
  'Diplomacy.ally-joins-war.unmet.title': 'War',
  'Diplomacy.ally-joins-war.unmet.body': `${Unknown} stands by its allies, and has declared war on us!`,
  'Diplomacy.ally-joins-our-war.title': 'Allies',
  'Diplomacy.ally-joins-our-war.body': `Our allies ${the(
    'player'
  )} have joined our war.`,
  'Diplomacy.ally-joins-our-war.unmet.title': 'Allies',
  'Diplomacy.ally-joins-our-war.unmet.body': `${Unknown} has joined our war.`,
  'Diplomacy.treaty-broken.title': 'Treaty broken',
  'Diplomacy.treaty-broken.body': `${The(
    'player'
  )} have broken their treaty with us!`,
  'Diplomacy.treaty-broken.unmet.title': 'Treaty broken',
  'Diplomacy.treaty-broken.unmet.body': `${Unknown} has broken its treaty with us!`,
  'Diplomacy.computers-made-peace.title': 'Foreign affairs',
  'Diplomacy.computers-made-peace.body': `Our ambassadors report that ${the(
    'player'
  )} and ${the('other')} have made peace.`,
  'Diplomacy.computers-went-to-war.title': 'Foreign affairs',
  'Diplomacy.computers-went-to-war.body': `Our ambassadors report that ${the(
    'player'
  )} and ${the('other')} are at war.`,
  'Diplomacy.computers-allied.title': 'Foreign affairs',
  'Diplomacy.computers-allied.body': `Our ambassadors report that ${the(
    'player'
  )} and ${the('other')} have formed an alliance.`,
  'Diplomacy.computers-ended-alliance.title': 'Foreign affairs',
  'Diplomacy.computers-ended-alliance.body': `Our ambassadors report that the alliance between ${the(
    'player'
  )} and ${the('other')} is over.`,
  'Diplomacy.contact-lapsed.title': 'Foreign affairs',
  'Diplomacy.contact-lapsed.body': `Our ambassadors report that ${the(
    'player'
  )} and ${the('other')} have lost touch with each other.`,
  'Diplomacy.reputation-restored.title': 'The Eiffel Tower',
  'Diplomacy.reputation-restored.body':
    'The Eiffel Tower wins the world over: our past broken promises count for less.',
  // What an espionage incident came to (M2d part 2), told to the side whose agent it was, then to the other.
  'Diplomacy.incident.attitude.title': 'Incident',
  'Diplomacy.incident.attitude.body': `Our agent’s work has angered ${the(
    'player'
  )}. They think less of us now.`,
  'Diplomacy.incident.attitude.unmet.title': 'Incident',
  'Diplomacy.incident.attitude.unmet.body': `Our agent’s work has angered ${unknown}.`,
  'Diplomacy.incident.terror.title': 'Incident',
  'Diplomacy.incident.terror.body': `${The(
    'player'
  )} call our agent’s work terror, and swear revenge.`,
  'Diplomacy.incident.terror.unmet.title': 'Incident',
  'Diplomacy.incident.terror.unmet.body': `${Unknown} calls our agent’s work terror, and swears revenge.`,
  'Diplomacy.incident.wimp-out.title': 'Incident',
  'Diplomacy.incident.wimp-out.body': `Our allies ${the(
    'player'
  )} resent our agent’s theft, though the alliance holds.`,
  'Diplomacy.incident.wimp-out.unmet.title': 'Incident',
  'Diplomacy.incident.wimp-out.unmet.body': `Our allies resent our agent’s theft, though the alliance holds.`,
  'Diplomacy.incident-against-us.attitude.title': 'Incident',
  'Diplomacy.incident-against-us.attitude.body': `Agents of ${the(
    'player'
  )} have been at work in our land.`,
  'Diplomacy.incident-against-us.attitude.unmet.title': 'Incident',
  'Diplomacy.incident-against-us.attitude.unmet.body':
    'Foreign agents have been at work in our land.',
  'Diplomacy.incident-against-us.terror.title': 'Incident',
  'Diplomacy.incident-against-us.terror.body': `Agents of ${the(
    'player'
  )} have struck at us. We will not forget it.`,
  'Diplomacy.incident-against-us.terror.unmet.title': 'Incident',
  'Diplomacy.incident-against-us.terror.unmet.body':
    'Foreign agents have struck at us. We will not forget it.',
  'Diplomacy.incident-against-us.wimp-out.title': 'Incident',
  'Diplomacy.incident-against-us.wimp-out.body': `Our allies ${the(
    'player'
  )} have been stealing from us.`,
  'Diplomacy.incident-against-us.wimp-out.unmet.title': 'Incident',
  'Diplomacy.incident-against-us.wimp-out.unmet.body':
    'Our allies have been stealing from us.',
  // A Senate's scandal (civ2-government), from an incident or a refused withdrawal.
  'Diplomacy.senate-scandal.title': 'Scandal!',
  'Diplomacy.senate-scandal.body': `Our dealings with ${the(
    'player'
  )} have caused a scandal. The Senate has brought the government down, and we have fallen into Anarchy.`,
  'Diplomacy.senate-scandal.unmet.title': 'Scandal!',
  'Diplomacy.senate-scandal.unmet.body':
    'A scandal has brought the government down, and we have fallen into Anarchy.',
  'Diplomacy.reputations-halved.title': 'The Manhattan Project',
  'Diplomacy.reputations-halved.body':
    'In the shadow of the Manhattan Project, old grievances fade: every civilization’s broken promises count for less.',
});
