# Deals: a table of things two players trade

Trading strategic resources ([#2133](https://github.com/civ-clone/web-renderer/issues/2133)) grew into something wider:
a table where two players each put down what they give, and the deal is made or not as a whole. Everything the talks do
today becomes a deal too, so there is one way for players to agree anything. An add-on can put its own things on the
table.

Every step of [the order below](#in-what-order) is built, the add-on in its own repository,
[plugin-deals](https://github.com/civ-clone/plugin-deals). It isn't offered on civ.one yet.
[What building them changed](#what-building-it-changed) says where the code differs from the first design.

## Where this stands

- **Decided** (2026-12-18):
  - Trading with computer players comes first. Offers between people
    ([#1835](https://github.com/civ-clone/web-renderer/issues/1835),
    [network play](network-play.md#talks-between-two-people)) come after, carrying the same deals.
  - An agreement that runs over time lasts 30 turns to start with, to be tuned once played.
  - Any resource may be traded, not only one both players have discovered.
  - The deal is a new engine concept, in new `core-*` packages, so offers between people can carry a deal without the
    add-on. Several new packages are fine where that is the right shape.
  - **Everything is a term first.** What the talks can do today is rebuilt on deals before the add-on is, and
    `core-diplomacy` may use deals itself.
  - Computer players trade with each other from the start, not only with people.
  - A borrowed resource counts for a player who hasn't discovered it, and shows them nothing: it is the advance that
    shows a resource's deposits.
  - The table's window is a UI package of its own, associated with the add-on.
  - A computer player that opens a meeting raises one thing at a time, as now, to be looked at again once played. What
    it raises can be shown as a message to accept or not, with the deal underneath.
  - The add-on is called **Deals**.
  - Trading anything, and asking for an audience, are an add-on.
  - Under the Civilization rules, with the add-on ticked, a person may ask a computer player for an audience once they
    have an embassy with them. This comes with the add-on, not as a rule of its own.
  - Under the Civilization II rules, with the add-on ticked, the table replaces the meeting menu. It has to do what a
    meeting does today: demand gold or an advance, ask a player to attack another, make peace and exchange knowledge.
  - Being able to add more kinds of term later matters more than any one kind.
- **My readings, not yet agreed:**
  - "war on another player" means one side declares war on a third player, as a computer player's call to arms asks
    today;
  - the names of the packages and classes below.

## The short version

- **A deal** is two lists of terms, one for each player: what each gives. Either list may be empty, so a gift, a demand
  and a trade are all deals.
- **A term** is one thing given: 50 gold, Bronze Working, 1 iron for 30 turns, peace. Each kind of term is a class, and
  rules say when a player may put one down and what giving it does. An add-on adds a kind by adding a class and its
  rules. Strategic resources adds the resource term this way.
- **A term can be left open,** for one side to fill in when the deal is accepted: "an advance of your choice" is how
  exchanging knowledge works.
- **A deal is put as a proposal** inside the engine's existing talks, and answered as any proposal is. Each rule set
  carries out the terms that are its own business (peace, a ceasefire, war) with its own effects, as it does today.
- **Today's talks are rebuilt on it first.** `OfferPeace` becomes a deal with peace on both sides, a demand for tribute
  a deal where one side gives gold, and so on. Nobody playing without the add-on should notice.
- **An agreement** is what is left of an accepted deal whose terms run over time: gold each turn, a resource lent. It is
  saved with the game, carries out its terms each turn, and ends after 30 turns, or sooner.
- **The add-on** lets players put together deals of their own. It brings audiences, how a computer player judges any
  deal, trade between computer players, and the glue that puts the table in each rule set's meetings.

## What is there today

From reading `core-diplomacy`, `library-diplomacy`, `base-diplomacy`, `civ1-diplomacy`, `civ2-diplomacy` and
`simple-ai-client` as they stand now.

- **Talks are a `Negotiation` between two players.** Its steps come from `Step` rules. A proposal is answered with a
  resolution (Accept, Decline, Acknowledge, Abstain), and `Resolved`, `Accepted` and `Declined` rules carry it out.
  Those rules pick out the proposals they handle by class: Civilization's peace rule answers an `OfferPeace`, and
  nothing else. The worker's `Talks` drives a meeting, asking each side with a list of ready-made choices. The page only
  ever picks one of those; nothing on it builds a proposal.
- **Every proposal is one kind of thing**, with at most one fixed thing given back. There are 15: `OfferPeace`,
  `OfferCeasefire`, `ProposeAlliance`, `CancelAlliance`, `CancelTreaty`, `AskAlly`, `DemandWithdrawal`, `DemandTribute`
  (gold or an advance), `ExchangeKnowledge`, `Gift` (gold, an advance or a unit), `SellAdvance`, `ShareMaps`, `JoinWar`,
  `JoinWarWithGift` and `OfferPeaceWithGift`. Nothing lets both sides choose what they give.
- **Nothing is paid each turn, and nothing runs for a set time.** A `Declaration` can take an `Expiry` (a turn number),
  but nothing makes one in the future today. Civilization II's ceasefire ends by flags at the start of a turn.
- **Under Civilization II,** `civ2-diplomacy`'s `talks` is one large closure.
  - The person's menu is a fixed list in a set order. `ProposalAvailable` rules can only take items out of it.
  - The computer's answers branch on each proposal's class, and anything else is declined. Before answering it may ask
    for something in return, such as selling an advance in place of an exchange.
  - The same thing given can have different effects. A war the computer player is hired for is declared quietly, with no
    loss of reputation, and one time in two the target finds out who paid.
  - The computer's agenda is fixed too: call for help, a demand to withdraw, exchange, war on a target, tribute,
    threats, alliance, ceasefire, peace.
  - Its `Step` rules have no ids, so a rule can't replace them by id. A `Step` rule added beside them adds choices.
  - Peace and a ceasefire are made by its own `signPeace` and `signCeasefire`, which also set its flags, attitude and
    patience. A war asked for by another goes through `declareWarFor`, which records who asked.
  - The state of a meeting under way is kept outside the save.
  - A person opens talks from the Intelligence Report, given contact or an embassy.
  - A Senate makes its person accept a computer player's ceasefire or peace, and can stop a war.
- **Under the Civilization rules,** the computer always leads: greeting, exchange of knowledge, a call to end a peace
  with a third player (`CancelTreaty`), tribute, then war or peace, and a call to war of its own. A person can't open
  talks (#1071). A Diplomat's Meet with Leader, or units meeting, open the computer's script. A Republic's or
  Democracy's Senate makes its player accept peace.
- **Accepting a proposal can do more than its name says,** or something else. Accepting a leader's call to war under the
  Civilization rules declares no war: the two make peace, and the person's peace with the enemy ends. Civilization II
  can sign a peace the person refused, for a computer player that owns the Great Wall or the United Nations.
- **Computer players deal with each other,** with no proposals. Under the Civilization rules the two meet, the rules
  decide between peace and war, and a peace swaps an advance each way. Civilization II settles most of it at the start
  of a turn: allies swap advances, and pairs make peace or go to war.
- **Saved games hold past meetings,** with every proposal made in them. The Civilization rules read them back: `lastMet`
  looks for an accepted `OfferPeace`, crusade or tribute, or a Senate's overruling, to say when the two may talk again.
- **Nothing lends part of a resource.** `core-resource`'s `held` adds up the usable deposits a player holds, and is
  nothing at all until they know the resource.
- **A computer player answering for itself** takes the first Accept it is offered (`chooseNegotiationStep` in
  `simple-ai-client`). Civilization II's own answers are what stop it accepting everything today.

## The engine: `core-deal` and `core-diplomacy`

`core-deal` is new. It knows players and rules, and nothing of talks or of any rule set. `core-diplomacy` depends on it
and adds what puts a deal to another player. `core-agreement` keeps a deal's running terms going, and depends on
`core-deal` alone. That way round, nothing depends on itself in a circle.

In `core-deal`:

- **`Term`**: one thing given, from a player to the other. A DataObject, saved by class name. Its subclasses say what is
  given: `GoldTerm` holds an amount. A term may be **open**: it names its kind, and who fills it in on acceptance, the
  giver or the receiver. An open advance term filled in by its receiver is "any advance of mine you lack". Each kind
  says whether it runs over time.
- **`Deal`**: the two players, which of them put it, and each one's terms. Saved.
- **`carryOut(deal)`**: the one way a deal takes effect, in the order below. A rule set can call it without anyone
  having accepted, as where a Senate signs a peace its player refused. It leaves terms that run over time to a rule,
  `DealRuns`.
- **The rules,** one class each, so an add-on or a rule set can add to any of them:
  - `TermInRules(Term class)`: whether the game has this kind of term at all. Civilization has no ceasefire.
  - `TermAvailable(term, deal)`: whether a player may put this term down now, starting with whether the game has its
    kind. Every rule must agree. It is asked of the term itself rather than its kind, as a Senate may allow war on one
    player and not on another.
  - `TermValue(term, player)`: what a term is worth to a player ([below](#how-a-computer-player-judges-a-deal)). It is
    here so that a kind of term can say without needing the add-on.
  - `TermChoices(player, other, Term class)`: the terms of that kind a player could put down, such as each advance they
    know, or each resource they could spare.
  - `TermValid(term, deal)`: whether a term can still be carried out when the deal is accepted: the gold is still there,
    the advance hasn't been learnt since, an open term has something to be filled in from (unless nothing is an answer,
    as with a gift of the giver's choosing).
  - `DealValid(deal)`: whether the terms can go together: the gold terms one player gives add up to no more than their
    treasury, the same advance isn't on twice, a treaty is on both lists and there is only one, and what a player lends
    in all is no more than they can spare.
  - `TermOrder(term, deal)`: when in a deal a term is carried out. Each kind of term answers for itself, so an add-on's
    finds its own place, and a rule set can replace the answer.
  - `DealRuns(deal)`: what becomes of the terms that run over time. `core-agreement` makes an agreement of them.
  - `TermCarriedOut(term, deal)`: what giving it does. Each rule has an id, so a rule set replaces a term's own rule
    with its own (`civ2-diplomacy` making peace its way) rather than adding to it. It is given the whole deal, with who
    put it, as that can matter: a computer player hired for a war goes to it quietly, where a person asked to one
    declares it.

In `core-diplomacy`:

- **`ProposeDeal`**: a `Proposal` holding a `Deal`, made inside a `Negotiation` by whichever side puts it. It also says
  how it is put, as the terms alone don't: a demand for gold and a plea to an ally both have terms on one side only.
  Where it is the price of another proposal, or a concession for one, it names that too.
  - **An offer** can be refused freely.
  - **A request** asks for something for nothing, such as help from an ally.
  - **A demand** asks with a threat behind it. The rule set says what refusing leads to.
  - **A notice** needs no agreement, and is carried out as it is put: ending an alliance.
- **`Lapsed`**: a resolution beside Accept and Decline, for a deal that was accepted but couldn't be carried out. No
  rule for answers hears it: not `Resolved`, `Accepted` or `Declined`. Any of them would take it for a refusal.
  In `core-agreement`, a package of its own:

- **`Agreement`**: the running terms of an accepted deal between two players. It is in a list of its own that the game
  saves, rather than being a `Declaration`: a treaty changes what two players may do to each
  other, and this doesn't. It ends on a count of turns rather than a turn number, as each player's turn starts at a
  different point in a round. War between the two ends it (`base-agreement-ends-at-war`), broken by whoever started it,
  and two at war can't make one unless the same deal brings a treaty.
- **`BrokenAgreement`**: a record, between two players, that one broke an agreement with the other, and when. Saved, so
  a rule set with no reputation of its own (the Civilization rules) has something for a computer player to remember.
- **Its rules:**
  - `TermRuns(term, agreement)`: what a running term does at the start of its giver's turn. Gold each turn pays here.
  - `AgreementEnds(agreement)`: whether an agreement ends now. Terms add their own reasons.
  - `AgreementLength()`: how many of each giver's turns an agreement runs for. 30, until play says otherwise.

### Accepting a deal

Today the Accept is written into the meeting first, and what it does comes after. A deal has to be checked before that,
or one that fell through would still count as accepted: it would warm a computer player's attitude, and hold off the
next meeting by 16 turns. So checking a deal and filling it in is a function of its own in `core-deal`, `settle(deal)`,
and it comes before `carryOut` wherever a deal comes from: a meeting, a notice, a trade between computer players, or a
treaty a Senate signs. In a meeting, both places that run one (the page's worker and the computer players') call it when
a player accepts, and only then record the answer:

1. **Every term is checked** (`TermAvailable` and `TermValid`), and then the deal as a whole (`DealValid`). Where a
   computer player settles on something other than what was asked, it is the deal it settles on that is checked.
2. **Open terms are filled in,** each by whoever it names, from what `TermChoices` gives, leaving out what is already on
   the deal. A pick a computer player makes is its own; a person's is a prompt, as exchanging knowledge is today.
3. **Everything is checked again,** now that every term says exactly what is given. Two open terms could have been
   filled in with the same advance, or something may have changed while a person was picking. If a check fails, here or
   in step 1, nothing is carried out, and a meeting records `Lapsed` in place of the Accept.

**After a lapse,** what comes next is the rule set's steps' to say. Where none of them has an answer, as under the
Civilization rules, the meeting ends, so the same deal is never put again.

On the add-on's table, a computer player checks a deal before judging it, and answers one that fails with a plain
refusal, never a different deal. The refusal doesn't say why, but a person can still work out roughly how much gold it
has, by putting one deal after another, which costs its patience, or by asking what would make each work, which doesn't.
I'd rather that than have people guess. A person whose deal lapses is told only that it couldn't be carried out, where
network play would say why.

Then the Accept is recorded, and what it does follows. A new rule in `core-diplomacy`, `BeforeCarriedOut`, comes first,
for what needs to see how things stood: Civilization II notes a ceasefire that peace is about to end. Then the deal is
carried out (steps 4 and 5), then the rule sets' `Resolved` rules run, and then `Accepted`, which can count on it all
being done.

4. **Terms are carried out in order** (`TermOrder`). Unless a rule set says otherwise: treaties between the two (peace,
   a ceasefire, an alliance) first, then what is handed over (gold, advances, units, maps), then anything to do with a
   third player (war on them, ending a treaty with them), and last the agreement, if any term runs over time. Within
   each group, the terms of the player who put the deal come first, in the order they were put down.
5. **Nothing is carried out that the checks didn't allow for.** What each term needs is checked in step 3, so a term
   that fails while being carried out is a fault, logged as one. There is no undoing the terms before it.

A rule set can replace the checks and the order for its own talks, where they go differently today: a Civilization
leader pays what gold it has for a war, and the other side gets all it was promised; gifts are handed over before the
peace they sweeten.

### Running and ending an agreement

- **Its running terms are carried out at the start of their giver's turn,** starting with the first of their turns to
  start after it is made. The agreement is checked for ending just before.
- **Each giver has a count of their own,** saved with the agreement. It goes up once a turn, however many terms they
  give, and the agreement is checked for ending again straight after. So it ends with the last payment, and nobody can
  break it once it is paid. Where both sides give something that runs, each gives it 30 times. A giver whose count is
  done gives no more, and the agreement ends when every giver's is.
- **A loan starts as the deal is made,** as the borrower may need it at once, and stops when its giver's count is done.
  Gold each turn is first paid at the start of the giver's next turn.
- **It ends,** at once and for every term in it, and both players are told:
  - when its length is up;
  - when the two go to war (`base-agreement-ends-at-war`, as `core-agreement` knows nothing of war), or either is
    destroyed;
  - when a term can't be carried out at the start of its giver's turn: the gold isn't there, or the giver's deposits no
    longer cover what they lend;
  - when either player ends it, on their own turn, from the Agreements report. It's the add-on's own, in the Game menu:
    each agreement running, with what each side gives and for how many more turns.
- **Ending one early, or failing to pay, is breaking an agreement,** and leaves a `BrokenAgreement`. Under Civilization
  II it also counts against the player's reputation, as breaking a treaty does. A computer player that is let down
  thinks worse of the other under either rule set. Without that, a player could take a lump sum for gold each turn and
  then stop paying.
- **Who broke it:** the player who ended it, who didn't pay, or who attacked. A lender whose deposit is lost to a third
  player's attack, or pillaged by one, has broken nothing. Nobody has when its length is up or a player is destroyed.
- **Ending it isn't a treaty ending,** so none of the rule sets' rules for those hear it. `core-agreement` says that it
  ended, and why, and agreements have a notice of their own.
- **A seat the computer is minding** keeps its agreements running: paying and lending are rules, not choices, so nothing
  waits on the player. It ends none of them, and makes no new ones: it puts no deals and takes none, as network play has
  it.
- **Every computer player keeps back the gold its next payments need,** for itself or for a seat it is minding, so it
  doesn't break an agreement by spending it.

### What building it changed

- **The rules hear what a deal was put as.** `TermAvailable`, `TermValid`, `TermOrder` and `TermCarriedOut` are given the
  proposal too (`putAs`, or nothing for a deal nobody put), as the same term can go differently: a Civilization leader's
  gold for a war is paid from what it has, and its gold for peace isn't checked at all.
- **`TermPicked`** is a rule for filling in an open term: given the choices, it answers with the one picked. In an
  exchange of knowledge, it asks the player.
- **An open term can be optional,** for a gift of the giver's choosing, where nothing is an answer.
- **The checks every deal needs are built into `core-deal`** rather than being `DealValid` rules: the same thing isn't
  given twice, and a treaty is on both sides.
- **A notice is accepted like the rest,** by whoever runs the meeting, rather than being carried out as it is put.
- **`answer(resolution)`** in `core-diplomacy` is what both places that run a meeting call. It settles the deal, then
  records the answer (or `Lapsed`), then carries the deal out.
- **An add-on's `TermValid` can't relax another's,** as they must all agree. A rule set that checks less replaces the
  term's own rule by its id, as `civ1-diplomacy` does for its own proposals and no others.

## The kinds of term: `base-deal-term-*`

The concept is `core-deal`. The kinds of term are uses of it, so they are `base-*` packages as the engine's other uses
of a concept are (`base-unit-*`, `base-city-improvement-*`). One package each, so a rule set or an add-on takes only
what it uses.

Each package holds its class, its choices and its check, and where giving it is simple (gold, an advance, maps) what
giving it does. Peace, a ceasefire, an alliance, war and ending a treaty leave that to `base-diplomacy`, which already
has `makePeace` and the like, and which `civ1-diplomacy` and `civ2-diplomacy` replace by rule id with effects of their
own (`signPeace`, `declareWarFor` and the rest). So peace is only ever made once, and the packages depend on each other
one way only: `core-deal`, the terms and `core-diplomacy`, `library-diplomacy`, `base-diplomacy`, then the rule sets.

| Term                           | What giving it does                                                                                        | Runs over time | Used by today's talks |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------- | -------------- | --------------------- |
| Gold                           | Moves the amount from one treasury to the other                                                            | No             | Yes                   |
| An advance                     | The other learns it. May be open                                                                           | No             | Yes                   |
| A unit                         | The unit becomes the other's, in the way the rule set says: Civilization II moves it to their nearest city | No             | Yes                   |
| Maps                           | The other sees every tile the giver has seen                                                               | No             | Yes                   |
| Peace                          | Peace between the two. Both lists must have it, as both sign                                               | No             | Yes                   |
| Ceasefire                      | A ceasefire between the two. Both lists must have it                                                       | No             | Yes                   |
| Alliance                       | An alliance between the two. Both lists must have it                                                       | No             | Yes                   |
| War on a player                | The giver declares war on that third player                                                                | No             | Yes                   |
| Ending a treaty                | The giver ends their peace with a third player, or their alliance with the other                           | No             | Yes                   |
| Withdrawal                     | The giver's units leave the other's land                                                                   | No             | Yes                   |
| A gift of the giver's choosing | Open: the giver fills it in with a term of their own, or nothing                                           | No             | Yes                   |
| Gold each turn                 | Moves the amount at the start of the giver's turn                                                          | Yes            | No                    |
| A strategic resource           | The giver lends an amount of a resource while the agreement runs                                           | Yes            | No                    |
| Joint research                 | Both put gold in each turn, and each gets research worth all of it when the agreement is done              | Yes            | No                    |
| A city                         | The city becomes the other's as it stands                                                                  | No             | No                    |

### Joint research and cities, as built

**Joint research.** Each player puts in an amount every turn. When the agreement is done, each gets research worth
everything both put in. If it ends early, neither gets anything.

- The most either can put in comes to about what the next advance costs whichever of them it costs less.
- A computer player agrees only with the gold for all it would owe. It wants more from a rival it would help to catch up.

**A city** goes with its people, its buildings, its wonders and its giver's units in it. It isn't plundered or damaged as
a captured city is, but what its last owner had going in it ends: disorder or celebration, its build queue and, under the
Civilization II rules, Auto mode and its units' orders. Its units that are away get another home.

- It is handed over before anything else on the deal, so a unit given for it doesn't go back with it.
- A player can't give their capital, or the last city they have.
- The list shows only cities on tiles the other player has found.
- A computer player takes a city for 20 gold a citizen and half of what its buildings cost, less what it doubts of the
  giver. It never gives one. It gives nothing for a city that the same player has given away before, or one could be sold,
  taken back and sold again.

**To settle by playing:** the numbers above; whether one player should have joint research with several others at once, as
they can now; and whether a computer player should ever sell a city.

The resource term lives in `plugin-strategic-resources`, in a package that loads whenever Strategic resources is ticked
and `core-deal` is there, as its `-civ1` and `-civ2` glue does now. That way offers between people can carry a resource
without the add-on.

### A Senate

- **It forces only peace or a ceasefire.** Where a rule set's Senate makes its player accept a peace or a ceasefire
  today, it does so for a deal whose only terms are that peace or ceasefire, on both sides. A deal with anything else on
  it is answered by the player, so a Senate can't be used to force through "peace, and 500 gold to me".
- **It keeps war off the add-on's table.** A player whose Senate would stop it can't put down war on a player of their
  own accord, or ending a treaty with one, and it is checked again when the deal is accepted. A computer player's call
  to war is different: a person can accept one today whatever their Senate thinks. That stays, rebuilt and on the table.

## Lending a resource: a hook in `core-resource`

`held` needs to count what is lent and borrowed, without `core-resource` knowing about deals.

- **A new rule, `ResourceLent(player, Resource)`,** whose answers are added up: negative for what a player lends,
  positive for what they borrow. `held` adds it to what their deposits give. A player who lends 1 iron of their 2 has 1
  left for themselves.
- It is added outside the check of whether a player knows the resource, so what is borrowed counts even for a player who
  hasn't discovered it. It shows them none of its deposits: knowing a resource still comes from its advance.
- The resource term answers it from each running agreement.
- **What a player can lend** is what their own usable deposits give, less what their own units and buildings use, less
  what they lend already in every running agreement. What they borrow can't be lent on. The check when a deal is
  accepted adds up everything the deal lends too, so the same iron can't be promised twice.
- **If the giver's deposits no longer cover what they lend** (one lost to another player, a mine pillaged), agreements
  end at the start of their next turn, the newest first, until what is left is covered. That compares what their own
  deposits give, before any lending, with everything they lend. `held` has the loans taken off already, so comparing
  with that would end sound agreements. Until then the borrower counts it, and the lender may hold less than nothing,
  which counts as being short.
- **They also end if the lender is left short,** with less than their own units and buildings use. A lender can't bring
  that about by building, as a build needs one that is free.
- **The last one is dear.** A computer player lends what it has to spare for little, but wants more for the last it has.
  Otherwise one would lend its last, then borrow it back for more.
- **A player can ask only for resources they have discovered,** embassy or not.
- **Paid for as it runs.** A computer player doesn't pay gold at once for what the other could stop giving, so it offers
  gold each turn for a loan. It asks for as much as it has a use for, not all there is.
- **When an agreement ends,** a borrower who then uses more than they hold is short, with what Strategic resources
  already does about that.

## Rebuilding today's talks on deals

This comes before the add-on, and changes nothing a player sees. It is the largest part of the work, and the part most
likely to break something that works.

- **Each of today's proposals becomes a `ProposeDeal`.** `OfferPeace` extends it, and is made with the deal its rule set
  means by it. The classes stay, as the page words a meeting by them, saved games hold them, and the Civilization rules
  look for them in past meetings.
- **What is given moves to terms.** The parts of the `Resolved` rules that hand something over, or make or end a treaty
  or a war, go through `carryOut`.
- **What an answer means stays where it is.** Patience, attitude, grudges (`Vendetta`), reputation and what refusing
  leads to belong to the meeting, not to the thing given, so they stay in each rule set's rules for answers.
- **A computer player may settle a deal differently from how it was put,** as Civilization II's do today: asked for
  gold, one may give an advance; asked to exchange, it may just give. Its answer carries the deal it settled on, and
  that is what is carried out. On the add-on's table it puts a different deal back instead.
- **Treaties no one accepted,** such as a Senate's, or a peace signed although refused, are the rule set's to make
  itself, as a deal or directly.
- **Declaring war on the other player isn't a deal,** nor is a threat or a greeting. They stay as they are.
- **Old saves load.** A proposal in a saved meeting has no deal. It is history and is never carried out again, so it
  loads without one, and still answers what it held (whose war, how much tribute) from its saved fields.

The same class can mean different things under each rule set, so each has its own table.

Civilization:

| Today                | As a deal                                                             | How it is put |
| -------------------- | --------------------------------------------------------------------- | ------------- |
| `ExchangeKnowledge`  | An advance each way, both open, picked by whoever gets it             | Offer         |
| `CancelTreaty`       | The person ends their peace with that player                          | Request       |
| `DemandTribute`      | Gold or an advance, from the one asked                                | Demand        |
| `OfferPeace`         | Peace on both sides                                                   | Offer         |
| `OfferPeaceWithGift` | Peace on both sides, and the gift from the one offering               | Offer         |
| `JoinWar`            | Peace on both sides, and the person ends their peace with that player | Request       |
| `JoinWarWithGift`    | The same, and the leader's gold                                       | Offer         |

Two computer players making peace, and the peace a Senate signs for its player, aren't put to anyone. The rule set still
makes those itself, with no deal.

`base-diplomacy`'s `meetingDeals` makes these deals, and `civ1-diplomacy`'s `Rules/Deal/terms` says what the Civilization
rules do their own way. A game without those kinds of term puts no deals, and its talks go as they did.

Civilization II:

| Today                                             | As a deal                                                                                          | How it is put |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------- |
| `OfferPeace`, `OfferCeasefire`, `ProposeAlliance` | That treaty on both sides                                                                          | Offer         |
| `ExchangeKnowledge`                               | The person's advance, already named, and an open one from the computer player                      | Offer         |
| `SellAdvance`                                     | An advance on one side, gold on the other                                                          | Offer         |
| `ShareMaps`                                       | Maps on both sides                                                                                 | Offer         |
| `Gift` from the person                            | Gold, an advance or a unit                                                                         | Offer         |
| `Gift` from the computer player                   | An advance or gold; with it, the peace or ceasefire it is a concession for, or the war it pays for | Offer         |
| `JoinWar`                                         | War on that player                                                                                 | Request       |
| `DemandTribute` on its own                        | Gold, or one or two advances                                                                       | Demand        |
| `DemandTribute` or `JoinWar` as a price           | That, as a deal of its own, put before the one it is the price of                                  | Offer         |
| `AskAlly`                                         | A gift of the giver's choosing                                                                     | Request       |
| `DemandWithdrawal`                                | Withdrawal                                                                                         | Demand        |
| `CancelAlliance`                                  | Ending the alliance                                                                                | Notice        |

**A price is paid as it is agreed.** Before it agrees to a peace, an alliance or a war, a Civilization II computer
player may ask for an advance, then gold, then help in a war. Each is handed over there and then, and the talks can
still end without the peace. So each is a deal of its own that knows which proposal it is the price of, and not a term
of one bigger deal. On the add-on's table it is one deal, and nothing is handed over until the whole is agreed.

These come from reading the code, and the code has more cases than a table shows. The first job for each rule set is a
test for every way its talks can end, written against the talks as they are, before any of them is moved.

**How I'd know it is unchanged:** those tests, the diplomacy packages' own and web-renderer's talks tests pass before
and after without being rewritten; games between computer players from the same seeds play out the same, turn for turn,
before and after; and saves from before load and play on. One rule set at a time, Civilization first, as its talks are
smaller.

**Civilization's, done:** its 214 tests from before pass, with nothing they expect changed. 18 games
between computer players (160 turns, from the same seeds, 12 of them under Civilization's talks) had the same meetings,
word for word, and ended the same. So did 6,600 meetings between a computer player and a person set up and answered at
random, with what each gained and lost.

**Civilization II's, done:** its tests from before pass the same way, with more written first for every way its talks can
end. 4,000 meetings set up and answered at random came out the same, with what each gained and lost. Its `Step` rules
have ids, and `lib/talks` gives its own answer to any proposal (`answerTo`) to whoever asks, which is how the add-on
prices a treaty.

**What had to open up.** `civ2-diplomacy`'s menu, answers and agenda were inside one closure, and neither rule set's
`Step` rules had ids. Both need ids, though Civilization's can wait for step 6, the first thing to need them. Civilization
II's agenda and its judgement of peace and war need to be reachable from outside the closure. Done as part of this, the
add-on then has something to put its table in place of.

## How a computer player judges a deal

A computer player answers a deal by weighing what it gets against what it gives. Where that lives:

- **Each kind of term has a value,** from the view of the player who would get it or give it: the `TermValue` rule. The
  add-on answers it for the kinds the game has, and another add-on's kind of term answers for itself. Answers are added
  up, so another add-on can add to a term's worth. Gold is worth its amount. An advance is worth what it would cost to
  research. A resource is worth more to a player short of it, and little to one with plenty. Peace is worth what the
  rule set's own judgement of peace says.
- **Running terms are worth less than their face,** as they may stop: less again from a player with a `BrokenAgreement`,
  or under Civilization II a poor reputation.
- **The rule set adds its view of the other player.** Under Civilization II, attitude, fear and reputation move it, as
  `evaluate.ts` and `formulas.ts` already work them out, and patience runs out after a few declined deals, as it does
  for proposals now. Under the Civilization rules, the values its script already uses to decide on tribute and peace.
- **What saying no would cost counts too.** Giving in to a demand is worth the war it avoids, to a player that fears
  one; a gift is worth the goodwill it buys, which is how a computer player hands over a gift or a sweetener today. The
  rule set says how much each is worth.
- **A floor.** Counting all of that, a computer player never accepts a deal the person puts to it that leaves it worse
  off, however it feels about them, so a person can't wring it dry a term at a time.
- **It may answer with a different deal.** In place of no, it can take a term off, or add one it wants, and put that
  back: "not Bronze Working, but I'll sell it for 100 gold". This replaces Civilization II's asking for something in
  return. The person accepts that deal, or doesn't.
- **It says what would work, if it's asked.** Before putting a deal, a person can ask what would make it work. What it
  would take goes on the table in its place, or it says that nothing would do, and what is in the way. Where Civilization
  II's talks would only name a price once the deal is put, it says that it would want something for it. Asking is no part of
  the talks and costs no patience. If that deal is put next, it is agreed to. With something on only one side of the
  table, what is asked is what they would give for it, or want for it. A one-sided deal that is put is still a present.
  Without an embassy, it never says that gold is what it hasn't got, only that it won't.
- **It makes deals of its own,** where it has something it wants: a resource it is short of, an advance it lacks, peace
  it wants. These go on the table when it holds an audience.
- **If a rule set's talks already decide something,** they still do. The add-on's values are for deals a player puts
  together on the table, and for the deals a computer player puts together itself.

### Computer players trading with each other

With the add-on ticked, they do this from the start.

- **At the start of its turn,** a computer player looks at what it wants most, such as a resource it is short of, and at
  which players it knows could give it. It puts one deal to one of them, and both judge it by the same values as they
  would a person's. No meeting is opened and nobody waits. The deal is judged by both and carried out directly, with no
  `Negotiation`, so it doesn't count as the two having met and leaves nothing in the save but what it did. A seat the
  computer is minding takes no part.
- **Both must come out ahead,** so the floor holds for both. Two at war can only deal in a peace or a ceasefire, with
  whatever goes with it.
- **Not too often.** One deal a turn for each computer player, and a pair that has just refused each other leaves it a
  while. As built, each two look at each other on a fixed turn in every ten, so there is nothing to save. That keeps
  turns quick, and a game's advances from all spreading at once.
- **What a rule set already does between computer players stays,** such as Civilization II's allies swapping advances.
  Advances are the term most likely to change how a game goes. They are traded from the start like the rest, and I'd
  measure games with and without the add-on before it is offered, to set how highly computer players value them.

## The table in meetings

The table is for putting a deal together. Being asked something that only needs a yes or a no doesn't need one.

**When the computer player opens the meeting,** it raises one thing at a time, and each is a message, as now: "Pay us 50
gold", then "Join us against the Zulus", then "Let us make peace". Underneath, each is a deal. The answers are the ones
there are today, to accept or refuse, and one more with the add-on ticked: **Negotiate**, which opens the table with
that deal already on it. Each answer affects what comes next, and you may say yes to one and no to another. A computer
player can still put several terms in one message where it makes sense, such as peace for gold.

**When the person opens the meeting,** they get the table, and lead with a deal of their own. Under the Civilization
rules that is the audience, asked for from the Intelligence Report, given an embassy. `base-diplomacy` already has steps
for a meeting a person leads, which it can build on.

The table shows the person's side, the computer player's side, what each has put down, and Propose, Accept, Decline and
Leave. The computer player's lines (greetings, threats, refusals) stay its own and are shown beside it. If it answers
with a different deal, that stays on the table, as by then the two are negotiating.

**How it is put.** Where only the other side gives anything, the person says whether they are asking or demanding, as
those are separate things to say today, and it goes with the deal. Anything else is an offer. Ending an alliance is a
notice: it goes on the table alone, and is put and done.

By then everything a meeting does is a deal, so the table replaces Civilization II's whole menu, with nothing left
beside it.

**Negotiating leaves the first deal unanswered.** Until the table closes, what the computer player raised has been
neither accepted nor refused, so it costs nothing to open the table. If the two agree something else, that takes its
place. If the person leaves with nothing agreed, they have refused it, with what refusing leads to: for a demand, that
can be war. Either side may put another deal back as often as it likes, until the computer player's patience runs out or
it has nothing better to offer.

## The table on the page

- **Built from what the engine sends.** The worker sends each kind of term the game has (`TermInRules`), and for the
  person's side the choices they may put down (`TermChoices`, less what `TermAvailable` refuses). For the other side it
  doesn't say what is refused, which would tell the person about their Senate. The advances listed are those the other
  has and the person lacks, with or without an embassy, as in the original. An amount of gold may be asked for without
  seeing their treasury, which still takes an embassy. The page adds and takes away terms, and sends the deal back to be
  checked as a whole.
- **Each can see which advances the other has and they lack,** as the table lists them. An open advance term doesn't say
  which it will be until it is filled in.
- **A kind of term the page hasn't seen** shows with its name, from its add-on's translations, and its choices as a
  list. An add-on needs its own window part only for a term with something special to show.
- **The window is a UI package of its own,** used by the add-on in both interfaces. It is not part of the add-on's rules
  package, so offers between people can use the same window when the add-on isn't ticked.

## What it changes in network play

The [talks between two people](network-play.md#talks-between-two-people) design takes one proposal per offer. With this,
an offer holds a deal instead.

- `MakeOffer` carries a deal. As it is sent, the worker checks only the sender's side: what they may offer, and that
  they have it. The receiver's side is checked when they accept, as refusing it earlier would tell the sender what they
  have, such as how much gold.
- "What may be offered" becomes `TermInRules` and `TermAvailable`, rather than a rule of its own.
- Ending an alliance, an order there, becomes a notice: the same thing, put as a deal.
- "One offer of each kind stands" becomes one deal from one player to another: sending another replaces it.
- Peace between two people is still first: a deal with peace on both sides.
- **This reverses a choice there.** That design leaves demands and paying for a war out between people. With deals, a
  demand is a deal where one side gives nothing, and paying for a war is war on one side and gold on the other. Nothing
  makes the other answer either.
- Exchanging knowledge keeps its two halves: an open advance term the receiver fills in when accepting, and one the
  sender is owed and fills in at the start of their turn. That second half is the one term checked late: it is checked
  when the sender fills it in, and if there is nothing left to pick, they are told so, as network play has it.
- Agreements between two people run the same way as with a computer player.
- In play by file ([#2128](https://github.com/civ-clone/web-renderer/issues/2128)), every player would hold a full copy
  of the game, and anyone could look up others' deals in theirs. That conflicts with "only its two players see it", and
  is for the network play design to settle.

**What is built.** People can send each other whole deals with the add-on, and peace without it. What may be on one is
each kind of term's own `TermOffered` rule to say. Joint research needs the sender to have an embassy: how much can go
into it tells what the other's next advance costs. Still to come: an advance left open for the receiver to pick,
alliances and ceasefires between people, and paying one for a war or for ending a treaty.

## Saving

`Term` and its kinds, `Deal`, `ProposeDeal` and `Lapsed` are registered with `core-save-game`, each named so it can't
clash with another class a game loads: `GoldTerm`, not `Gold`. `core-agreement` adds `Agreement` and `BrokenAgreement`
to the game as lists of its own, so a save carries them, with how many times each has run. A save from before the add-on
loads with no agreements.

## Packages

| Package                            | Holds                                                                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `core-deal` (new)                  | `Term`, `Deal`, `settle`, `carryOut` and their rules, `TermValue` among them                                                                                                               |
| `core-diplomacy`                   | `ProposeDeal` and `Lapsed`, and their rules                                                                                                                                                |
| `core-agreement` (new)             | `Agreement`, `BrokenAgreement` and their rules                                                                                                                                             |
| `base-agreement-ends-at-war` (new) | Agreements ending on war                                                                                                                                                                   |
| `base-deal-term-*` (new)           | One kind of term each                                                                                                                                                                      |
| `library-diplomacy`                | Today's proposals, each a `ProposeDeal`                                                                                                                                                    |
| `base-diplomacy`                   | What making each treaty and going to war does                                                                                                                                              |
| `civ1-diplomacy`, `civ2-diplomacy` | Which terms each rule set has, carrying out treaties and war, its Senate, what refusing a demand leads to, and ids on its steps                                                            |
| `simple-ai-client`                 | Running a deal's acceptance in computer players' meetings, passing a deal to whoever judges it, and keeping back gold for agreements                                                       |
| `core-resource`                    | `ResourceLent`, and `held` counting it                                                                                                                                                     |
| `core-save-game`                   | The new classes                                                                                                                                                                            |
| `plugin-deals` (new repository)    | `deals`: audiences, values, the computer's answers and its own deals; `deals-civ1`, `deals-civ2`: the glue that puts the table in each rule set's meetings; `ui-deals`: the table's window |
| `plugin-strategic-resources`       | New `strategic-resources-deals`: the resource term, and `strategic-resources-table`: asking for one on the table                                                                           |
| web-renderer                       | Sending terms and taking deals back in the worker; the add-on in New Game                                                                                                                  |

The engine packages are released as each step is ready.

## In what order

1. `core-deal`, `ProposeDeal`, and a term for everything today's talks do, tested in the engine alone.
2. The Civilization rules' talks rebuilt on deals, with no change a player would notice.
3. Civilization II's the same way, opened up for the add-on.
4. Agreements: gold each turn, `ResourceLent` and the resource term.
5. The add-on under Civilization II: the table, the computer players' answers, and their trading with each other.
6. The add-on under the Civilization rules, with the audience a person can ask for.
7. Offers between people, with network play.
8. Research agreements, then cities.

Steps 1 to 3 are for the engine and can be released as they are done. Trading resources, where this started, arrives
with step 5.

Each step is played, and the computer players' trading checked over a run of games, before the next.
