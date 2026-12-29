// The real TrackerSignaller of link-room 0.2.0, unchanged, against the Worker in workerd on this machine.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import WebSocket from 'ws';

const LINK_ROOM =
    process.env.LINK_ROOM ??
    fileURLToPath(
      new URL('../../../node_modules/link-room/dist', import.meta.url)
    ),
  { signallerFor } = await import(`${LINK_ROOM}/signalling/rendezvous.js`),
  { createRoomSecret, deriveRoomKeys, seal, unseal } = await import(
    `${LINK_ROOM}/link.js`
  ),
  ORIGIN = 'https://civ.one',
  hard = setTimeout_(() => {
    console.error('Took too long.');
    process.exit(2);
  }, 58_000);

function setTimeout_(...args) {
  const timer = globalThis.setTimeout(...args);
  timer.unref();
  return timer;
}

let trace = [];

// Waits on what is meant to happen and not for a set time, as a busy machine is slow.
const until = async (check, most = 15_000) => {
  for (let waited = 0; !check() && waited < most; waited += 20) {
    await wait(20);
  }
};

const start = (bindings = {}, more = {}) =>
  new Miniflare(
    convertV4MiniflareOptions({
      telemetry: { enabled: false },
      host: '127.0.0.1',
      port: 0,
      cf: false,
      modules: true,
      scriptPath: fileURLToPath(new URL('../src/worker.js', import.meta.url)),
      compatibilityDate: '2026-12-01',
      bindings: { ALLOWED_ORIGINS: ORIGIN, TRACE: '1', ...bindings },
      durableObjects: { ROOMS: { className: 'Room', useSQLite: true } },
      handleStructuredLogs: ({ message }) => {
        if (/^trace /.test(message)) {
          trace.push(message);
        } else {
          console.error(message);
        }
      },
      ...more,
    })
  );

// Node's own sends no Origin, and this counts what is sent.
const counted = (counts, origin = ORIGIN) =>
  class extends WebSocket {
    constructor(url) {
      super(url, { origin });
      counts.connects = (counts.connects ?? 0) + 1;
    }
    send(data) {
      counts.sends = (counts.sends ?? 0) + 1;
      counts.largest = Math.max(counts.largest ?? 0, Buffer.byteLength(data));
      super.send(data);
    }
  };

const hex = (bytes) => Buffer.from(bytes).toString('hex'),
  // About what a browser on a machine with many addresses says: 24 candidates.
  sdp = (kind) =>
    [
      `v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=${kind}\r\nt=0 0`,
      ...Array.from(
        { length: 24 },
        (_, index) =>
          `a=candidate:${
            1000000000 + index
          } 1 udp 2122260223 2001:db8:85a3:8d3:1319:8a2e:370:${7000 + index} ${
            50000 + index
          } typ srflx raddr 2001:db8:85a3:8d3:1319:8a2e:370:7348 rport 50000 generation 0 network-id 1`
      ),
      `a=fingerprint:sha-256 ${Array(32).fill('AB').join(':')}`,
    ].join('\r\n'),
  room = async (base) => {
    const secret = createRoomSecret(),
      { topic, key } = await deriveRoomKeys('civ.one', secret);
    return { topic, key, url: `${base}/${hex(topic)}` };
  },
  raw = async (url, origin = ORIGIN) => {
    const socket = new WebSocket(url, { origin }),
      heard = [];
    socket.on('message', (data) => heard.push(JSON.parse(String(data))));
    const outcome = await new Promise((resolve) => {
      socket.on('open', () => resolve('open'));
      socket.on('unexpected-response', (request, response) => {
        resolve(response.statusCode);
        request.destroy();
      });
      socket.on('error', () => {});
    });
    return {
      socket,
      heard,
      outcome,
      closed: new Promise((resolve) =>
        socket.on('close', (code) => resolve(code))
      ),
    };
  },
  announce = (topic, id, fields = {}) =>
    JSON.stringify({
      action: 'announce',
      info_hash: Buffer.from(topic).toString('latin1'),
      peer_id: id.padEnd(20, '.'),
      ...fields,
    });

