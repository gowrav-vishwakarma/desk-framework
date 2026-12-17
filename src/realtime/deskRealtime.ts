import { ref, type Ref } from 'vue';
import { Manager } from 'socket.io-client';

/** What the server's ticket endpoint answers (`POST /realtime/ticket` on an ops server). */
export interface DeskRealtimeTicket {
  ticket: string;
  path: string;
  namespaces: readonly string[];
  version?: number;
}

export interface DeskRealtimeOptions {
  /** The server's origin (`https://api.example`). */
  url: string;
  /**
   * A fresh ticket for each connection (a signed-in HTTP call). `null`: not signed in any more, the client stops (the
   * app's HTTP layer signs the person out). A throw: the server is away, tried again later.
   */
  ticket(): Promise<DeskRealtimeTicket | null>;
  /** Tabs with the same key share one connection (company and user): one tab holds it, the others hear through it. */
  key: string;
  /** Waits between tries after a failure: from `minMs`, doubling, up to `maxMs` (1 s .. 30 s). */
  retry?: { minMs?: number; maxMs?: number };
  /** Tests: the browser's tab lock and channel (default `navigator.locks`, `BroadcastChannel`; none: this tab connects). */
  tabs?: { locks?: Pick<LockManager, 'request'> | null; channel?: ((name: string) => BroadcastChannel) | null };
  /**
   * Where the browser says it went offline or came back (default `window`; none: no such events). Offline closes the
   * connection at once (a socket can stay open with no network); online tries again at once, waits started over.
   */
  network?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null;
}

export type DeskRealtimeHandler = (payload: unknown) => void;

export interface DeskRealtime {
  /** Runs `handler` for `event` on `namespace` (`ws-company`, `company.changed`), in every tab. Answers the off. */
  on(namespace: string, event: string, handler: DeskRealtimeHandler): () => void;
  /** Closes the connection (sign-out, company left); the next tab with the same key takes over only if it runs. */
  stop(): void;
  /** Whether this tab holds the connection and it is open. */
  readonly connected: Ref<boolean>;
}

const keyOf = (namespace: string, event: string) => `${namespace}\u0000${event}`;

/**
 * The browser side of an ops realtime server: one connection per browser and key, every namespace on it, tickets for
 * each connection, retries with growing waits. The socket only pushes; the app reloads over HTTP what a message names.
 */
export function startDeskRealtime(options: DeskRealtimeOptions): DeskRealtime {
  const handlers = new Map<string, Set<DeskRealtimeHandler>>();
  const connected = ref(false);
  const abort = new AbortController();
  const minMs = options.retry?.minMs ?? 1000;
  const maxMs = options.retry?.maxMs ?? 30_000;
  const locks = options.tabs?.locks === undefined ? (globalThis.navigator?.locks ?? null) : options.tabs.locks;
  const makeChannel = options.tabs?.channel === undefined ? (typeof BroadcastChannel === 'function' ? (name: string) => new BroadcastChannel(name) : null) : options.tabs.channel;
  const channel = locks && makeChannel ? makeChannel(`desk-realtime:${options.key}`) : null;
  const network = options.network === undefined ? (typeof window === 'undefined' ? null : window) : options.network;
  let manager: Manager | null = null;
  let wake: (() => void) | null = null;
  let wait = minMs;

  const deliver = (namespace: string, event: string, payload: unknown) => {
    for (const handler of handlers.get(keyOf(namespace, event)) ?? []) {
      try {
        handler(payload);
      } catch (error) {
        console.error(`desk realtime ${namespace}/${event} handler failed`, error);
      }
    }
  };
  if (channel) channel.onmessage = (message: MessageEvent<{ namespace: string; event: string; payload: unknown }>) => deliver(message.data.namespace, message.data.event, message.data.payload);

  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      wake = () => (clearTimeout(timer), resolve());
    });

  /** One connection with every namespace of its ticket; resolves when it closes (answers whether it ever opened). */
  const connectOnce = (ticket: DeskRealtimeTicket) =>
    new Promise<boolean>((resolve) => {
      const current = new Manager(options.url, { path: ticket.path, transports: ['websocket'], query: { ticket: ticket.ticket }, reconnection: false, autoConnect: false });
      manager = current;
      let opened = false;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        connected.value = false;
        current.engine?.close();
        if (manager === current) manager = null;
        resolve(opened);
      };
      for (const namespace of ticket.namespaces) {
        const socket = current.socket(`/${namespace}`);
        socket.onAny((event: string, payload: unknown) => {
          deliver(namespace, event, payload);
          channel?.postMessage({ namespace, event, payload });
        });
        socket.on('connect', () => {
          opened = true;
          connected.value = true;
        });
        socket.on('disconnect', finish);
        socket.on('connect_error', finish);
        socket.connect();
      }
      current.on('close', finish);
      current.on('error', finish);
    });

  const run = async () => {
    wait = minMs;
    while (!abort.signal.aborted) {
      let ticket: DeskRealtimeTicket | null | undefined;
      try {
        ticket = await options.ticket();
      } catch {
        ticket = undefined;
      }
      if (abort.signal.aborted) return;
      if (ticket === null) return api.stop();
      const startedAt = Date.now();
      const opened = ticket ? await connectOnce(ticket) : false;
      if (abort.signal.aborted) return;
      // A connection that held a while starts the waits over; refusals and failures wait longer each time.
      wait = opened && Date.now() - startedAt > maxMs ? minMs : Math.min(maxMs, wait * 2);
      await pause(Math.round(wait * (0.75 + Math.random() * 0.5)));
    }
  };

  const offline = () => manager?.engine?.close();
  const online = () => {
    wait = minMs;
    wake?.();
  };
  network?.addEventListener('offline', offline);
  network?.addEventListener('online', online);

  // One tab holds the connection (the browser's lock); when it closes, the next waiting tab takes the lock.
  if (locks) void locks.request(`desk-realtime:${options.key}`, { signal: abort.signal }, () => run()).catch(() => undefined);
  else void run();

  const api: DeskRealtime = {
    on(namespace, event, handler) {
      const key = keyOf(namespace, event);
      const set = handlers.get(key) ?? new Set();
      set.add(handler);
      handlers.set(key, set);
      return () => set.delete(handler);
    },
    stop() {
      if (abort.signal.aborted) return;
      abort.abort();
      network?.removeEventListener('offline', offline);
      network?.removeEventListener('online', online);
      wake?.();
      manager?.engine?.close();
      manager = null;
      connected.value = false;
      channel?.close();
    },
    connected,
  };
  return api;
}
