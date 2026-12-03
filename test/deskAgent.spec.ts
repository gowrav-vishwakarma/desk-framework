import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureDesk, deskHost } from '../src/host';
import { agentActing, agentCommitRefusal, agentWriteRefusal, isCommitAction, runAsAgent } from '../src/automation/agent/gate';
import { createAgentRuntime, toCloneable } from '../src/automation/agent/runtime';
import { AITALK_FRAME_MESSAGES, connectAgentFrame } from '../src/automation/agent/frame';
import { deskEventsSince, lastDeskEventId } from '../src/automation/events';
import { popDeskLayer, pushDeskLayer, runDeskAction, type DeskLayer } from '../src/keys/layers';
import { answerDeskConfirm, askDeskConfirm, deskConfirmAsked } from '../src/form/confirm';

const host = deskHost();
afterEach(() => configureDesk(host));

describe('the commit gate: an AI agent never commits for the user', () => {
  it('refuses a commit only while an agent call runs (awaits included), naming it, and records the refusal', async () => {
    expect(agentCommitRefusal('save the form')).toBeNull();
    const since = lastDeskEventId();
    const seen = await runAsAgent(async () => {
      await Promise.resolve();
      return [agentActing(), agentCommitRefusal('save the form')];
    });
    expect(seen[0]).toBe(true);
    expect(seen[1]).toMatchObject({ ok: false, reason: 'agent-commit', error: expect.stringContaining('cannot save the form') });
    expect(agentActing()).toBe(false);
    expect(deskEventsSince(since).map((event) => [event.type, event.detail])).toEqual([['agent-refused', 'save the form']]);
  });

  it("commit keys are the framework's Save and delete keys and the host's own; a write request is refused unless it only reads", async () => {
    configureDesk({ ...host, automation: { enabled: () => true, commitActions: ['action-post'] } });
    expect(['action-save', 'action-form-save', 'action-delete', 'action-post', 'action-next'].map(isCommitAction)).toEqual([true, true, true, true, false]);
    const reads = (url: string) => url.startsWith('/reports/');
    const answers = await runAsAgent(async () => [agentWriteRefusal('get', '/items'), agentWriteRefusal('post', '/reports/stock', reads), agentWriteRefusal('post', '/items?x=1', reads), agentWriteRefusal('delete', '/items/4', reads)]);
    expect(answers.map((answer) => answer?.error ?? null)).toEqual([null, null, expect.stringContaining('write POST /items'), expect.stringContaining('write DELETE /items/4')]);
    expect(agentWriteRefusal('post', '/items')).toBeNull();
  });

  it('a commit key run by an agent is refused and its handler never runs; the same key by the user runs', async () => {
    const save = vi.fn();
    const layer = { id: 991, modal: false, root: null, handlers: new Map([['action-save', [{ run: save }]]]), fields: new Map(), initialFocus: undefined, disableInitialFocus: false, disableSpatialMove: false, onAccept: undefined, onEscape: undefined, refocusOnEnter: false } as unknown as DeskLayer;
    pushDeskLayer(layer);
    try {
      expect(await runAsAgent(() => runDeskAction('action-save'))).toBe(false);
      expect(save).not.toHaveBeenCalled();
      expect(runDeskAction('action-save')).toBe(true);
      expect(save).toHaveBeenCalledTimes(1);
    } finally {
      popDeskLayer(layer);
    }
  });

  it("an agent may answer a question No, never Yes: the user confirms", async () => {
    const asked = askDeskConfirm({ title: 'Delete?', message: 'Delete PI-12?' });
    await runAsAgent(() => answerDeskConfirm(true));
    expect(deskConfirmAsked.value).not.toBeNull();
    await runAsAgent(() => answerDeskConfirm(false));
    expect(await asked).toBe(false);
  });
});