// A host and a joiner, by link-room's own signaller. Says how long the answer took.
const introduce = async (addresses, { topic, key }, { gap = 0 } = {}) => {
  const host = {},
    joiner = {},
    warnings = [],
    offers = [],
    listening = signallerFor(addresses, { WebSocket: counted(host) }).listen(
      topic,
      async (sealed) => {
        offers.push(sealed);
        const offer = await unseal(key, 'offer', sealed);
        assert.equal(offer.sdp, sdp('offer'));
        return seal(key, 'answer', { v: 1, id: offer.id, sdp: sdp('answer') });
      },
      { onWarning: ({ message }) => warnings.push(message) }
    );
  await until(() => (host.sends ?? 0) >= 1);
  await wait(400 + gap);
  const woken = trace.filter((line) => line === 'trace woken').length,
    began = performance.now(),
    sealed = await seal(key, 'offer', { v: 1, id: 'one', sdp: sdp('offer') });
  let offering;
  const answer = await Promise.race([
    new Promise((resolve) => {
      offering = signallerFor(addresses, {
        WebSocket: counted(joiner),
      }).offer(topic, sealed, resolve, {
        onWarning: ({ message }) => warnings.push(message),
      });
    }),
    wait(20_000).then(() => null),
  ]);
  const took = performance.now() - began;
  offering.close();
  listening.close();
  assert.ok(answer, 'the joiner was answered');
  assert.equal((await unseal(key, 'answer', answer)).sdp, sdp('answer'));
  await wait(100);
  return {
    took: Math.round(took),
    offers: offers.length,
    host,
    joiner,
    warnings,
    wokenAgain: trace.filter((line) => line === 'trace woken').length - woken,
  };
};

let failed = 0;
// `node test/run.mjs quick`, or `slept`, `seconds` or `CPU` for one that takes a while: each run ends within a minute.
const only = process.argv[2],
  SLOW = /slept|19 seconds|CPU/;
const test = async (name, run) => {
  if (only && (only === 'quick' ? SLOW.test(name) : !name.includes(only))) {
    return;
  }
  const began = performance.now();
  try {
    const said = await run();
    console.log(
      `ok   ${((performance.now() - began) / 1000).toFixed(1)}s ${name}${
        said ? `: ${JSON.stringify(said)}` : ''
      }`
    );
  } catch (error) {
    failed++;
    console.log(`FAIL ${name}: ${error.stack}`);
  }
};

const mf = start(),
  base = String(await mf.ready)
    .replace(/^http/, 'ws')
    .replace(/\/$/, '');

