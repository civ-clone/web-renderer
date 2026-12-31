# Network play between browsers: rooms, links and transports

How two or more browsers play one game with no game server: one player's page hosts a _room_, and the others join it
from a link. This is the design for the connecting part of [#162](https://github.com/civ-clone/web-renderer/issues/162),
with the sources it rests on, and a record of the proof of concept that shows it working.

Checked on 2026-12-08; where it stands and what is next were brought up to date on 2026-12-29. Numbers in square
brackets are the [references](#references) at the end. Where a source says less than is commonly claimed for it,
that is said here.

## Where this stands

- **Designed:** the link, the rendezvous (signalling), the connection, the wire format and the transport, as a library
  that knows nothing about any game.
- **Built, as a proof of concept:** that library, `link-room`, and a multiplayer card game on top of it, in
  [dom111/js-shithead](https://github.com/dom111/js-shithead) and playable at
  [shithead.pixolium.co.uk](https://shithead.pixolium.co.uk) and
  [dom111.github.io/js-shithead](https://dom111.github.io/js-shithead/). The library is now its own repository,
  [dom111/link-room](https://github.com/dom111/link-room), and on npm.
- **Since 0.2.0 the library also says how each connection is doing** (a heartbeat, and a peer that is `connected`,
  `unsteady` or `closed`), **and knows a page that comes back** (a key the page keeps for the tab, so the host sees
  the same member and can give it its place again). The card game uses both: a player whose connection goes gets
  their seat back.
- **A first cut in civ.one, behind `?multiplayer=1`** (`?p2p=1` until 2026-12-30, which still works):
  civ-clone/web-renderer#1798, merged and not offered in any menu without the flag. The host's page shows a link and relays between the worker and each guest; the worker gives each guest's
  seat a transport and a client of its own, so the visibility filter that serves the local player serves them; a guest's
  page has no worker. In that first cut a guest whose connection went was waited for, then played by the computer until
  they were back; that has since changed (the game waits, and is offered as a file, below). What it doesn't do yet is in
  civ-clone/web-renderer#1830. It also has no setting yet for ICE servers or the rendezvous, and doesn't keep the host's
  signing key, so a host that loads its page again makes a new link.
- **Played by hand in civ.one:** a Chrome host and a Firefox guest on one machine, past turn 80.
- **Talks between two people are built in part** ([below](#talks-between-two-people)): one sends an offer and the other
  answers it on their own turn. Without a plugin, the offer is peace. With the Deals add-on, it can be a
  whole deal ([diplomacy-deals.md](diplomacy-deals.md)).
- **One game, live and by file, behind the same flag** ([below](#passing-a-game-on-as-a-file)): the steps of
  [#2128](https://github.com/civ-clone/web-renderer/issues/2128) are built, but for one thing it asks for: a page
  that joins a game live isn't yet warned of an older or a split copy, as a page opening a file is
  ([What is next](#what-is-next)). What is built:
  - a game passed between people as a file, each playing their turn at a page of their own with nothing connected,
    or taking turns at one page;
  - a game hosted from a file, with each person's seat played from this page, from a link, or away;
  - a name for everybody, kept in the browser;
  - a full copy of the game for everybody who is joined, kept up to date each round, so a guest carries on from
    theirs if the host goes;
  - a guest whose connection goes being waited for, and the game offered to pass on to them as a file;
  - the computer playing for somebody who has stopped, once the others agree;
  - a person whose civilization is destroyed being told so while the game goes on for the rest;
  - a game that ends being offered as a file for each of those who are away, each seeing their own ending.
- **Run in a browser for most of it, by script:** two or three pages of one Chrome through a game by file, taking turns
  at one page, the vote, going from live to a file, the host being lost, and an ended game's file. Three follow-ups
  (kept notices for a guest who has gone, a guest asking for the vote, and the last small fixes to names) and the
  destroyed-person ending were checked by their test suites only.
- **Shown by its tests:** three isolated browser contexts of one Chromium, sharing nothing but the link, find each
  other through a WebTorrent tracker run locally, connect over real WebRTC data channels, and play a game to its end,
  with none of them sent another's hand. A live run through the public trackers and public STUN servers, also on one
  machine, joined in about half a second.
- **Shown between two networks, once:** a headless Chromium on a home connection, behind a NAT, and a Node peer on a
  server with a public address found each other through the public trackers and played a whole game, hosted each way
  round in turn. Joining took a second or less.
- **Shown once, or only in part:** two peers that are _both_ behind NATs, which is the usual case between friends and
  the one that can fail, connected the once it was tried; on one LAN a laptop connected and a phone didn't; Firefox
  has only been a guest in civ.one, on one machine ([Limits](#limits)).
- **Not shown:** Safari, and two home networks. That still needs two people on two home networks
  ([Trying it](#trying-it)).

## The menu

With `?multiplayer=1`, either interface's main menu has **Multiplayer**, which asks how:

| Way                                     | What it does                                                                                                                        |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Host a game in this browser             | Opens a room and shows its link. Nothing is connected to before this is chosen, and the same room is shown the next time            |
| Make a game on a server                 | Asks for a server's address, and goes to that server's page to set the game up                                                      |
| Take turns, by file or on this computer | The game setup, with two of its seats people's. As each turn ends, the game is passed on at the same page or as a file              |
| Join with a link                        | Asks for the link and goes to it: to another page like this one, or to a server's own page, so that page and engine are one version |
| Open a game file you were sent          | A file to choose, as Load game has it                                                                                               |

A link opened from anywhere else joins its game without the menu, and a file opens from Load game without the flag.

Making a game on a server is done at the server's own page, with its key: [dedicated-host.md](dedicated-host.md#from-the-page)
says how, and what whoever runs one has to allow.

## What is next

In the order I'd take them:

**To decide, before any of it is offered without the flag**

- **Whether to offer it.** Every part is merged and reaches civ.one, but starting, hosting or joining such a game takes
  `?multiplayer=1` in the address (a file somebody is sent opens without it). Taking the flag away is a decision, not a piece of
  work.
- **Two people on two home networks, by hand,** which has not been done in civ.one ([Limits](#limits)): it is the
  case that can fail, and Safari and a Firefox host are untried.
- **A relay (TURN), and whether to run a rendezvous of my own after all**
  ([#163](https://github.com/civ-clone/web-renderer/issues/163)): without a relay some pairs of networks never
  connect, and play by file is then the only way for them. A relay is a server to pay for.
- **Whether a seat the computer was voted to play counts as a person** for the destroyed ending
  ([#2506](https://github.com/civ-clone/web-renderer/issues/2506)), and the choices I made inside the ruling on the
  vote, listed on [#2128](https://github.com/civ-clone/web-renderer/issues/2128).

**To build**

- **Taking a seat that is away while the game is live,** without the host loading the game again
  ([#2469](https://github.com/civ-clone/web-renderer/issues/2469)).
- **The host's link surviving a reload:** the host's signing key isn't kept with the game, so a host that loads its
  page again has a new link to send ([#163](https://github.com/civ-clone/web-renderer/issues/163)). A lobby is in
  the same issue.
- **A setting for ICE servers and the rendezvous** ([#162](https://github.com/civ-clone/web-renderer/issues/162)).
- **More of talks between two people** without the Deals add-on, where the offer is peace alone: exchanging
  knowledge and gifts of gold and advances under both rule sets; a ceasefire, an alliance, gifts of units, maps and
  the order that ends an alliance under Civilization II, once what its multiplayer edition offered is checked
  ([question 10](#questions), [#1835](https://github.com/civ-clone/web-renderer/issues/1835),
  [#164](https://github.com/civ-clone/web-renderer/issues/164)). And the computer answering for a seat it is
  minding ([#1855](https://github.com/civ-clone/web-renderer/issues/1855)).
- **A guest asking for the computer to play for somebody who plays by file,** which only the page the game stops
  at can do ([#2469](https://github.com/civ-clone/web-renderer/issues/2469)), and a guest's page comparing the
  game's history as it joins and as its copy arrives, to warn of an older or a split copy as opening a file does.
- **Small points from the reviews,** none of which stops a game:
  [#1830](https://github.com/civ-clone/web-renderer/issues/1830),
  [#2424](https://github.com/civ-clone/web-renderer/issues/2424),
  [#2436](https://github.com/civ-clone/web-renderer/issues/2436),
  [#2444](https://github.com/civ-clone/web-renderer/issues/2444),
  [#2462](https://github.com/civ-clone/web-renderer/issues/2462) and
  [#2505](https://github.com/civ-clone/web-renderer/issues/2505).
- **A dedicated host, where no player holds the engine**
  ([#165](https://github.com/civ-clone/web-renderer/issues/165)): a first version is built, and runs nowhere yet
  ([dedicated-host.md](dedicated-host.md)).

## The short version

1. The host's page makes a random 128-bit secret and a signing key, and puts the secret and the key's id in a link's
   fragment: `https://civ.one/#room=k3J….ufz…&v=2`.
2. Both sides derive two things from the secret: a 20-byte _topic_ to meet under, and a key.
3. They meet at a _rendezvous_: by default public WebTorrent trackers and Nostr relays together, any one of which
   passes one sealed message each way and then plays no further part. They can be swapped for a relay of one's own, or
   anything else that can carry two strings.
4. Those two messages are the WebRTC offer and answer, encrypted with the key, so the rendezvous can neither read nor
   alter them. The answer is also signed by the host, so nobody else who has the link can answer in its place.
5. The browsers connect directly, using STUN servers (configurable) to learn their own public addresses.
6. Over the connection runs one ordered, reliable data channel carrying framed messages, and over that a transport with
   the same shape as the one the page and the worker already speak.

The host's worker stays the only engine, as the spec on [#38](https://github.com/civ-clone/web-renderer/issues/38)
decided: a joiner's page is a view that is only ever sent its own player's data.

## STUN is not what carries the link

I started from wanting a room joined by a link, with a STUN server for the traffic to route through. Those are two
different jobs, and the second isn't STUN's, so the design has one more part than that.

- **STUN** tells a browser what its address looks like from outside its NAT [1]. It is a question and an answer between
  one browser and the server. It doesn't introduce two browsers to each other, and on its own it isn't a way through a
  NAT: the RFC says as much in its abstract [1].
- **ICE** is the procedure that gathers the addresses a browser might be reached at (its own, the ones STUN reported,
  and any relay's) and tries them in pairs until one works [2].
- **TURN** is a relay for when no direct pair works [3]. It carries all the traffic, so somebody pays for it.
- **Signalling** is how the two browsers swap their lists of addresses, and the keys' fingerprints, before they can
  talk to each other at all. WebRTC leaves it to the application: JSEP says the signalling model is "left entirely up
  to the application" [4], and the W3C specification speaks of a channel "provided by unspecified means" [5].

So a link that just works needs somewhere for the two browsers to meet. The plan in #162 avoided that with a
copy-and-paste step: the link carried the host's offer, and the joiner sent an answer code back by hand. That works
with no infrastructure at all, but it is one link out _and one code back_ for every player, and the offer in a link
goes stale. This design replaces it with a rendezvous. Pasting stays possible in principle, as one more kind of
rendezvous, though it isn't built and wouldn't be #162's flow ([below](#where-they-meet-a-pluggable-rendezvous-trackers-and-relays-by-default)).

## Choices, and what they rest on

### Who holds the game: the host, alone

The game exists in one place and everyone else is sent what they may see. This is the client/server model [6] with
one of the players' machines as the server, the arrangement first-person shooters called a listen server. The
alternatives don't fit a game with hidden information and a single-threaded engine:

- **Deterministic lockstep**, where every machine runs the whole simulation and only commands cross [7], gives every
  player the whole map. It is how real-time strategy games fitted thousands of units down a modem, and it is why they
  have map hacks. It would also need the engine to be bit-for-bit deterministic across browsers.
- **Rollback** [8] is lockstep with prediction, for games where a frame of delay matters. A turn-based game has no use
  for it.
- **No trusted party at all**, with cryptography standing in for one, is possible for card games ("mental poker" [9])
  and is far beyond what a game among friends needs.

Freeciv, the nearest relative, is built the same way round: its server does almost all the calculating, never sends a
client a tile that player hasn't discovered, and sends city and terrain updates only to players who can see the tile
[10].

The cost is the one #162 already records as accepted: the host's browser holds everything, so the host could look or
cheat, and the join screen is to say so: for now only the host's window says where the game is. Only a dedicated host
([#165](https://github.com/civ-clone/web-renderer/issues/165)) removes that.

### Shape: a star

Each joiner has one connection, to the host. Joiners never connect to each other: they have nothing to say to each
other that the host shouldn't see first, and a full mesh would need every pair of networks to be connectable rather
than every joiner's with the host's.

### Where they meet: a pluggable rendezvous, trackers and relays by default

What a rendezvous must do is small: let the host be found under a topic, carry an offer to it, and carry the answer
back. The library puts that behind one interface (`Signaller`: `listen` and `offer`), so the choice below can change
without anything above it noticing.

| Rendezvous                           | Needs                               | For                                                                 | Against                                                                                               |
| ------------------------------------ | ----------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **WebTorrent trackers** [11]         | nothing: public ones exist          | No account, no server, several independent operators, tiny protocol | No written specification; public ones come and go; they see IP addresses and the topic                |
| Paste offer and answer by hand       | nothing at all                      | Works when everything else is blocked                               | Not built; two codes to carry for every joiner (see below)                                            |
| A relay of one's own (same protocol) | a small always-on WebSocket service | Under one's own control; `bittorrent-tracker` runs as one [11]      | Something to host and keep up                                                                         |
| PeerJS cloud [12]                    | nothing                             | Simple                                                              | One operator; its own page suggests hosting your own for production                                   |
| **Nostr relays**, MQTT brokers [13]  | nothing                             | Many operators                                                      | Heavier clients (signatures, a broker protocol); the public MQTT brokers are offered for testing only |
| `BroadcastChannel`                   | nothing                             | Tests, and trying things in two tabs                                | Same browser only                                                                                     |

The library began with trackers alone, and now meets at trackers and Nostr relays together by default, with MQTT
brokers to be named by whoever wants them. What changed my mind was a work laptop: its network monitoring cut off a
tracker, and a filter that knows what a torrent tracker is knows every public one. A relay or a broker is an ordinary
WebSocket service to such a filter. With the trackers refused in the browser, a game on each deployed page was still
joined in about a second through the relays. The public MQTT brokers carry a room as well, and aren't defaults
because their owners offer them for testing only. A page is told how many meeting places it has, so it says something
only when it has none.

The tracker protocol came first, for three reasons. It needs nothing hosted. The same client works against a
public tracker and against one run privately, so "use your own" is a setting and not a second implementation. And a
tracker's key is a 20-byte info-hash, which is exactly what a hash of the room's secret can be.

How it is used: a tracker keeps, for each info-hash, the peers that have announced under it. An announce may carry
WebRTC offers, and the tracker hands each one to some other peer in that swarm; an announce carrying an `answer` and a
`to_peer_id` is handed to that peer. That is all [11]. Here the host only answers and a joiner only offers. Because the
tracker, not the sender, picks who gets an offer, a joiner sends the same sealed offer five times over in one announce:
up to five other peers, picked at random, get a copy, and everyone but the host ignores it. The announce is repeated
every five seconds until the host answers, which also covers a swarm with more than five others waiting. A joiner leaves the
swarm once connected, so it should stay small, though I haven't measured one. There is no written specification (the
reference implementation's README still says a BEP is "forthcoming"), so the client follows the reference server's code
and is tested against that server.

[Trystero](https://github.com/dmotz/trystero) [13] is the established library in this space, and using it instead of
writing anything is a real option. It too encrypts what goes through the rendezvous with a key made from a shared secret, supports the
same trackers and more, and by its README now has host roles and identities checked against the connection's
fingerprint. What it doesn't have is the star: by its documentation a small room (up to seven, by default) is a full
mesh, and a larger one passes messages along through other peers. In a mesh every pair of networks has to be
connectable, where this design needs only each joiner's with the host's. That, and how little of it is needed here, is why the proof of concept is its
own code. Its design was the model for sealing offers, and its tracker list was one of the two sources for the
defaults. I read its README and documentation, not its implementation.

**Pasting, if it were wanted.** With the interface as built, the joiner makes the offer, so a paste would be: the link
out, an offer code back to the host, and an answer code out again. That is one more trip than #162's flow, where the
link itself carried the host's offer. Getting that flow back would mean a second mode in which the host offers. Neither
is built.

### The link, and why the rendezvous needn't be trusted

A WebRTC connection is encrypted with keys the two browsers make themselves, and each learns the other's key
fingerprint from the offer and answer [14]. So whoever carries the offer and answer can swap the fingerprints and sit
in the middle; RFC 8827 says exactly this of a signalling server [14], and RFC 8826 says the defence is to authenticate
the far end by some other route [15]. With a public tracker in that position, it matters.

The link is the other route. It has two jobs, because there are two parties not to trust: the rendezvous, and the
other guests.

- The secret is 16 random bytes, in the link's **fragment**. A fragment isn't sent in the HTTP request for the page
  [16], so the page's server never sees it. (It is still in the browser's history, and anyone the link is forwarded to
  has it: the link is the invitation, and should be treated like one.)
- From the secret, HKDF [17] derives the topic and an AES-256-GCM key, with the application's id as salt so two
  applications never share a topic. The tracker sees the topic, and can't get from it to the secret or the key.
- The offer and the answer are sealed with that key before they go to the rendezvous, and the direction is bound in, so
  an offer can't be played back as an answer. What arrives was sent by somebody who has the link, or fails to open
  and is dropped.
- That key is every guest's, so by itself it can't say which link-holder is the host. A tracker hands a joiner's offer
  to other peers in the swarm, and a guest who stayed there could answer it first, connect to the newcomer as "the
  host", join the real host in the newcomer's place, and read everything that seat is sent. So the host also has a
  signing key (ECDSA P-256) of its own. The link carries a 128-bit hash of its public half next to the secret, and the
  host signs each answer over the offer it answers and the description it answers with, key fingerprint included. A
  joiner takes no answer that key didn't sign. This is the same idea as RFC 8826's out-of-band key verification [15],
  with the link as the band. A test has a second link-holder answer ahead of the host three ways, and none is believed.

What that buys: the rendezvous learns that some IP addresses met under some topic, and nothing else. It can refuse to
carry messages. It can play back an offer it has seen: the host gives the answer it gave before while it remembers it (two
minutes), and after that makes a connection that never opens, unless the offer was a member's (all of civ.one's are), which
isn't answered again. In a room with a limit, such a connection holds a place for ten
seconds before the next joiner may take it, so a tracker that kept at it could keep a nearly full room full. None of
that is more than refusing to carry
messages already achieves. It can't read the game or join it.

What it doesn't buy:

- Anyone who has the link can join, until the room is full or stops listening. civ.one's room takes six and goes on
  listening through the game, so a stranger with the link who connects after it has started gets no seat in it, and is
  counted among those to seat in the host's next game.
- Anyone who has the link can also sit in the swarm and open the offers of those who join later, which hold their IP
  addresses. They can't answer them as the host, and the game's own traffic never goes that way.
- A link-holder can keep others out of a room with a limit. They can take its places by joining, as anyone with the
  link may. They can also send the host offers without end, each holding a place for ten seconds: a joiner already
  part-way in keeps its place (there is a test), but one who arrives while the places are held is told the room is
  full. The answers the host remembers are bounded (the last 256, with one warning), so a flood costs it work, not
  memory, and nothing is rate limited. A room that has to shut somebody out needs a new link.
- A host that reloads its page has a new signing key unless it kept the old one, so old links stop working; rejoining
  ([#163](https://github.com/civ-clone/web-renderer/issues/163)) will want the key kept with the game.

WebCrypto is only available on HTTPS pages and on `localhost` [18], which civ.one and the dev server both are.

### Connecting: all candidates in one message, and configurable ICE servers

Each side waits until its candidates have been gathered (`iceGatheringState` becoming `complete` [5]) and then sends
its whole description once, rather than trickling candidates as they are found [19]. That costs a moment at the start,
and means a rendezvous has to carry exactly two strings, which is what lets it be a tracker. Gathering is capped at
four seconds, so one STUN server that doesn't answer delays a join without preventing it, provided another did answer:
candidates found after the cap are never sent, so if no STUN server answers in time, the only peers that will connect
are those on one network, or where one end can be reached directly at its own address. That path hasn't been exercised.

The ICE servers are whatever `RTCConfiguration` is passed in [5]: `iceServers` takes STUN and TURN addresses, with
credentials for TURN. The default is two public STUN servers:

- `stun:stun.l.google.com:19302`, which a 2013 article on Google's web.dev describes as run "for testing" [20]. I found
  no terms for it;
- `stun:stun.cloudflare.com:3478`, which Cloudflare's documentation calls "free and unlimited" [21].

Neither is a promise, which is why it's a setting. A TURN server goes in the same setting, as a JSON list with its username and credential. I ran one to check (the npm package `node-turn`, on this machine only): with two browsers allowed relayed candidates and nothing else, a game played to its end through the card game's page as it is, both ends on relay addresses, and with no TURN server in the setting the same join failed. So the setting needs nothing else. It doesn't show a relay getting between two real networks, as everything was on one machine.

The rendezvous addresses are a setting too. They have to match on both sides, so when the host changes them the link
carries them (`&via=…`). ICE servers don't have to match and may carry credentials, so the library never puts them in
a link.

### The wire: frames, a codec and backpressure

- **One channel**, ordered and reliable, which is what `createDataChannel` gives unless asked otherwise [5] (the kind
  RFC 8832 calls `DATA_CHANNEL_RELIABLE` [22]), agreed by both sides beforehand.
- **Frames of at most 16 KiB.** How large one data-channel message may be depends on both browsers: RFC 8841 makes 64K
  the limit when none is negotiated [24], Chromium reported 256 KiB in the live run, and MDN now says most browsers
  manage that [25]. RFC 8831 separately advises keeping to 16 KB while message interleaving isn't supported, so that
  one large message doesn't hold up the rest [23]. 16 KiB is within every limit a browser is known to
  give. A peer may still advertise a smaller one (`max-message-size`), which the library doesn't read: none has been
  seen to. A message is split into frames and put back together, so a large `gameData` snapshot is one message to
  the code above. A peer that sends a message over 16 MiB, or never ends one, is cut off, and each frame is
  counted for what it costs to hold and not only what it carries, so a guest can't fill the host's memory with one
  message. Sending one over the limit is an error where it is sent.
- **A codec** turns a message into bytes. JSON is the default, and it loses what `JSON.stringify` loses. For civ.one
  that includes `Infinity` (a `CityBuild`'s cost when nothing is being built), which is why #162 already asks for every
  payload to be round-tripped and compared before the wire is trusted. The codec is where the fix went: civ.one passes
  its own (`packages/network/lib/codec.ts`), which sends `undefined`, `NaN`, the infinities and a negative zero as
  stand-ins and puts them back at the far end.
- **Backpressure.** `send` on a data channel only queues, and throws when the buffer is full [5]. Frames are held back
  while `bufferedAmount` is high and released on `bufferedamountlow` [5].

### The transport: the shape civ.one already has

The top layer is `send`, `receive`, `receiveOnce`, `request` and `reply` on named channels: the same five methods as
`@civ-clone/core-data-client`'s `Transport`, with an `answer` that replies to each request on a channel. A message is
`{ channel, data }` and a request adds an `id`. The names match and the details don't: civ.one's `request` takes a
`Request` object, and its replies and failures are enveloped differently.

civ.one doesn't use that layer. Its own `AbstractTransport` already does requests, silence timeouts and failures, and
leaves `post`, `receive` and `receiveOnce` to a subclass, which also reports each message that arrives with `heard()`.
So the join is one layer lower, at the _pipe_ (whole messages, in order, to one peer). A guest's page keeps the
transport it has, and a `GuestWorker` stands where its worker would, passing each message along the pipe. The host's
page (`hostGames`) passes what each guest and their seat say to each other inside the worker's `remote` channel, and
in the worker each remote seat has a `RemoteSeatTransport`, an `AbstractTransport` whose `post` goes out on that
channel. The library's own transport is for applications that haven't one, which is what the card game uses.

## The library

[`link-room`](https://github.com/dom111/link-room), on npm as `link-room`; TypeScript, with one runtime dependency,
`@noble/secp256k1`, for the signatures Nostr relays ask for, which browsers can't make.

| Layer      | Module                  | What it is                                                                              |
| ---------- | ----------------------- | --------------------------------------------------------------------------------------- |
| Link       | `link.ts`               | Make and read room links; derive the topic and key; seal and unseal; sign and verify    |
| Rendezvous | `signalling/*`          | `Signaller`; tracker, Nostr, MQTT and `BroadcastChannel` signallers; `signallerFor()`   |
| Room       | `room.ts`               | `hostRoom` (listen, answer, hand over each peer) and `joinRoom` (offer, retry, connect) |
| Wire       | `framing.ts`, `pipe.ts` | `FramedPipe` over a data channel; `MessagePipe`; an in-memory pair; the codec           |
| Transport  | `transport.ts`          | Channels and requests over any pipe                                                     |

```ts
// Host
const room = await hostRoom({
  appId: 'civ.one',
  signaller: new TrackerSignaller(publicTrackers),
  rtcConfiguration: { iceServers: [{ urls: 'stun:stun.example.org' }] },
  onPeer: (peer) => seatFor(peer), // a MessagePipe
});
const link = roomLink(location.origin + location.pathname, {
  secret: room.secret,
  host: room.host,
});

// Joiner
const { secret, host, version } = readRoomLink(location.href)!;
const peer = await joinRoom({
  appId: 'civ.one',
  secret,
  host,
  version, // what the link says of its host: left out, the link is taken for the first release's
  signaller: new TrackerSignaller(publicTrackers),
});
```

civ.one meets at the defaults instead (`signallerFor()`, which is the trackers and the Nostr relays), and passes
`joinRoom` an `identity` as well, the key its tab keeps, which is how the host knows a page that comes back.

`joinRoom` fails in three ways, because they need different things said to the player: `RoomNotFound` (nobody answered
within a minute: a bad link, the host has gone, or no rendezvous could be reached, which it can't tell apart),
`ConnectionFailed` (the host answered and the networks wouldn't connect: try another network, or a TURN server) and
`RoomRefused` (the room is full, or the joiner's identity didn't check out). All three are tested against a stand-in
for `RTCPeerConnection`; only the full room is also tested in a browser. `ConnectionFailed` has been seen for real
with one pair of devices, a phone and a Mac on one LAN ([Limits](#limits)), and never between two networks: each pair of those
that was tried connected.

## The proof of concept

[js-shithead](https://github.com/dom111/js-shithead) was a single-page card game whose rules reached straight into the
DOM, `prompt()` and a global. To carry it over a network it had to be taken apart the same way civ.one already is,
which is what makes it a fair rehearsal:

- `game/shithead.ts`: the rules alone. One object holds the whole game; `viewFor(seat)` is what one seat may see, and
  `play(seat, cards)` is the only way in.
- `game/host.ts`: seats on pipes. Each seat is sent only its own view. An empty seat, or one whose player leaves, is
  played by the computer, which is #162's rule for a dropped seat.
- `p2p/main.ts`: one client for everybody. The host's own seat goes through an in-memory pipe (and the codec) to the
  game on the same page; a joiner's goes through a data channel. Neither the client nor the host code can tell which.

That last point is worth carrying over: the host's own player is not a special case. #162 gives each _remote_ seat a
`MessagePort` and leaves the host's seat on the worker transport, which is close, and could be made the same.

### What was run

| Check                                                                                                            | Result                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Unit tests: link, sealing and signing; framing, limits and backpressure; transport                               | 14 pass                                                                                                            |
| Rooms over a stand-in `RTCPeerConnection`: an impostor's answers; the three failures; closing; a flood of offers | 5 pass                                                                                                             |
| `TrackerSignaller` against the reference tracker, run locally                                                    | 5 pass: answer comes back; joiner before host; four joiners at once; a dead tracker; two rooms                     |
| Rules and host over in-memory pipes, 40 seeded games, every view checked for hidden cards                        | 11 pass                                                                                                            |
| Three Chromium contexts, real data channels, local tracker: a whole game; no hand leaked                         | pass                                                                                                               |
| A seat nobody takes, and a player who closes the page mid-game                                                   | pass: both played by the computer                                                                                  |
| A full room; a host that goes away                                                                               | pass: each says so                                                                                                 |
| The signaller through each public tracker                                                                        | openwebtorrent.com 0.2 s; webtorrent.dev 2.3 s; btorrent.xyz unreachable                                           |
| Host and joiner with the defaults (public trackers, public STUN), two contexts on one machine                    | joined in 0.5 s; host and server-reflexive candidates gathered; SCTP maximum message 262144                        |
| Two networks: a server (public address, Node) hosts, Chromium behind a home NAT joins                            | joined in 1.0 s; the server saw the browser at its server-reflexive address; 11 ms round trip; a game of 103 moves |
| Two networks, the other way: Chromium behind the NAT hosts, the server joins                                     | connected in 0.4 s (the browser appearing as a peer-reflexive address); a game of 81 moves                         |
| Two NATs: Node behind a home NAT hosts, Chrome on Android over mobile data joins                                 | connected, and a game was played                                                                                   |
| One LAN: Android (Brave, then Chrome) on Wi-Fi and a wired Mac, either hosting                                   | failed every time: the phone's UDP never reached the Mac (see Limits)                                              |

Two things that run taught:

- **A public tracker being down is normal.** One of the three both sources list was unreachable on the day. The
  signaller announces on all of them and needs any one, and the default list is the two that answered.
- **A player who vanishes is noticed slowly.** A page that closes cleanly says so at once. One that is killed is only
  noticed when ICE gives up, which took some tens of seconds. Since 0.2.0 the library has a heartbeat of its own: a peer
  not heard from for six seconds is `unsteady`, and after thirty it is closed. civ.one waits eight seconds more for a
  guest whose connection has closed before treating them as gone: their seat then waits for them
  ([below](#from-live-play-to-a-file)).

### Trying it

```bash
git clone https://github.com/dom111/js-shithead && cd js-shithead && npm install
```

```bash
npm test && npm run build && npm run serve
```

Open the printed address, host a game, and open the link in another browser profile. `npm run e2e` runs the browser
tests.

Two machines don't need the page hosted anywhere: only the fragment of a link matters, and `localhost` is a secure
context [18], so each can serve its own copy and open the other's `#room=…` on it. That is how the two-network runs
above were done, with `node tools/node-peer.ts host` on one machine and `node tools/browser-peer.ts join '<link>'` on
the other, and then the reverse. The Node peer uses node-datachannel (libdatachannel) for WebRTC, so those runs also
show the library working with a second implementation. They aren't a test in the repository: the figures are what
the two tools printed on the day, at commit `57b1462`, before the last round of review fixes. The one-machine run
through the public trackers was repeated after them, with the same result. For two people to try it by hand, the page does have to be on
HTTPS somewhere, and where is the third of the [questions](#questions) below, now decided.

## Talks between two people

The talks there are were written for a person facing a computer player, and don't suit two people
([#1835](https://github.com/civ-clone/web-renderer/issues/1835)). This is the design for what replaces them between
two people. Talks between a person and a computer player stay as they are.

**Built so far:** peace, under both rule sets, with the first two sections below as they describe it. The rest of what
may be offered is still to come. Where the [deals design](diplomacy-deals.md#what-it-changes-in-network-play) changed
this one, this says what was built.

### What was there before

- **A meeting is a script the leader runs.** The worker makes a `Negotiation`, asks the rules for the next steps, and
  asks whoever is to choose with a prompt (`Talks` in `packages/worker-client/Client/Talks.ts`). A person's prompt
  has no time limit. While talks are under way the order that started them waits, and End turn is refused.
- **Under the Civilization rules the script is a computer player's.** It greets, asks for knowledge or tribute, and
  ends in peace or war, led by whichever player the talks were opened against. Between two people it would give one
  of them a computer player's lines and stance.
- **Under the Civilization II rules a meeting is strictly a computer player and a person.** With two people the rules
  offer no steps, the Intelligence Report shows no "Send an emissary" for a person, and what an answer does (peace,
  an alliance, a gift, maps) is only applied inside such a meeting.
- **Between two people, the page opens nothing of its own accord** since #1798. Under the Civilization rules a
  Diplomat's Meet with Leader against a person's city still runs the script; Civilization II has no such order.
- **A seat the computer is minding is a gap.** A guest the computer plays for is played by a computer player's client,
  which has no such check: it can open the Civilization script against a person, who is then asked with no time limit,
  and it answers computer players' talks for the seat, peace included.
- **What the engine already has that this can use:** the proposals themselves (`OfferPeace`, `OfferCeasefire`,
  `ProposeAlliance`, `ExchangeKnowledge`, `Gift`, `ShareMaps` and the rest, in `library-diplomacy`), what making
  each treaty does (`makePeace`, `makeCeasefire`, `makeAlliance` in `base-diplomacy`), and one registry of
  interactions between players that is saved with the game.

### Offers

An offer is one deal ([diplomacy-deals.md](diplomacy-deals.md)) from one player to another that stands until it is
answered, withdrawn, or lapses. `Offer` is in `base-diplomacy`, with what sends, answers and lapses one in its
`lib/offers`.

- **Nothing waits on it.** Sending one is an order like any other: it is done when it is sent. It never holds up a
  unit, End turn, or the other player. No part of it is a prompt left open for someone whose turn it isn't.
- **It is sent on the sender's turn and answered on the receiver's.** A player's orders are only heard on their own
  turn, and that stays so. The receiver finds the offer waiting at the start of their turn; the sender hears the
  answer at the start of theirs.
- **Nobody is made to answer.** An offer left alone lapses (below), which is a refusal without a word. The one
  exception is a Senate, which makes its player accept peace under the Civilization rules, and may under Civilization
  II, a ceasefire included ([below](#what-it-doesnt-change)).
- **The rules keep it.** An offer is an interaction between the two players in the engine's registry, so it is in a
  save, is there for a guest that joins again, and is there whichever page the receiver is at. The worker's open
  prompts aren't saved, and are given to the computer to answer once a guest has gone.
- **Accepting one carries out its deal through the rules,** so peace made by an offer is the peace a meeting makes.

### What may be offered

The rules say, and the page shows what it is given. `MayOffer` answers whether one player may send another anything, and
`TermAvailable` whether a term may be on it. Each rule set registers its own. Of these, only peace
is built without the Deals add-on, which adds gold, advances and more:

|                              | Civilization            | Civilization II        |
| ---------------------------- | ----------------------- | ---------------------- |
| Peace                        | Yes, when not at peace  | Yes, when not at peace |
| Ceasefire                    | No: the rules have none | Yes, when at war       |
| Alliance                     | No: the rules have none | Yes, when at peace     |
| Exchange knowledge           | Yes                     | Yes                    |
| A gift of gold or an advance | Yes                     | Yes                    |
| A gift of a unit             | No                      | Yes                    |
| Share maps                   | No                      | Yes                    |

Left out, under both: demanding tribute or a withdrawal, asking an ally for help, and paying for a war. Those only
mean something said to a computer player, where the script follows a demand up. Between two people there is nothing for
the rules to follow up: they offer or attack, and settle the rest wherever they talk outside the game.

Two things need no answer, so they are orders and not offers:

- **War.** Attacking a player one is at peace with is already an order of its own that breaks the treaty, under both
  rule sets. A Senate limits it as it does against a computer player. Under the Civilization rules a Republic's or
  Democracy's Senate always refuses to break a peace, so for such a player a peace with a person lasts as long as
  the government does. Under Civilization II an ally can't be attacked at all, so the alliance has to be ended
  first, and a Senate may refuse the attack.
- **Ending an alliance,** under Civilization II. It takes effect at once, and the other player is told. In a meeting
  it is a proposal; between two people it becomes an order.

Under Civilization II a ceasefire between a computer player and a person ends at the computer player's next
audience. Between two people
nothing would end it but peace, an alliance, or one of them attacking.

Gifts of gold and advances under the Civilization rules are an addition to them: the original has none outside a
peace bought with one, and play between people is outside what its rules cover.

These are my reading of what suits each rule set, not of what the originals did with two people. The original
Civilization had one player. What Civilization II's multiplayer edition offered between people needs checking
before the Civilization II column is built.

### Sending, answering and checking

Everything here comes from a guest's page, so the worker checks all of it.

- **Sending.** With the rest of what a player may do on their turn, the worker sends which kinds of offer they may
  make to each player they have met (in the Intelligence Report's rows). The page sends back the kind and the player
  (`MakeOffer`), and for a gift what is given: an amount of gold, an advance, or a unit. The worker
  checks that the rules allow that kind to that player now, that the gold is a whole number above nothing and no more
  than the treasury, and that the advance or unit is the sender's.
- **A whole deal.** A plugin can have people send each other more than a treaty
  ([plugin-design.md](plugin-design.md), `offers`). Its window puts the deal together, and the page sends what is on it
  as `put` in the same `MakeOffer`, for the plugin's worker part to make a deal of. It is sent, answered, withdrawn and
  told of as any other offer is. Only the sender's own side is checked as it is sent: whether the receiver can give what
  is asked of them is theirs to know, so it shows only when they accept, by the offer lapsing. One sent back in answer
  to theirs names it (`instead`), and theirs is declined only once the new one stands.
- **Answering.** The receiver's page is given their standing offers with the game. `AnswerOffer` carries an offer's
  id and yes or no. The worker checks that the offer is to that player and still stands.
- **Checked again when accepted.** Things change between the offer and the answer: the gold is spent, the unit is
  lost, war or peace has come from elsewhere. An offer that could no longer be made when it is accepted lapses, and
  both are told.
- **Withdrawing.** The sender may withdraw their own standing offer (`WithdrawOffer`). The worker checks
  that the offer is from that player and still stands.
- **One at a time.** One offer stands from one player to another, as it can have any number of things on it. Sending
  another replaces it.
- **Nothing is left behind.** An offer withdrawn or replaced is taken out of the registry, so sending and
  withdrawing can't grow a save.
- **Only its two players see it.** A standing offer is in the game as sent to its sender and its receiver, and to
  nobody else.

### How long an offer stands

Turns are taken one after another. An offer lapses at the end of the receiver's next turn: the first of their turns
to start after it was sent, whether they or the computer plays it.

It follows that an offer is always answered or lapsed before its sender plays again. So:

- withdrawing and replacing an offer only matter within the turn it was sent;
- "Later" puts an offer off until End turn, and no further;
- two offers can only cross where each was sent in turn before either lapsed, and accepting one that leaves the
  other with nothing to do (both offered peace) lapses the other when it is checked.

**The answer waits for the sender.** An offer that is answered or has lapsed stays in the registry, marked with what
became of it, until the start of the sender's next turn that they play themselves. They are told then, and it is
removed. A turn the computer plays for them tells nobody, so it removes nothing. A notice sent at the
moment of the answer would be lost to a sender who isn't connected, and to a save.

### Exchanging knowledge

In a meeting, each side picks an advance through a prompt, one after the other, while the meeting waits. Between
two people that would leave the one who accepted waiting on the other's pick with no limit, out of turn. So an
exchange is made in two halves, both kept by the rules:

1. The receiver accepts, and picks at once from what the sender has that they lack. It is their turn, so the pick
   is an ordinary prompt. They learn the advance.
2. The sender is owed a pick. At the start of their next turn they are told the exchange was accepted and pick from
   what the receiver has that they lack. Until then the pick owed is in the registry, and so in a save.

If the receiver has nothing to pick when they accept, the offer lapses and nothing changes hands. The sender then
knows the receiver lacks nothing of theirs. If the sender
has nothing to pick when their turn comes, they are told so: the receiver has gained and they have not, which is
the risk of offering.

Neither pick is one the computer may make for a player. A pick owed to a seat the computer is minding, or to a
player who has the computer play their turns, waits until they play a turn themselves. The engine's proposal for
an exchange carries a list of advances, which an offer leaves empty: filled in, it would show each side the other's
list before anything was agreed.

### What an offer shows

- An offer shows the receiver what it names and who sent it, and nothing else of the sender's.
- **Exchange knowledge** may be offered whenever the two have met, whether or not either has anything the other
  lacks: offering it only when there is something to gain would tell the sender so. Each side sees the other's list
  only when it picks.
- **A gift of an advance** is chosen from every advance the sender has, not only those the receiver lacks, which
  would show the sender what the receiver knows. It names the advance, so the receiver learns the sender has it. If
  the receiver has it already when they accept, the gift lapses, and the sender learns that much.
- The answer, and a lapse, are told to the sender and to nobody else.

### Where it is opened from

- **The Intelligence Report** (F3) in both interfaces. A person's row has a button for each thing they may be offered,
  Withdraw beside one's own standing offer, and Answer beside theirs. There is no window of its own while peace is all
  there is to offer. The table the Deals add-on brings would be one.
- **Next turn.** A standing offer to the player is an item of its own in the modern interface's queue, after the
  notices and before End turn, which opens it with Accept, Decline and Later. It never stops the turn being ended by
  hand, but the turn doesn't end by itself while one waits. The classic interface has an orb for it, with the same
  three answers.
- **Only on the player's own turn.** Orders aren't heard at any other time, so the report has nothing to offer while
  someone else is moving.
- **A Diplomat's Meet with Leader** against a person's city, under the Civilization rules, opens the Intelligence
  Report on that city's owner, in place of the script it used to open. It spends the Diplomat's move, as it does
  against a leader. It doesn't say yet when their player is away: an offer made then lapses unless they're back before
  the end of their next turn. The computer never gives that order
  against a person's city for a seat it is playing, whether it is minding the seat or its player has it play their
  turns.

The Next turn item is one of the player's actions (`AnswerOffer`), which each interface already draws, and a page that
comes back is sent with the rest.

### A seat the computer is minding

A guest that has gone before the game starts, or whom the others have agreed the computer should play for
([below](#somebody-who-has-stopped-playing)), is played by the computer until they are back. The computer is minding the
seat and makes no agreement for its player. The same holds for a guest who is waited for and for somebody away by file,
whose seats nobody plays. It still moves and fights for them, and where the rules allow it that can break a treaty:

- it makes and answers no offers, so offers to that seat lapse in the ordinary way unless its player is back first;
- a pick owed to that seat from an exchange waits until its player is back;
- no meeting is opened with it or by it. The rules that say whether two players may meet (`MayNegotiate`) answer no
  for a seat that is being minded, before any meeting exists. The worker is what knows a seat is being minded, and
  tells the rules;
- a computer player's audience is held until the player next plays a turn themselves, as it is now: Civilization II's
  audiences, and under the Civilization rules a leader's call to war (#1788). It isn't turned away: under
  Civilization II a refused audience can have a Senate force a treaty.

**No meeting between two people's seats, whoever is playing them.** A player at their own page who has the computer
play their turns uses the same computer player's client, and under the Civilization rules it could open the script
against another person. So the worker adds a rule (`packages/worker-client/lib/people.ts`) to every game, however many
people are in it, that answers no to a meeting between two seats that are people's, minded or not, and the script
never runs between two people.

Having the computer weigh offers for a seat it is minding, as it weighs a computer player's own, is not part of
this work. It could follow.

A player who chose to have the computer play their turns is otherwise as now: the computer answers computer
players' talks for them. Their offers wait and lapse as anyone's do, and the computer doesn't answer them; only
their Senate does, where it would ([below](#what-it-doesnt-change)).

### What it doesn't change

- **Attitude and patience** are a computer player's view of a person, and nothing between two people moves them.
  Civilization II's treaties also set attitude and patience when signed in a meeting; between two people they
  don't.
- **Reputation** is what computer players think of a player who breaks treaties, which only Civilization II keeps.
  Breaking a treaty with a person counts towards it as breaking one with a computer player does: the computer
  players can see it.
- **A Senate** does for a person's offer what it does for a computer player's. A Republic's or Democracy's Senate
  makes its player accept peace under the Civilization rules, and may under Civilization II, a ceasefire included.
  The Senate accepts as the offer is put to its player: at the start of a turn they play themselves, or, for a guest
  who comes back partway through a turn the computer began for them, as they take that turn over. The acceptance is
  checked then as any is. The offer is shown as accepted by the Senate, with nothing to answer. Where the
  Senate comes to bind one already waiting, as after a change of government, it accepts whatever the player answers, and
  they are told so. A seat the computer is minding is put nothing, so its Senate accepts nothing and the offer
  lapses at the end of that turn. A player who has the computer play their turns is still bound, as they are by a
  computer player's talks: their Senate accepts at the start of that turn, and they are told at the next turn they
  play themselves. An exception, or a rule set that changes this, can come later.
- **How often players may meet** (`mayNegotiate`) spaces out meetings, and doesn't apply to offers. One offer of a
  kind at a time is the only limit.

### A second person at the same page

Offers are kept by the rules and answered through a player's own client, so they would serve two people at one
page (#161) as they are. Nothing here depends on the players being on different machines.

### What is still to change

- **`civ1-diplomacy` and `civ2-diplomacy`:** which other terms may be offered (`TermAvailable`), the exchange of
  knowledge in its two halves, and Civilization II's order that ends an alliance.
- **web-renderer:** the page's words for each kind (`Offers.kind.…`), and somewhere to choose what is given.

### In what order

1. Peace, under both rule sets, from sending to a save and a guest joining again, with the seat the computer is
   minding closed off. Two people can then end a war. Done.
2. Exchange knowledge and gifts of gold and advances under both; ceasefire, alliance, gifts of units and maps under
   Civilization II.

## Passing a game on as a file

A room needs the host's page open for anybody to move, and some pairs of networks never connect
([Limits](#limits)). Neither is true of a save. So the same game is to be played both ways
([#2128](https://github.com/civ-clone/web-renderer/issues/2128)): live, from a link, while everyone is there, and passed
on as a file, at the pace of correspondence chess, when they aren't. The save is what moves between the two. Its
steps are built, behind `?multiplayer=1`, except that a page joining live isn't yet warned of an older or a split copy; what
is left is under [What is next](#what-is-next), and in more detail at the end of this section.

### What is built

- **A game can have more than one person's seat.** One of them plays at the page: the first, in a new game. Each of the
  others is away: their seat has a client of its own, as a guest's has, on a transport that goes nowhere
  (`Seat.away`, set by the worker in `packages/worker-client/Game.ts`).
- **The game stops when the turn comes of somebody who is away.** Their client's `takeTurn` plays nothing and never
  settles. The worker tells the page whose turn it is (`passOn`), the page asks for a save of the game as it stands,
  and offers it as a download to send them. It isn't kept in the browser, where Continue would open it as them. The
  offer stays, with the download to take again, until the player says they have the file: a download can't say whether
  it was kept. A save that couldn't be made is offered again.
- **A file says whose it is to open** (`opensAs`, a player id): the next player's, where it was passed on, and
  otherwise the player's at the page that saved it, so a save of one's own taken while the computer players move opens
  as oneself. A file from before it said opens as the person whose turn it was saved at, or the first person. The
  other people are away. The turn's start has been worked through before the save and the turn itself not begun, so
  loading plays it, as any load mid-round does (`resumeGame`). The player is sent their own game through their own
  client's filter, and nobody else's.
- **What a player was told while away is kept in the file** (`notices`, by player id, the latest 500): a client that has
  never sent its game holds what it would have told its player, and the save takes that. Their own page tells them as
  their turn is handed over. A file is anybody's to have written, so the worker keeps only what has the shape of a
  notice, and the page reads only a notice's key (words joined by dots, so never one from another namespace), its
  data and whether it waits as a button. Nothing in the data says how the text is filled in or what to say where the
  key has no words, and a notice's title is set on its button as text (`packages/protocol/lib/passedOn.ts`,
  `noticeText`, `Actions/Notice`).
- **The computer minds a seat that is away,** as it does a guest's who has gone
  ([above](#a-seat-the-computer-is-minding)): no meeting is opened with it, it answers no offers, and a computer
  player's audience waits for its player. Anything else the rules ask of that player out of turn, the computer answers.
- **What ends or changes the game for everyone isn't one player's to do:** no Retire, no keeping playing after the
  ending (the ending doesn't offer it), and no cheats, as for a guest. The page is told so with the game (`shared`), and its menu leaves them out.
  The same now goes for the host of a room and its guests, whose menus offered them before.
- **A save says which game it is** (`game`, from `lib/gameId.ts`, which #1180 added: made as the game starts, or as a
  save from before there was one is loaded), the same at every page it is passed to.
- **The resume window names only what the player whose turn it is knows,** so opening a file doesn't show them another
  person's civilization before they have met.

### Keeping it one game

Two people can both carry on from the same file, and the game is then two. Nothing can prevent that without a server,
so the page makes it hard to do by accident and says so when it has happened.

- **The file keeps the game's history of being passed on** (`handovers`, at its top): one entry each time, with the
  turn, whose seat passed it on, their name, and an id of its own drawn as it happens (`Game#handedOver`). A stop is
  one handover however often it is saved: "Download it again", the player's own save of it, and that save loaded again
  all have the same entry. A game one person plays has none, and its saves are as they were.
- **The computer given a person's seat is an entry too,** made as a file is loaded with that change in the resume
  window. If that person plays their turn after all, their file and this one have different entries in the same place.
- **Each browser remembers the last history it saw of each game** (`lib/handovers.ts`, in `localStorage`, by the
  game's id: how many entries, and the last 30 of them, for the 50 games seen most recently). The worker tells the
  page the history as the game is passed on (`handovers`), and a file resumed from is remembered where it is newer.
- **The resume window compares a file with what is remembered** (`compareHandovers`), on every way of loading one:
  - the same, or one that continues it: nothing is said;
  - one it continues: the file is old, and the window says so, with the turn and name of the last handover seen.
    Resuming all the same doesn't change what is remembered, so the file is still old the next time. Passed on from
    there, the game has split, and that side is what this browser then remembers;
  - each has an entry the other doesn't in the same place: the game has split. The window says at which turn and by
    whom each side was passed on. Resuming keeps the file's side in this browser; closing keeps the other. Nothing
    is merged.
- **Opening a file as anybody but the player it was saved for** takes handing a seat to the computer in the resume
  window, which then says that the file was another player's to open.
- **All of it is read as a file anybody can have written** (`handover`, `handovers`): an entry is only what one has,
  a history is read as far as it is one, and names are shown as text.

This catches accidents. Somebody who edits the file, or opens it in another browser, gets past it. A split that
happened further back than a browser remembers reads as an old file.

### What it rests on

Trust. The file holds the whole game, so whoever has it could read the map, or play a turn again until it goes well.
It suits people who know each other. Play between strangers needs the engine on a host no player controls
([#165](https://github.com/civ-clone/web-renderer/issues/165)).

### Hosting from a file

A game that is passed on can be played live from any of its files, by whoever has one and whoever joins them.

- **The host loads the file as usual,** with Continue or Load game, with people already joined from the link. The
  resume window then has a "Playing from" column for each person's seat: this page, one of those who joined, or away.
  The file's own player is at this page until the host says otherwise.
- **One seat is the host's,** and each person who joined has at most one. Giving somebody a second seat, or giving this
  page a second, leaves the first as somebody away's. With everybody somewhere else and nobody at the page, the game
  can't be resumed.
- **The page says which seat is its own** (`Seat.here`), as the file may be for one of those who joined to open. The
  worker (`Game#load`) plays that seat at the page, gives each named guest's seat a transport of its own as a new game
  does, and treats every other person as away. A seat given to somebody who isn't connected is somebody away's. For
  somebody who went while the game was being put back, the computer plays, as for a guest who goes before a game has
  started.
- **Whoever joined is sent the game as it is put back,** once, with what the file kept for them to be told. Those who
  haven't been sent a game yet are told the host is setting one up while the resume window is open.
- **A load that doesn't ask about seats leaves a guest's seat as somebody away's.** The seat is a person's in the file,
  and the room doesn't outlast the page: a game carried over a reload for new art or another interface, a load that
  needs a new page, and a save being fixed all go on without the guests, and stop at their turn to be passed on. The
  host brings them back with Load game once they have joined again, or hands their seats to the computer there.
  Before this their seats became computer players without a word.
- **A seat played from somewhere else is saved as a person's,** with its name. It was saved as a computer's before, so
  a save from a live game made before this has its guests as computer players: the host makes those seats people's
  again in the resume window, which is offered for any seat while somebody has joined.
- **The game still stops at the turn of somebody who is away.** The host is offered the file to pass on, and everybody
  who joined is told the game has gone to a file. They are not sent that file, though each now holds a copy of the
  game as the round started (below).
- **A file's history says whom it was passed on for** (`Handover.to`), as a host can now pass a game on twice in one
  turn, to different people, where the turns between were played live.

### Taking turns at one page

The same file serves people who share a screen
([#161](https://github.com/civ-clone/web-renderer/issues/161)).

- **Where the game stops to be passed on, "They’re here" opens it at the same page,** in place of downloading it: the
  file that would have been sent is loaded there and then, and opens as the player whose turn it is.
- **The game is covered while they change places.** What asks the next player to say they are ready stands over a
  blank page, and so does what follows it until the game that was open has been taken down. The next player's game
  isn't opened until they say so.
- **It is asked once.** Whoever has taken their turn at a page is taken to be there at each of their turns after that, as
  is whoever handed it to them, so the game goes straight to its cover. Back, from there, is how to pass it on as a
  file after all, and they are asked about again until their next turn at the page. The page remembers for as long as
  its tab is open, and asks again of somebody whose own page has lost its connection.
- **Enter doesn't start the next player's turn.** It ends a turn, so whoever has just ended theirs may press it once
  more: "Start my turn" has to be chosen.
- **Nothing else is different.** It is the game passed on as a file: each handover is in its history, what a player
  was told while away waits for their turn, and any turn can still go by file or to a game hosted from one.
- **People playing from pages of their own stay in the game.** The worker says who they are with the pass-on, and
  the file is opened with their seats still theirs: their pages are sent the game again, as when the host loads one.
  Where opening it takes a new page (an interface or a theme with other art was chosen during the game), their
  connections go with the old one, and their seats wait for them as anybody's who is away.
- **The file is kept before it is opened.** The game that was open is taken down before the next player's is known
  to open, so the file is first kept with the browser's saves, as the latest of the saves it makes by itself, or
  downloaded where the browser won't keep it and it hasn't been already. If it can be neither, it isn't opened.
- The worker still plays one person at a time. Several at once, each with a transport of their own, is what a game
  hosted for others has.

### Names

Everybody in a game played from more than one page says what they are called.

- **Whoever joins is asked before anything is connected,** and the host before there is a link to send or a game to
  start. Neither goes on without a name. The name given last time in the same browser is offered first
  (`localStorage`, `civ.playerName`).
- **A guest is asked once for a tab** (`sessionStorage`, the same key). A page loaded again in the middle of a game goes
  straight back as who it was: the host waits only moments for a page that has gone before treating its player as gone.
- **A name is a label, never who somebody is.** A guest's page sends it with the word that it is here (`hello`), and the
  host's page reads it only from the one such word it heeds for a connection. It is cleaned as it arrives
  (`cleanPlayerName`: no tag, control or direction characters, at most 32 characters) and only ever shown as text. A
  page that sends none is still let in, and is shown by number, "Player 2 who joined".
- **One name each.** Somebody who joins as a name the host or anybody connected has, whatever its case, is told it is
  taken (`{ host: 'taken' }`) and asked for another over the same connection, with no seat until they give one, and two
  minutes to: on a server their place is somebody else's after that. Nobody is asked as they come back as who they were
  or to a seat they have. A host who types a guest's name can't start under it, and keeps the last one of their own.
- **The host sees the names** in the list of who has joined and in the resume window's "Playing from" column, always
  beside the number each came in, "Gus (player 1 who joined)". The number is the host's page's to say, so a name that
  copies another's, or reads as "This page" or "Away", is still told apart.
- **A name has something in it to read.** One made only of joiners, accents or letters drawn as nothing is no name.
- **A person's seat that nobody named takes its player's name,** the host's or the guest's, as the worker seats them
  (the `playerNames` option). A file then says whom it is passed on to by name. A name a seat already has, typed as the
  game was set up or kept in a save, is left alone, even where the host gives that seat to somebody else.

Guests aren't told each other's names, or the host's, apart from what the game itself says of a seat, and that a name
they asked for is taken.

### Production changed outside the player's turn

A player can open their cities while the others take their turns, and what they change in one's production is done at once
(`TurnHandover`), between two steps of whoever's turn it is: it is theirs alone, and the city is only built in as their
own turn starts. Kept for their next turn instead, it would come after the city had finished what it was building and gone
on to something else. So that it doesn't come then anyway, after computer players who take their turns without a pause, the
worker hears everything that has been sent before a person's turn starts (`hearFirst`). It is the same in a game with only
computer players. Any other order sent outside the turn, buying among them, is dropped.

### A copy for everybody

Everybody in a game played live holds the whole of it, and not the host alone.

- **The host's worker sends each guest the game as a save has it,** whole the first time, and from then on only what
  changed, as each round starts (`copy`, `lib/gameCopy.ts`). A copy is the save's fields and its entities, each as
  the text the host's own file has, so a guest's copy written out is the host's file to the letter.
- **Changes say which copy they are for and what they leave** (`from` and `to`, fingerprints of the whole copy). A
  guest's page makes them only to the copy they are for, and keeps the result only where it is what they say. Anything
  else, and it asks for the game whole again, which it is sent once a round however often it asks.
- **Everybody is sent the same copy.** It is the game, all of it, as a file passed on always was: what a guest's page
  draws is still only what their seat may see, but their file has the rest, every seat's name with it. The player it
  opens as is their own, set as their page writes the file out.
- **Sent packed,** gzipped and as base64 inside the text the connection carries. A browser that can't pack sends no
  copies, since unpacked they are tens of megabytes late in a game.
- **A guest who connects again says which copy they hold,** with the word that they are here. It only ever decides
  whether they are sent the game whole. A page loaded again holds none, and is sent it whole.
- **A copy is only saved as the game the page has.** When a guest's page is sent a game (a new one, a loaded one, or
  the same again), its copy isn't known to be of that game until the host sends the copy, or says which copy it
  should be (`held`). A save asked for meanwhile is refused, and a save taken as a turn starts waits for the copy to
  be of that turn.
- **A guest's Save Game writes their copy out,** and so does their page's autosave, kept in their own browser. Before
  this a guest's Save Game did nothing. The file is the game as the round started, not as it is at that moment: their
  moves since are in the next round's. Opened with Load Game, it is theirs to host from or to pass on.
- **Nothing is sent to somebody who has gone,** and nothing at all in a game with nobody else in it.

On a late game of my own (turn 280, 17 MB as text, 41,812 entities): the whole game packs to about 500 KB, and a round
that changed 3% of its entities to 24 KB. The host's worker spends about 0.6 s a round on it beyond writing the save
out, and a guest's page about 0.2 s; a guest's page takes about 1.5 s over the whole game when it is sent.

### From live play to a file

Nobody's going ends the game, or hands their seat to the computer unasked.

- **A guest whose connection goes is waited for.** Nobody plays their seat, and a turn of their own waits, with
  whatever they were being asked in it. What they are asked in somebody else's turn is answered for them
  (`DataTransferClient#answerFor`), so that nobody is kept waiting on it, and nothing is agreed in their place:

  - talks under way are left, or, where leaving isn't offered, no step is taken and the other side ends them;
  - an offer after an incident, or of a revolution, is let pass;
  - the Palace is moved from a capital that falls, where the rules offer that for gold;
  - which advance is taken, in an exchange or from a captured city, is chosen as a computer player's client would.

  A turn of theirs that starts while they are gone isn't begun: its audiences, its news and the offers put to them
  wait with it, for their page when it is back, and a file passed on to them has the turn still to begin.

- **At their turn the host is offered the game to pass on,** as for somebody away: download it for them, or have them
  take the turn at the host's page. The host is told the connection has gone, and the other guests that the game is
  waiting.
- **If they come back, the game goes on by itself,** from where they were, and the offer goes.
- **The computer can play for them until they are back,** where the others agree to it (below): with two people in
  the game, the host alone.
- **Before the game has started, the computer plays for a guest who goes,** as it always has: there is no game to
  pass on, and what they are asked as it starts would keep everybody waiting.
- **A guest whose host has gone is offered their copy.** Giving up on the host takes several tries and some
  minutes, so the offer is made once the first try to find them again has failed, saying they are still being looked
  for, and goes if they are found. The guest is told which turn their copy is of, and can download it or carry on
  from it: it opens at their page as their own game, with the others away, to be passed on as a file or hosted for
  them to join. Their page's address then no longer names the host's game. If the host still has the game too, the
  two are the same game played twice from there, which each file's history shows when one is opened where the other
  has been seen.

### Somebody who has stopped playing

The computer plays for a person who isn't there once enough of the others agree, and only until they are back.

- **Who decides.** More than half of the other people in the game who are there to say. With two people that is the
  other one alone; with three, both of the others; with four, two of the three. Computer players have no say, nor,
  while it lasts, has a guest whose connection has gone or somebody the computer already plays for: counted, they
  could make what it takes more than those left could ever give.
- **Where it is asked.** Where the game stops to be passed on, for somebody away or for a guest whose connection has
  gone. Where one person's say is enough, as with two people, the dialog offers "Let the computer play for them".
  Where it takes more it offers to ask for it, and says how many have agreed and how many it takes.
- **Live,** each guest who is connected and hasn't said is asked once somebody has asked for it, and can agree or
  leave it. When it is a guest's connection that has gone, each of the other guests is offered it straight away, to
  ask for themselves ("Ask for the computer to play"); not for somebody playing by file, whose turn stops the game
  every round. A guest whose connection has gone has no say while it is gone.
- **By file,** what each has said travels in the file (`votes`, by player id). Whoever is sent the game opens it
  with Load Game and says which player they are under "Playing from", which is offered for any game with more than
  one person in it; the game stops for the one who isn't there, and they agree in the same dialog.
- **What was agreed is kept as that** (`playedFor` in the file), and not worked out again from who said so, as who
  has a say changes. It is counted again whenever one of the others goes or comes back while the game waits.
- **A say makes a new file; a count alone doesn't.** Each say is in the file, so the page that offers the game saves
  it again and offers that (`passOn`). When only who has a say changes, the file is the same: the page is sent how it
  now stands (`passOnCounted`) and its offer says so in place, with a file already downloaded still the one to send.
  Each guest is told again too: asked, or that there is no longer anything to answer.
- **What a file says about a seat that is now the computer's is dropped** when the game is opened: neither what that
  player said, nor anything agreed about them.
- **Once enough agree,** the computer plays the turn that was waiting and those after it. It is in the game's
  history, as a seat given to the computer is. The seat is still a person's, and what they are told is still kept for
  them.
- **A guest whose connection has gone is kept what they are told too,** from when it goes: waited for or played by
  the computer, the latest 500. It is in any file made meanwhile, as it is for somebody away, and it is sent to their
  page when it is back, after the game itself, or with the hand-over of their turn if one is starting.
- **They are back** when their page connects again, or when the game is opened as them or with them playing from a
  page of their own. What was agreed is then forgotten, and it takes asking again.
- **An answer is about whoever it was asked of.** A page says whom it is agreeing about, so a dialog left open, or
  an answer on its way as they came back, isn't taken as one about the next person the game waits for.
- A file can be edited, so this stops nobody determined: it is for people who mean to play together, as the rest of
  play by file is.

### Somebody whose civilization is destroyed

A person who is destroyed is told so, and the game goes on for the others
([#2347](https://github.com/civ-clone/web-renderer/issues/2347)). The rules end the game as destroyed only when
the last person in it is (`civ1-game-end`, `civ2-game-end`). Until then:

- the destroyed person's page is shown the ending, with "The game goes on for the other players.", and the game
  isn't marked as ended in their browser;
- a turn of theirs that was under way is over, and no other is handed to them;
- a guest who is destroyed has no say on the computer's playing for anybody, and what they had said no longer
  counts. A host who is destroyed keeps theirs: the game is still theirs to pass on, and otherwise it could come
  to wait on somebody with nobody left to say;
- the ending can be closed with "Keep watching", and their page stays in the game, showing what their
  civilization last saw of the world and what they are told of it;
- a page that wasn't there to hear it, or is loaded again, is told again as it comes back;
- when the game does end, they are told that the others' game has ended, and it is marked as ended in their
  browser then.

A host who is destroyed still hosts: leaving for the main menu takes the game from whoever is joined, as a host's
leaving always does, and the ending says so where anybody is. Their copies are theirs to go on from.

A save made after somebody was destroyed doesn't say so: the game it opens no longer has their seat, and a file
that was to open as them opens as whoever's turn it is.

Somebody away or gone whose seat is still a person's counts as a person, so the game doesn't end as destroyed
while one of them is left. Somebody away by file who is destroyed isn't passed the file again, so learns of it
only from the others.

### A game that has ended

A game that ends with people away from it is theirs to see ended too
([#2347](https://github.com/civ-clone/web-renderer/issues/2347)):

- The page the game is open at is told who is away (`endedAway`) just before it is told the ending, and the ending
  window has a button for each of them, "Download the game for …", by their name, else their civilization where
  the player here has met them, else a number.
- Each file opens as the person it is for (`save`'s `endedFor`), so the ending they are shown, its words and its
  score, is their own and not that of whoever sent it. Such a file is only made of a game that has ended, for
  somebody away from it: asked for at any other time, or for anybody else, no file is made.
- A game opened at its ending offers the files again: to whoever made them and came back to a save of it, and to
  one of those it was sent to, for the others.
- Opened, it shows the ending and nothing else: there is no turn to take, and the game isn't offered to be passed
  on again, whoever's turn it ended in.
- Not offered: to somebody whose civilization was destroyed before the end, who has no seat left for a file to
  open; from a game being watched; or from a destroyed person's "the game goes on".
- Somebody playing from a page of their own is told the ending there. One whose connection had gone when it ended
  isn't told as they come back, unless they were destroyed.

### What is still to come

- **For somebody playing by file, a guest can agree, but not ask.** Only the page the game stops at offers to ask
  for the computer to play for them.
- **Taking a seat that is away without loading the game again:** somebody who joins a game in progress is seated by
  the host loading it, in the resume window.

### Not done in this step

- **Starting such a game needs the flag; opening one doesn't.** Whoever is sent a file opens it with Load Game at any
  page.
- **A guest doesn't compare the game's history with what their browser remembers,** as a file opened does, until they
  open their copy as a file: it has the history in it. Comparing as the copy arrives is still to build.
- **Guests aren't shown each other's names** while playing, though their copy of the game has them.
- **The copy is made on the worker's and the page's own threads:** a very late game pauses for the moments above as
  each round starts.
- **Those who joined are left where they are when the host leaves the game,** after passing it on or otherwise: told
  it has gone to a file, and shown the game as it was.
- The player a file opens as isn't asked for: the resume window says whose seat it is.
- A person who is away at the start of a new game is asked nothing as it starts. Their civilization and leader are
  what the setup chose for their seat, or drawn at random.
- A player whose first turn comes from a file isn't shown the welcome.

## Limits

- **Some pairs of networks won't connect without a relay.** When both ends are behind NATs that give a different
  outside address and port (mapping) for each destination, RFC 8656 says hole punching "generally" fails [3], and RFC 4787 says such a NAT
  forces a relay [26]. How often that happens is not well measured. The figure everyone repeats, 10 to 20 per cent, has
  no solid primary source that I could find. What there is: 82% of 380 volunteer-submitted reports in 2005 showed a
  NAT that supported UDP hole punching [27], which is reports of devices, not users, and old; and one monitoring
  company's 2016 article saying 22% of the conferences it saw needed TURN [28], with no sample size. The
  honest statement for the UI is "some networks, mobile and corporate ones especially, won't connect", with a clear
  message when it happens, which `ConnectionFailed` is for. This corrects the "10–20% of pairs" in #162.
- **The rendezvous and the STUN servers see IP addresses,** and so does each player's browser of the host's. #162
  asks for the UI to say so of the STUN server; the rendezvous needs saying too.
- **Anyone with the link can join,** while there is a seat free and the host is listening.
- **Public infrastructure is borrowed.** Nobody owes civ.one a tracker. A tracker of one's own is the same protocol, and
  the reference server is one npm package (the tests run it), though I haven't hosted one in public; it becomes worth
  doing if public trackers prove unreliable in practice.
- **The host's tab has to stay open,** and the host can cheat. Both as #162 has them.
- **Two devices on one LAN usually connect, and one pair of mine doesn't.** On my own Wi-Fi a laptop joined a game
  hosted on my Mac with no trouble. An Android phone on the same Wi-Fi failed every time, hosting either way, while the
  same phone on mobile data connected at once. Three things were in the way. Brave hid the phone's local addresses
  behind mDNS names [29], which the Mac couldn't resolve, and Chrome on the phone never tried to resolve the Mac's, so
  no local IPv4 pair was tried from that side. The router doesn't send traffic for its own public address back in, so
  the server-reflexive pair got no answer. And the pairs that were tried directly, IPv4 and IPv6, lost every packet: a
  capture on the Mac showed its own checks leaving for the phone and none of the phone's arriving, though ping worked
  both ways. I haven't found what drops it (no VPN or private DNS on the phone, no firewall on the Mac); as the laptop
  connects, it is something about the phone or how the hub treats it. None of this is the library's to fix from a
  browser. The page says what was tried when a join fails, which is how this was found, and says that the two seem to
  be on one network when both ends gave the same public address. A TURN server does carry a game when it is the only
  route (see Connecting, above), but I haven't run one that both the phone and the Mac could reach, so that it fixes
  this pair is expected and not shown.
- **Only Chromium and libdatachannel were run with the card game.** Firefox has been a guest in civ.one once, by hand
  and on one machine, and Safari not at all. Both need trying before anything is promised.
- **NAT to NAT has worked once:** a host behind a home NAT and a phone on mobile data. One pair of networks says
  little about how often it works.

## What this changes in the network issues

- [#161](https://github.com/civ-clone/web-renderer/issues/161), several human seats in one engine: no longer in the
  way of a player somewhere else, who has a seat with a transport and a client of its own.
  A second human seat at the page itself is now somebody who is away, whom the game is passed on to as a file
  ([above](#passing-a-game-on-as-a-file)). Two people taking turns at one page, hot-seat, is built too
  ([above](#taking-turns-at-one-page)).
- [#162](https://github.com/civ-clone/web-renderer/issues/162):
  - "Connecting without a server" becomes: Invite gives one link, and nothing is pasted back. This rests on the
    first [question](#questions) below, which is decided.
  - In place of `SeatRelay` and `DataChannelTransport`: the host's page passes each guest's messages to and from the
    worker's `remote` channel, the worker gives each remote seat a `RemoteSeatTransport`, and a guest's page has a
    `GuestWorker` over the `Peer` from `joinRoom` where its worker would be. Chunking is the library's.
  - The note in the spec on #38 that requests have no correlation id is out of date: `core-data-client` gives each
    request an id.
  - "10–20% of pairs" is replaced by the wording under [Limits](#limits).
  - New: a settings place for ICE servers and rendezvous addresses.
- [#163](https://github.com/civ-clone/web-renderer/issues/163): a public rendezvous being acceptable, the "optional
  signalling relay" is no longer optional or later: it comes with #162, and what is left for #163 is whether to run a
  private one, and whether a TURN relay goes with it, which that issue already leaves open. Rejoining is a new
  `joinRoom` with the same link, and the key the page keeps for its tab does what that issue's seat token was for:
  a guest's page joins again by itself, up to five times, and the host sends it the game as it stands. What isn't
  built is the host's signing key kept alongside the game, so a host that loads its page again has a new link.
- [#165](https://github.com/civ-clone/web-renderer/issues/165): unaffected. A dedicated host is a different pipe
  (a WebSocket) under the same transport.

## Questions

1. **Decided: civ.one uses public meeting places (trackers and Nostr relays), and runs none of its own for now.** civ.one is a static site on GitHub
   Pages, and a tracker would be a server to pay for and one that could be abused. The rendezvous stays a setting, so
   this can change without the design changing.
2. **Decided: the library is `link-room`,** and its boundary is the link, the rendezvous, the room and the framed
   pipe. `Transport` (named channels and requests with replies) is a separate entry point, as civ.one joins at the pipe
   and doesn't use it. Since 0.2.0 the heartbeat, how each connection is doing and knowing a member that comes back
   are the library's; seats, lobbies and what a returning member is given are the game's. It is written for browsers; Node
   works when given an `RTCPeerConnection`, and isn't promised. It has a repository of its own,
   [dom111/link-room](https://github.com/dom111/link-room), and is on npm.
3. **Decided: the proof of concept is served from [shithead.pixolium.co.uk](https://shithead.pixolium.co.uk),** for
   two people to try it by hand between two home networks, and from js-shithead's Pages site.
4. **Decided: the new page replaces js-shithead's old one,** and keeps a game against the computer, which connects to
   nothing. That is merged.
5. **Decided: an offer stands until the end of the receiver's next turn.**
6. **Decided: a Diplomat's Meet with Leader against a person's city, under the Civilization rules, opens the offers
   window.**
7. **Decided: a seat the computer is minding makes and answers no offers,** no meeting opens with it or by it, and a
   computer player's audience is held until its player is back. Having the computer answer for it could follow.
8. **Decided: gold and advances may be given freely under the Civilization rules.** Play between people is outside
   what the original's rules cover.
9. **Decided: breaking a treaty with a person counts towards reputation.**
10. **Open: what Civilization II's multiplayer edition offered between people,** to check before that column of
    [the table](#what-may-be-offered) is built.
11. **Decided: a Senate treats a person's offer as it treats a computer player's.** It makes its player accept peace
    where it would a computer player's. Under the Civilization rules a Senate also never breaks a peace, so one made
    with a person lasts while that government does. An exception, or a rule set that changes this, can come later.
12. **Decided: the game has no chat, or any other way to send a message.** Carrying messages between strangers brings
    moderation and age checks with it, which a free, open-source game can't take on. People who play together already
    have somewhere to talk, and an offer says what the rules need it to. What players may name, themselves and their
    cities, stays a short label.

## References

All fetched on 2026-12-08. The RFCs, the W3C specifications and the repositories were checked against their text; the
articles ([6], [7], [20], [27], [28]) were read for what is paraphrased from them here.

1. RFC 8489, _Session Traversal Utilities for NAT (STUN)_, abstract and §1. <https://www.rfc-editor.org/rfc/rfc8489>
2. RFC 8445, _Interactive Connectivity Establishment (ICE)_, §2.1 (gathering), §2.2 (connectivity checks) and §4
   (terminology, where the candidate types are defined).
   <https://www.rfc-editor.org/rfc/rfc8445>
3. RFC 8656, _Traversal Using Relays around NAT (TURN)_, abstract and §1. <https://www.rfc-editor.org/rfc/rfc8656>
4. RFC 9429, _JavaScript Session Establishment Protocol (JSEP)_, §3.1 (obsoletes RFC 8829, same text).
   <https://www.rfc-editor.org/rfc/rfc9429>
5. W3C, _WebRTC: Real-Time Communication in Browsers_, Recommendation, 13 March 2025: §4 (signalling channel),
   §4.2 (`RTCConfiguration`, `RTCIceServer`), §4.3.2 (gathering state), `RTCDataChannel` (`bufferedAmount`,
   `bufferedAmountLowThreshold`, `ordered`). <https://www.w3.org/TR/webrtc/>
6. Glenn Fiedler, "What Every Programmer Needs To Know About Game Networking", 2010.
   <https://gafferongames.com/post/what_every_programmer_needs_to_know_about_game_networking/>
7. Paul Bettner and Mark Terrano, "1500 Archers on a 28.8: Network Programming in Age of Empires and Beyond", 2001.
   <https://www.gamedeveloper.com/programming/1500-archers-on-a-28-8-network-programming-in-age-of-empires-and-beyond>
   (the page as it is now served names only Bettner).
8. GGPO, README. <https://github.com/pond3r/ggpo>
9. Adi Shamir, Ronald Rivest and Leonard Adleman, "Mental Poker", in _The Mathematical Gardner_, 1981.
   <https://people.csail.mit.edu/rivest/pubs/SRA81.pdf>
10. Freeciv, `doc/HACKING`, the introduction and "Unknown tiles and Fog of War". <https://github.com/freeciv/freeciv>
11. webtorrent/bittorrent-tracker (MIT), `server.js` (`_onWebSocketRequest`), `lib/server/parse-websocket.js`,
    `lib/server/swarm.js`, at `bd09d7c`. <https://github.com/webtorrent/bittorrent-tracker>
12. PeerJS, "PeerServer". <https://peerjs.com/peerserver.html>
13. Trystero (MIT), README and `docs/signaling.md`, at `d0e72da`; its tracker list is in `packages/torrent`. The other
    source for the default trackers is webtorrent/create-torrent's `announceList`. <https://github.com/dmotz/trystero>
14. RFC 8827, _WebRTC Security Architecture_, §4.1 (fingerprints in signalling), §6.5 (data channels over DTLS), §9.1
    (a signalling server as man in the middle). <https://www.rfc-editor.org/rfc/rfc8827>
15. RFC 8826, _Security Considerations for WebRTC_, §4.3.2. <https://www.rfc-editor.org/rfc/rfc8826>
16. RFC 3986, _Uniform Resource Identifier (URI): Generic Syntax_, §3.5; RFC 9110, _HTTP Semantics_, §7.1.
    <https://www.rfc-editor.org/rfc/rfc3986>, <https://www.rfc-editor.org/rfc/rfc9110>
17. RFC 5869, _HMAC-based Extract-and-Expand Key Derivation Function (HKDF)_. <https://www.rfc-editor.org/rfc/rfc5869>
18. W3C, _Web Cryptography API_, Recommendation, 26 January 2017 (§27 AES-GCM, §31 HKDF, `[SecureContext]`);
    MDN, "Secure contexts". <https://www.w3.org/TR/2017/REC-WebCryptoAPI-20170126/>,
    <https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts>
19. RFC 8838, _Trickle ICE_. <https://www.rfc-editor.org/rfc/rfc8838>
20. Sam Dutton, "Build the backend services needed for a WebRTC app", web.dev, 2013.
    <https://web.dev/articles/webrtc-infrastructure>
21. Cloudflare Realtime, TURN FAQ. <https://developers.cloudflare.com/realtime/turn/faq/>
22. RFC 8832, _WebRTC Data Channel Establishment Protocol_, §5.1. <https://www.rfc-editor.org/rfc/rfc8832>
23. RFC 8831, _WebRTC Data Channels_, §5 (SCTP over DTLS) and §6.6 (message size).
    <https://www.rfc-editor.org/rfc/rfc8831>
24. RFC 8841, _SDP Offer/Answer Procedures for SCTP over DTLS Transport_, §6.1.
    <https://www.rfc-editor.org/rfc/rfc8841>
25. MDN, "Using WebRTC data channels", "Understanding message size limits".
    <https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Using_data_channels>
26. RFC 4787, _NAT Behavioral Requirements for Unicast UDP_, §4.1 (REQ-1). It deliberately doesn't use the term
    "symmetric NAT", which is RFC 3489's. <https://www.rfc-editor.org/rfc/rfc4787>
27. Bryan Ford, Pyda Srisuresh and Dan Kegel, "Peer-to-Peer Communication Across Network Address Translators", USENIX
    Annual Technical Conference, 2005, §6.2. <https://bford.info/pub/net/p2pnat/> (summarised in RFC 5128 §4).
28. Lasse Lumiaho and Varun Singh, "The Big Churn: learning from real usage stats", webrtcHacks, 2016.
    <https://webrtchacks.com/usage-stats/>
29. _Using Multicast DNS to protect privacy when exposing ICE candidates_, draft-ietf-mmusic-mdns-ice-candidates-03,
    an expired Internet-Draft, never published as an RFC.
    <https://datatracker.ietf.org/doc/draft-ietf-mmusic-mdns-ice-candidates/>