describe('the client-tool runtime', () => {
  it('runs a tool as the agent, waits for the page after one that may change it, and logs every call', async () => {
    const settle = vi.fn(async () => undefined);
    const runtime = createAgentRuntime({ core: false, settle });
    runtime.register([
      { name: 'read_it', level: 'read', run: () => ({ acting: agentActing() }) },
      { name: 'fill_it', level: 'fill', run: (args) => ({ value: args.value, fn: () => 1 }) },
    ]);
    expect(await runtime.call('read_it')).toEqual({ acting: true });
    expect(settle).not.toHaveBeenCalled();
    expect(await runtime.call('fill_it', { value: 5 })).toEqual({ value: 5 });
    expect(settle).toHaveBeenCalledTimes(1);
    expect(await runtime.call('nope')).toEqual({ ok: false, error: 'unknown desk tool: nope' });
    expect(runtime.log().map((call) => [call.name, call.ok])).toEqual([['read_it', true], ['fill_it', true], ['nope', false]]);
  });

  it("a page's tool answers while it is registered, then the one before it again; the manifest lists what answers now", async () => {
    const runtime = createAgentRuntime({ core: false });
    runtime.register([{ name: 'tool', level: 'read', run: () => 'app' }]);
    const remove = runtime.register([{ name: 'tool', level: 'fill', run: () => 'page' }, { name: 'page_only', level: 'read', run: () => 1 }]);
    expect([await runtime.call('tool'), runtime.manifest()]).toEqual(['page', [{ name: 'page_only', level: 'read' }, { name: 'tool', level: 'fill' }]]);
    remove();
    expect([await runtime.call('tool'), runtime.manifest()]).toEqual(['app', [{ name: 'tool', level: 'read' }]]);
  });

  it('a call over its time is answered as refused; the desk page tools are there by default; answers are plain data', async () => {
    const runtime = createAgentRuntime({ core: false, timeoutMs: 20 });
    runtime.register([{ name: 'slow', level: 'read', run: () => new Promise((resolve) => setTimeout(resolve, 200)) }]);
    expect(await runtime.call('slow')).toEqual({ ok: false, error: 'slow took longer than 20 ms' });
    expect(createAgentRuntime().manifest().map((tool) => tool.name)).toEqual(expect.arrayContaining(['desk_snapshot', 'desk_fill', 'desk_navigate', 'desk_events', 'desk_type']));
    const loop: Record<string, unknown> = { a: 1n };
    loop.self = loop;
    expect(toCloneable(loop)).toEqual({ a: '1', self: '[circular]' });
  });
});

describe('an agent in a frame', () => {
  function setup(allows?: (name: string) => boolean) {
    const posted: Array<{ message: Record<string, unknown>; origin: string }> = [];
    const frameWindow = { postMessage: (message: Record<string, unknown>, origin: string) => posted.push({ message, origin }) };
    let listener: ((event: MessageEvent) => void) | null = null;
    const target = { addEventListener: (_: string, fn: EventListener) => (listener = fn as never), removeEventListener: vi.fn() };
    const runtime = createAgentRuntime({ core: false });
    runtime.register([{ name: 'desk_read', level: 'read', run: (args) => ({ path: args.path }) }, { name: 'desk_fill', level: 'fill', run: () => ({ ok: true }) }]);
    const disconnect = connectAgentFrame({ frame: () => ({ contentWindow: frameWindow }) as never, origin: 'https://ai.example', agent: 'desk_support', runtime, target: target as never, credentials: () => ({ token: 'T' }), ...(allows ? { allows } : {}) });
    const send = (data: Record<string, unknown>, from: unknown = frameWindow, origin = 'https://ai.example') => listener!({ data, source: from, origin } as never);
    return { posted, send, disconnect, target };
  }

  it("hears only its own frame from the agent app's origin; the handshake carries the tools and the token (never the URL)", () => {
    const { posted, send } = setup((name) => name !== 'desk_fill');
    send({ type: AITALK_FRAME_MESSAGES.helloAsk }, {}, 'https://ai.example');
    send({ type: AITALK_FRAME_MESSAGES.helloAsk }, undefined, 'https://evil.example');
    expect(posted).toEqual([]);
    send({ type: AITALK_FRAME_MESSAGES.helloAsk });
    expect(posted).toEqual([{ origin: 'https://ai.example', message: { type: 'aitalk:host-hello', protocol: 1, driver: 1, agent: 'desk_support', tools: [{ name: 'desk_read', level: 'read' }], credentials: { token: 'T' } } }]);
  });

  it("answers a tool call with its id; a tool this agent may not use is refused", async () => {
    const { posted, send, disconnect, target } = setup((name) => name !== 'desk_fill');
    send({ type: 'aitalk:client-tool', tc_id: 'c1', name: 'desk_read', args: { path: 'top' } });
    send({ type: 'aitalk:client-tool', tc_id: 'c2', name: 'desk_fill', args: {} });
    await vi.waitFor(() => expect(posted).toHaveLength(2));
    expect(posted.map((p) => p.message)).toEqual([
      { type: 'aitalk:client-tool-result', tc_id: 'c2', error: 'desk_fill is not a tool of this agent' },
      { type: 'aitalk:client-tool-result', tc_id: 'c1', result: { path: 'top' } },
    ]);
    disconnect();
    expect(target.removeEventListener).toHaveBeenCalled();
  });
});