try {
  await test('a joiner is answered by the host', async () => {
    const place = await room(base),
      result = await introduce([place.url], place);
    assert.equal(result.offers, 1);
    assert.deepEqual(result.warnings, []);
    return result;
  });

  await test('and after the room has slept', async () => {
    const place = await room(base);
    trace = [];
    const result = await introduce([place.url], place, { gap: 13_000 });
    assert.equal(result.wokenAgain, 1);
    return result;
  });

  await test('what a waiting host and an unanswered joiner send in 19 seconds', async () => {
    const quick = start({ ANNOUNCE_INTERVAL: '10', TRACE: '' });
    try {
      const at = String(await quick.ready)
          .replace(/^http/, 'ws')
          .replace(/\/$/, ''),
        [one, two] = [await room(at), await room(at)],
        host = {},
        joiner = {},
        listening = signallerFor([one.url], {
          WebSocket: counted(host),
        }).listen(one.topic, async () => null),
        offering = signallerFor([two.url], {
          WebSocket: counted(joiner),
        }).offer(two.topic, 'sealed', () => {});
      await wait(19_000);
      listening.close();
      offering.close();
      // At 0 and 10 seconds, as the room asked for; and at 0, 5, 10 and 15.
      assert.equal(host.sends, 2);
      assert.equal(joiner.sends, 4);
      return { host, joiner };
    } finally {
      await quick.dispose();
    }
  });

  await test('two rooms do not hear each other, and a topic must match its address', async () => {
    const one = await room(base),
      two = await room(base),
      host = await raw(one.url),
      stranger = await raw(one.url);
    host.socket.send(announce(one.topic, 'host'));
    stranger.socket.send(announce(two.topic, 'stranger'));
    assert.equal(await stranger.closed, 1008);
    assert.equal(host.heard.length, 1);
    host.socket.terminate();
  });

  await test('an oversize message closes the socket and reaches nobody', async () => {
    const { url, topic } = await room(base),
      host = await raw(url),
      sender = await raw(url),
      offer = (length) => ({
        offers: [
          { offer: { type: 'offer', sdp: 'x'.repeat(length) }, offer_id: 'a' },
        ],
      });
    host.socket.send(announce(topic, 'host'));
    await until(() => host.heard.length === 1);
    sender.socket.send(announce(topic, 'sender', offer(60_000)));
    await until(() => host.heard.length === 2);
    assert.equal(host.heard.filter(({ offer }) => offer).length, 1);
    sender.socket.send(announce(topic, 'sender', offer(70_000)));
    assert.equal(await sender.closed, 1009);
    assert.equal(host.heard.filter(({ offer }) => offer).length, 1);
    host.socket.terminate();
  });

  await test('another origin, none, and a wrong address are refused', async () => {
    const { url } = await room(base),
      outcomes = [
        (await raw(url, 'https://elsewhere.example')).outcome,
        (await raw(url, null)).outcome,
        (await raw(`${base}/lobby`)).outcome,
      ];
    assert.deepEqual(outcomes, [403, 403, 404]);
    return outcomes;
  });

  await test('a full room is refused, and has a place again once one leaves', async () => {
    const { url } = await room(base),
      sockets = [];
    for (let index = 0; index < 16; index++) {
      sockets.push(await raw(url));
    }
    assert.ok(sockets.every(({ outcome }) => outcome === 'open'));
    const { outcome } = await raw(url);
    assert.equal(outcome, 503);
    sockets[0].socket.close();
    await sockets[0].closed;
    const next = await raw(url);
    assert.equal(next.outcome, 'open');
    [...sockets, next].forEach(({ socket }) => socket.terminate());
    return { places: 16, seventeenth: outcome };
  });

  await test('a socket that says too much is cut off', async () => {
    const { url, topic } = await room(base),
      { socket, heard, closed } = await raw(url);
    for (let index = 0; index < 40; index++) {
      socket.send(announce(topic, 'loud'));
    }
    const code = await closed;
    assert.equal(code, 1008);
    assert.equal(heard.length, 20);
    return { answered: heard.length, code };
  });

  await test('an offer reaches everybody who listens, so that others cannot keep it from the host', async () => {
    const { url, topic } = await room(base),
      listeners = [];
    // One at a time, as whether the first or the last to come is served first is the runtime's to say.
    for (let index = 0; index < 14; index++) {
      const listener = await raw(url);
      listener.socket.send(announce(topic, `listener${index}`));
      await until(() => listener.heard.length === 1);
      listeners.push(listener);
    }
    const joiner = await raw(url);
    joiner.socket.send(
      announce(topic, 'joiner', {
        offers: Array.from({ length: 5 }, (_, index) => ({
          offer: { type: 'offer', sdp: 'o' },
          offer_id: `copy${index}`,
        })),
      })
    );
    await until(() => joiner.heard.length === 1);
    await wait(200);
    const reached = listeners.filter(({ heard }) =>
      heard.some(({ offer }) => offer)
    ).length;
    [...listeners, joiner].forEach(({ socket }) => socket.close());
    assert.equal(reached, 14);
  });

  await test('a host answering many joiners is not cut off', async () => {
    const { url, topic } = await room(base),
      host = await raw(url);
    let answered = 0;
    host.socket.on('message', (data) => {
      const { offer, offer_id, peer_id } = JSON.parse(String(data));
      if (offer) {
        host.socket.send(
          announce(topic, 'host', {
            to_peer_id: peer_id,
            offer_id,
            answer: { type: 'answer', sdp: 'yes' },
          })
        );
      }
    });
    host.socket.send(announce(topic, 'host'));
    await until(() => host.heard.length === 1);
    const joiners = await Promise.all(
      Array.from({ length: 10 }, () => raw(url))
    );
    joiners.forEach(({ socket }, joiner) => {
      socket.on('message', (data) => {
        answered += JSON.parse(String(data)).answer ? 1 : 0;
      });
      for (let index = 0; index < 4; index++) {
        socket.send(
          announce(topic, `joiner${joiner}`, {
            offers: [{ offer: { type: 'offer', sdp: 'o' }, offer_id: 'a' }],
          })
        );
      }
    });
    await until(() => answered === 40);
    assert.equal(answered, 40);
    assert.equal(host.socket.readyState, WebSocket.OPEN);
    [host, ...joiners].forEach(({ socket }) => socket.terminate());
    return { answered };
  });

  await test('nonsense closes the socket it came from and not the room', async () => {
    const { url, topic } = await room(base),
      host = await raw(url),
      codes = [];
    host.socket.send(announce(topic, 'host'));
    for (const nonsense of [
      '{',
      'null',
      '[]',
      '{"action":"scrape"}',
      Buffer.from('x'),
    ]) {
      const { socket, closed } = await raw(url);
      socket.send(nonsense);
      codes.push(await closed);
    }
    const odd = await raw(url);
    odd.socket.send(announce(topic, 'odd', { offers: [null, 1, {}] }));
    await until(() => odd.heard.length === 1);
    assert.equal(odd.heard.length, 1);
    assert.equal(odd.socket.readyState, WebSocket.OPEN);
    assert.equal(host.socket.readyState, WebSocket.OPEN);
    [host, odd].forEach(({ socket }) => socket.terminate());
    return codes;
  });

  await test('with this place refusing everybody, as past a daily limit, a second place still introduces them', async () => {
    const other = start({ ALLOWED_ORIGINS: ORIGIN }),
      closed = start({ ALLOWED_ORIGINS: '' });
    try {
      const place = await room(''),
        address = async (each) =>
          `${String(await each.ready).replace(/^http/, 'ws')}${hex(
            place.topic
          )}`,
        result = await introduce(
          [await address(closed), await address(other)],
          place
        );
      assert.ok(result.warnings.length > 0);
      return { took: result.took, warnings: result.warnings.length };
    } finally {
      await other.dispose();
      await closed.dispose();
    }
  });

  await test('one address opening many connections is refused, with the rate limit bound', async () => {
    const limited = start(
      {},
      {
        ratelimits: {
          CONNECTIONS: {
            namespace_id: '1001',
            simple: { limit: 5, period: 60 },
          },
        },
      }
    );
    try {
      const place = await room(''),
        url = `${String(await limited.ready).replace(/^http/, 'ws')}${hex(
          place.topic
        )}`,
        outcomes = [];
      for (let index = 0; index < 7; index++) {
        const { outcome, socket } = await raw(url);
        outcomes.push(outcome);
        socket.terminate();
      }
      assert.deepEqual(outcomes, [...Array(5).fill('open'), 429, 429]);
      return outcomes;
    } finally {
      await limited.dispose();
    }
  });

  await test('what a message costs in CPU here', async () => {
    const free = start({ MESSAGE_BURST: '1000000', TRACE: '' });
    try {
      const place = await room(''),
        url = `${String(await free.ready).replace(/^http/, 'ws')}${hex(
          place.topic
        )}`,
        // workerd's own CPU time, from the system.
        cpu = () =>
          execFileSync('ps', ['-axo', 'ppid=,time=,comm='])
            .toString()
            .split('\n')
            .filter(
              (line) =>
                line.trim().startsWith(`${process.pid} `) &&
                line.includes('workerd')
            )
            .map((line) =>
              line
                .trim()
                .split(/\s+/)[1]
                .split(':')
                .reduce((sum, part) => sum * 60 + Number(part), 0)
            ),
        spent = (from, to) =>
          Math.max(...to.map((each, index) => each - from[index])),
        host = await raw(url),
        joiner = await raw(url),
        sealed = await seal(place.key, 'offer', {
          v: 1,
          id: 'one',
          sdp: sdp('offer'),
        }),
        send = async (socket, heard, text, count) => {
          const target = heard.length + count,
            before = cpu(),
            began = performance.now();
          for (let index = 0; index < count; index++) socket.send(text);
          while (heard.length < target) await wait(5);
          return {
            messages: count,
            bytes: Buffer.byteLength(text),
            cpuMsEach: Number(
              ((spent(before, cpu()) * 1000) / count).toFixed(3)
            ),
            wallMsEach: Number(
              ((performance.now() - began) / count).toFixed(3)
            ),
          };
        };
      const plain = await send(
          host.socket,
          host.heard,
          announce(place.topic, 'host'),
          200
        ),
        offers = await send(
          joiner.socket,
          joiner.heard,
          announce(place.topic, 'joiner', {
            offers: Array(5).fill({
              offer: { type: 'offer', sdp: sealed },
              offer_id: 'a'.repeat(20),
            }),
          }),
          100
        );
      host.socket.terminate();
      joiner.socket.terminate();
      return { plain, offers };
    } finally {
      await free.dispose();
    }
  });
} finally {
  await mf.dispose();
  clearTimeout(hard);
}

console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
