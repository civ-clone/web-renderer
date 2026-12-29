# Introducing players to each other, without a bill

Two browsers that play a game together ([network-play.md](network-play.md)) have to find each other first. Today they do
through public WebTorrent trackers and Nostr relays, several of each kind, and none of them ours to rely on. This is
what I found when I looked at an introduction service of our own
([#163](https://github.com/civ-clone/web-renderer/issues/163)) on Cloudflare's free plan. A prototype is in
[services/introduction](../services/introduction). It isn't deployed, and the game doesn't use it.

**It works, and I'd add it beside the public places, not instead of them.** `link-room` 0.2.0 speaks to it unchanged. It
carries no part of a game: only the two sealed messages with which two pages find each other.

## Would it ever cost anything?

I don't think it can, on an account that is on the Workers Free plan. Past a limit "further operations on your Durable
Objects may fail with an error" [1], until midnight UTC, and the pages give a price for more only on the paid plan.
Cloudflare doesn't say in so many words that a free account is never charged. It rests on the account and not on the
code:

- The account stays on Free, with no way to pay added, and is used for nothing else, as the limits are for all of it.
- On the paid plan the same use is charged for, and a spending limit there "does not guarantee a maximum invoice amount"
  [3].
- Cloudflare's TURN relays aren't turned on in it: 1,000 GB a month are free, then it is $0.05 a GB [4], and I found no
  way to cap it.

I couldn't confirm that an account needs no card: the documentation doesn't say, and only the product pages do.

## How many games

| Limit, each day             | Free        | What uses it                                               |
| --------------------------- | ----------- | ---------------------------------------------------------- |
| Worker requests [2]         | 100,000     | each connection                                            |
| Durable Object requests [1] | 100,000     | each connection, and what is sent over it                  |
| Durable Object time [1]     | 13,000 GB-s | only while something is happening: an idle room costs none |

A host's page stays connected for as long as somebody may join, and says so every 90 seconds. For a game of three hours:

|                               | Connections | Messages | Games a day, at worst | At best |
| ----------------------------- | ----------- | -------- | --------------------- | ------- |
| Two guests                    | 4           | 130      | about 750             | 9,500   |
| Six guests, some trying again | 22          | 187      | about 480             | 3,200   |

The messages are a host's 120 in three hours, and two each way for a guest who joins. The connections are one for the
host and one for each guest, and for a small game one more as the host's drops once. The larger has three guests who
fail to join and six connections that drop. Those are my guesses at a game, and the rest follows from them.

The two ends are because 20 messages count as one request for "billing-only" [1], and I couldn't confirm that the free
plan's daily limit counts them that way. These are worked out from the limits and from what I saw each page send, not
measured on Cloudflare. The free plan also allows 10 ms of processor time a request [2]: a message took 0.2 to 0.6 ms on
my machine.

## What could go wrong

- **Anybody can use up a day's allowance** with 100,000 requests, and nothing stops a script. That is no bill, but the
  service is gone until midnight UTC. So the public places stay beside it: with it refusing everybody, two pages still
  met through another place in the tests.
- **A host that is refused tries again every minute** for as long as its page is open.
- **Somebody with a game's link can fill its 16 places,** and nobody else then joins through it.

It takes messages of 64 KB at most, 20 at once and then one every two seconds, and an offer goes only to those who say
they wait for one. Other sites' pages are refused, but a script can say it is one of ours. One address may make about 30
connections a minute, which Cloudflare counts roughly and place by place.

## What it doesn't solve

Some networks never let two browsers connect directly, however they are introduced. That needs a relay (TURN), which
carries the whole game and so has a cost, or a server that holds the game
([#165](https://github.com/civ-clone/web-renderer/issues/165)), which both sides can always reach.

## To use it

1. Make a Cloudflare account on the free plan, as above.
2. Set `ALLOWED_ORIGINS` in `wrangler.jsonc` to every place the game is played from, separated by commas: civ.one, the
   beta, and wherever else it is published.
3. Add `wrangler` to `services/introduction` with `pnpm add -D wrangler`, so that it waits a day as everything else
   does, then run `pnpm exec wrangler login` and `pnpm exec wrangler deploy` there. That gives it a `workers.dev`
   address. Cloudflare suggests a domain of one's own for anything that matters, which has to be on Cloudflare.
4. In `packages/network/network.ts`, make the room's secret first (`createRoomSecret`), and pass it to `hostRoom`. The
   room's topic comes from it (`deriveRoomKeys`), as 40 lower-case hexadecimal digits. Add `wss://<address>/<topic>` to
   `publicRendezvous` for `signallerFor`, as given alone it would replace the public places. Do the same where a room is
   joined.
5. After a day, compare Cloudflare's count with the connections and messages above. It counts every message whichever
   way the limit does, so it won't say which column is right: only passing 100,000 in a day would, or asking Cloudflare.

## Running its tests

They use the game's own copy of `link-room`, so install the root first.

```sh
cd services/introduction
pnpm install
pnpm test
```

They run the service in Cloudflare's own runtime on this machine, with the real `link-room`. They aren't part of `npm
test`.

## References

Read on 2026-12-29.

1. <https://developers.cloudflare.com/durable-objects/platform/pricing/>
2. <https://developers.cloudflare.com/workers/platform/limits/>
3. <https://developers.cloudflare.com/billing/manage/spend-management/>
4. <https://developers.cloudflare.com/realtime/turn/faq/>
