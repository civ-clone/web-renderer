# Network play between browsers: rooms, links and transports

How two or more browsers play one game with no game server: one player's page hosts a _room_, and the others join it
from a link. This is the design for the connecting part of [#162](https://github.com/civ-clone/web-renderer/issues/162),
with the sources it rests on, and a record of the proof of concept that shows it working.

Checked on 2026-12-08. Numbers in square brackets are the [references](#references) at the end. Where a source says
less than is commonly claimed for it, that is said here.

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
- **A first cut in civ.one, behind `?p2p=1`:** civ-clone/web-renderer#1798, merged and not offered in any menu
  without the flag. The host's page shows a link and relays between the worker and each guest; the worker gives each
  guest's seat a transport and a client of its own, so the visibility filter that serves the local player serves
  them; a guest's page has no worker. A guest whose connection goes is waited for, then played by the computer until
  they are back. What it doesn't do yet is in civ-clone/web-renderer#1830. It also has no setting yet for ICE servers
  or the rendezvous, and doesn't keep the host's signing key, so a host that loads its page again makes a new link.
- **Played by hand in civ.one:** a Chrome host and a Firefox guest on one machine, past turn 80.
- **Talks between two people are not designed yet.** The talks there are were written for a person facing a computer
  player: they open themselves, hold up whoever moved, and offer a script. Between two people nothing opens of its
  own accord for now; a Diplomat's Meet with Leader still opens the scripted talks. Two people can't yet agree peace.
  What is wanted is offers either may send when they choose, answered when the other gets to them, with nothing
  waiting on the answer.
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
  noticed when ICE gives up, which took some tens of seconds. Since 0.2.0 the library has a heartbeat of its own: a
  peer not heard from for six seconds is `unsteady`, and after thirty it is closed. civ.one waits eight seconds more
  for a guest whose connection has closed before the computer plays their seat.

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
  `packages/worker-client/Game.ts` still refuses a second human seat at the host's own page, which is what is left of
  that issue.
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
