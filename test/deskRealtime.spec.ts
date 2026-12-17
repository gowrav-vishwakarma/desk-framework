// @vitest-environment node
import { createServer, type Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDeskRealtime, type DeskRealtime } from '../src/realtime/deskRealtime';

/** A small stand-in for the ops socket server: tickets are single use, every connection is counted. */
let http: HttpServer;
let io: Server;
let url = '';
const tickets = new Set<string>();
let issued = 0;
let connections = 0;

const ticket = async () => {
  const value = `t${++issued}`;
  tickets.add(value);
  return { ticket: value, path: '/api/ws', namespaces: ['ws-session', 'ws-company'] };
};

/** One browser's tab lock (the Web Locks API's queue for one name). */
function fakeLocks() {
  const queues = new Map<string, Array<() => void>>();
  return {
    request(name: string, options: { signal?: AbortSignal }, work: () => Promise<unknown>) {
      return new Promise((resolve, reject) => {
        const queue = queues.get(name) ?? [];
        queues.set(name, queue);
        const start = () => {
          Promise.resolve(work()).then(resolve, reject).finally(() => {
            queue.shift();
            queue[0]?.();
          });
        };
        options.signal?.addEventListener('abort', () => {
          const at = queue.indexOf(start);
          if (at > 0) queue.splice(at, 1), reject(new Error('aborted'));
        });
        queue.push(start);
        if (queue.length === 1) start();
      });
    },
  } as unknown as LockManager;
}

const until = async (check: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
};
const sockets = (namespace: string) => io.of(`/${namespace}`).sockets.size;
const started: DeskRealtime[] = [];
const start = (key: string, locks: LockManager | null, ticketFn: () => Promise<{ ticket: string; path: string; namespaces: string[] } | null> = ticket) => {
  const client = startDeskRealtime({ url, key, ticket: ticketFn, retry: { minMs: 20, maxMs: 200 }, tabs: { locks, channel: locks ? (name) => new BroadcastChannel(name) : null } });
  started.push(client);
  return client;
};

beforeAll(async () => {
  http = createServer();
  io = new Server(http, {
    path: '/api/ws',
    transports: ['websocket'],
    allowRequest: (req, done) => {
      const value = new URL(req.url ?? '', 'http://x').searchParams.get('ticket') ?? '';
      const ok = tickets.delete(value);
      if (ok) connections++;
      done(null, ok);
    },
  });
  io.of('/ws-session');
  io.of('/ws-company');
  await new Promise<void>((resolve) => http.listen(0, resolve));
  url = `http://127.0.0.1:${(http.address() as { port: number }).port}`;
});

afterAll(async () => {
  started.forEach((c) => c.stop());
  await io.close();
});

describe('desk realtime client', () => {
  it('opens every namespace of its ticket on one connection; handlers hear their event; off stops them', async () => {
    const before = connections;
    const client = start('one', null);
    await until(() => client.connected.value && sockets('ws-company') === 1 && sockets('ws-session') === 1);
    expect(connections - before).toBe(1);
    const heard: unknown[] = [];
    const off = client.on('ws-company', 'company.changed', (p) => heard.push(p));
    io.of('/ws-company').emit('company.changed', { version: 1 });
    io.of('/ws-session').emit('company.changed', { wrong: 'namespace' });
    await until(() => heard.length === 1);
    off();
    io.of('/ws-company').emit('company.changed', { version: 2 });
    await new Promise((r) => setTimeout(r, 100));
    expect(heard).toEqual([{ version: 1 }]);
    client.stop();
    await until(() => sockets('ws-company') === 0);
  });

  it('tabs of one key share one connection and all hear it; when the holding tab stops, the next one connects', async () => {
    const locks = fakeLocks();
    const first = start('shared', locks);
    const second = start('shared', locks);
    await until(() => sockets('ws-company') === 1);
    await new Promise((r) => setTimeout(r, 100));
    expect(sockets('ws-company')).toBe(1);
    const heard: string[] = [];
    first.on('ws-company', 'note', () => heard.push('first'));
    second.on('ws-company', 'note', () => heard.push('second'));
    io.of('/ws-company').emit('note', 1);
    await until(() => heard.length === 2);
    expect(heard.sort()).toEqual(['first', 'second']);
    first.stop();
    await until(() => second.connected.value);
    expect(sockets('ws-company')).toBe(1);
    second.stop();
    await until(() => sockets('ws-company') === 0);
  });

  it('a closed connection (the server ended the session) comes back with a new ticket; a refused or failing ticket call waits and tries again; null stops', async () => {
    const client = start('again', null);
    await until(() => client.connected.value);
    const used = issued;
    io.of('/ws-company').disconnectSockets(true);
    await until(() => issued > used && client.connected.value);

    let calls = 0;
    const flaky = start('flaky', null, async () => {
      calls++;
      if (calls < 3) throw new Error('server away');
      return calls === 3 ? { ticket: 'never-issued', path: '/api/ws', namespaces: ['ws-company'] } : null;
    });
    await until(() => calls === 4);
    await new Promise((r) => setTimeout(r, 300));
    expect(calls).toBe(4);
    expect(flaky.connected.value).toBe(false);
    client.stop();
  });

  it('offline closes the connection at once; online connects again at once, not after the grown wait', async () => {
    const network = new EventTarget();
    let away = false;
    let tries = 0;
    const client = startDeskRealtime({
      url,
      key: 'network',
      ticket: async () => {
        tries++;
        if (away) throw new Error('offline');
        return ticket();
      },
      retry: { minMs: 50, maxMs: 60_000 },
      tabs: { locks: null, channel: null },
      network,
    });
    started.push(client);
    await until(() => client.connected.value);
    away = true;
    network.dispatchEvent(new Event('offline'));
    await until(() => !client.connected.value);
    // Offline a while: each failed try doubles the wait (100 ms .. 3.2 s after the sixth).
    const before = tries;
    await until(() => tries >= before + 6, 8_000);
    away = false;
    const at = Date.now();
    network.dispatchEvent(new Event('online'));
    await until(() => client.connected.value, 1000);
    expect(Date.now() - at).toBeLessThan(1000);
    client.stop();
  }, 12_000);
});
