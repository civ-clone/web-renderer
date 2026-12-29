// Introduces two browsers to each other and carries nothing else: the part of the WebTorrent tracker protocol that
//  link-room's TrackerSignaller speaks. No storage, timers or alarms are used, so an idle room hibernates and costs
//  no duration. Everything known about a socket is in its attachment, which lasts as long as the socket does.
import { DurableObject } from 'cloudflare:workers';

const TOPIC = /^\/([0-9a-f]{40})$/,
  number = (value, fallback) => Number(value ?? fallback),
  limits = (env) => ({
    // One announce carries five copies of a sealed offer.
    bytes: number(env.MAX_MESSAGE_BYTES, 64 * 1024),
    sockets: number(env.MAX_SOCKETS, 16),
    // Messages a socket may send at once, and how many a second it gets back.
    burst: number(env.MESSAGE_BURST, 20),
    refill: number(env.MESSAGES_PER_SECOND, 0.5),
    // Seconds between a host's announces: link-room allows 10 to 120.
    interval: number(env.ANNOUNCE_INTERVAL, 90),
  }),
  hex = (binary) =>
    Array.from(binary, (character) =>
      character.charCodeAt(0).toString(16).padStart(2, '0')
    ).join(''),
  // A 20-byte value, as a string of one character to each byte.
  isId = (value) =>
    typeof value === 'string' && /^[\u0000-\u00ff]{20}$/.test(value),
  isSealed = (value, type) =>
    value?.type === type && typeof value.sdp === 'string',
  refuse = (status, reason) => new Response(reason, { status });

export default {
  async fetch(request, env) {
    const topic = TOPIC.exec(new URL(request.url).pathname)?.[1],
      origins = (env.ALLOWED_ORIGINS ?? '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);

    // Everything that can be turned away here never reaches a room, so costs a Worker request and no more.
    if (!topic) {
      return refuse(404, 'No such room.');
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return refuse(426, 'WebSockets only.');
    }

    if (!origins.includes(request.headers.get('Origin'))) {
      return refuse(403, 'Not from here.');
    }

    // Optional: Cloudflare's rate limiting binding. The address is its key and is kept nowhere by this code.
    if (env.CONNECTIONS) {
      const { success } = await env.CONNECTIONS.limit({
        key: request.headers.get('CF-Connecting-IP') ?? 'unknown',
      });

      if (!success) {
        return refuse(429, 'Too many connections.');
      }
    }

    return env.ROOMS.get(env.ROOMS.idFromName(topic)).fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);

    this.limits = limits(env);
    this.trace('woken');
  }

  // For the tests alone, which count how often a room is woken.
  trace(event) {
    if (this.env.TRACE) {
      console.log(`trace ${event}`);
    }
  }

  fetch(request) {
    if (this.open().length >= this.limits.sockets) {
      return refuse(503, 'The room is full.');
    }

    const { 0: client, 1: server } = new WebSocketPair();

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      topic: TOPIC.exec(new URL(request.url).pathname)[1],
      id: null,
      listening: false,
      // Offers handed to this socket that it hasn't answered.
      owed: 0,
      tokens: this.limits.burst,
      at: Date.now(),
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket, data) {
    this.trace('message');

    const peer = socket.deserializeAttachment(),
      now = Date.now(),
      { bytes, burst, refill, interval } = this.limits;

    // A character is at least a byte, so a long string needs no encoding to be known for one.
    if (
      typeof data !== 'string' ||
      data.length > bytes ||
      new TextEncoder().encode(data).length > bytes
    ) {
      socket.close(1009, 'Too large.');

      return;
    }

    let message;

    try {
      message = JSON.parse(data);
    } catch {
      message = null;
    }

    const answering = isSealed(message?.answer, 'answer');

    peer.tokens = Math.min(
      burst,
      peer.tokens + ((now - peer.at) / 1000) * refill
    );
    peer.at = now;

    // An answer to an offer this room handed over is paid for by that offer, so that a host isn't cut off for
    //  answering everybody who came.
    if (answering && peer.owed > 0) {
      peer.owed--;
    } else if (--peer.tokens < 0) {
      socket.close(1008, 'Too many messages.');

      return;
    }

    if (
      message?.action !== 'announce' ||
      !isId(message.info_hash) ||
      hex(message.info_hash) !== peer.topic ||
      !isId(message.peer_id) ||
      // A socket is one peer, so can't take another's name later.
      (peer.id !== null && peer.id !== message.peer_id)
    ) {
      socket.close(1008, 'Not understood.');

      return;
    }

    const { info_hash, peer_id } = message,
      others = () =>
        this.open()
          .filter((other) => other !== socket)
          .map((other) => [other, other.deserializeAttachment()]);

    if (peer.id === null && others().some(([, { id }]) => id === peer_id)) {
      socket.close(1008, 'That name is taken.');

      return;
    }

    peer.id = peer_id;

    if (answering) {
      socket.serializeAttachment(peer);

      const [to] =
        others().find(([, { id }]) => id === message.to_peer_id) ?? [];

      to?.send(
        JSON.stringify({
          action: 'announce',
          info_hash,
          peer_id,
          offer_id: message.offer_id,
          answer: { type: 'answer', sdp: message.answer.sdp },
        })
      );

      return;
    }

    const offers = (
      Array.isArray(message.offers) ? message.offers.slice(0, 10) : []
    ).filter((each) => isSealed(each?.offer, 'offer'));

    // Whoever announces with nothing to offer is waiting to be offered something: that is the host. A public tracker
    //  hands offers to anybody. Handing them only to those waiting means one copy is enough, and that other guests
    //  aren't sent it.
    peer.listening = offers.length === 0;
    socket.serializeAttachment(peer);
    socket.send(JSON.stringify({ action: 'announce', info_hash, interval }));

    // To all of them: stopping at as many as there are copies, a few others listening besides the host could keep
    //  every offer from it.
    if (offers.length === 0) {
      return;
    }

    others()
      .filter(([, { listening }]) => listening)
      .forEach(([other, state], index) => {
        const { offer, offer_id } = offers[index % offers.length];

        state.owed = Math.min(state.owed + 1, 64);
        other.serializeAttachment(state);
        other.send(
          JSON.stringify({
            action: 'announce',
            info_hash,
            peer_id,
            offer_id,
            offer: { type: 'offer', sdp: offer.sdp },
          })
        );
      });
  }

  webSocketClose(socket) {
    this.trace('closed');
    socket.close();
  }

  webSocketError(socket) {
    socket.close(1011);
  }

  open() {
    return this.ctx
      .getWebSockets()
      .filter(({ readyState }) => readyState === WebSocket.OPEN);
  }
}
