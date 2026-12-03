import { deskEvent } from '../events';
import { installDeskDriver } from '../driver';
import { runAsAgent } from './gate';
import { deskCoreTools } from './tools';

/**
 * The client-tool runtime: the tools an AI agent can run in the open desk, whatever brings the call (an AI frame's
 * message, a chat the desk streams itself). Tools are named as the AI side declares them; the framework gives the
 * desk page tools (`tools.ts`), an app adds its own (`register`), a page adds tools while it is open
 * (`useDeskAgentTools`). Every call runs as the agent (`runAsAgent`: nothing it reaches can commit), with a time limit;
 * a call that may change the page holds until the page is idle, so what it set off is the agent's too. Each call is
 * logged (what the AI did, for the user and support).
 */

/** `read` changes nothing; `navigate` changes the page shown; `fill` changes what is typed. Never one that commits. */
export type AgentToolLevel = 'read' | 'navigate' | 'fill';

export interface AgentTool {
  name: string;
  level: AgentToolLevel;
  run: (args: Record<string, unknown>) => unknown;
}

export interface AgentCall {
  at: number;
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  ms: number;
  error?: string;
}

export interface DeskAgentRuntime {
  /** Adds tools; the last added of a name answers until it is removed. Answers the remover. */
  register: (tools: readonly AgentTool[]) => () => void;
  /** The tools that answer now: their names and levels (the handshake's list). */
  manifest: () => Array<{ name: string; level: AgentToolLevel }>;
  /** Runs a tool as the agent: its answer, made safe to post to another window. */
  call: (name: string, args?: Record<string, unknown>) => Promise<unknown>;
  /** The calls so far, newest last (at most 200). */
  log: () => readonly AgentCall[];
}

export interface AgentRuntimeOptions {
  /** With the desk page tools (default true). */
  core?: boolean;
  /** Longest a call may take (default 15 s: the AI side waits 20 s). */
  timeoutMs?: number;
  /** Waits until the page is idle after a call that may change it (default: the driver's `waitIdle`). */
  settle?: () => Promise<unknown>;
}

const LOG_LIMIT = 200;

export function createAgentRuntime(options: AgentRuntimeOptions = {}): DeskAgentRuntime {
  const stacks = new Map<string, AgentTool[]>();
  const calls: AgentCall[] = [];
  const timeoutMs = options.timeoutMs ?? 15_000;
  const settle = options.settle ?? (async () => installDeskDriver()?.waitIdle());

  const register = (tools: readonly AgentTool[]) => {
    for (const tool of tools) stacks.set(tool.name, [...(stacks.get(tool.name) ?? []), tool]);
    return () => {
      for (const tool of tools) {
        const stack = (stacks.get(tool.name) ?? []).filter((one) => one !== tool);
        if (stack.length) stacks.set(tool.name, stack);
        else stacks.delete(tool.name);
      }
    };
  };
  if (options.core !== false) register(deskCoreTools());

  const current = (name: string) => stacks.get(name)?.at(-1);

  return {
    register,
    manifest: () => [...stacks.keys()].sort().map((name) => ({ name, level: current(name)!.level })),
    log: () => calls,
    async call(name, args = {}) {
      const tool = current(name);
      const started = Date.now();
      let answer: unknown;
      let error: string | undefined;
      if (!tool) answer = { ok: false, error: `unknown desk tool: ${name}` };
      else {
        try {
          answer = await runAsAgent(() =>
            withTimeout(
              (async () => {
                const result = await tool.run(args);
                if (tool.level !== 'read') await settle();
                return result;
              })(),
              timeoutMs,
              name,
            ),
          );
        } catch (caught) {
          error = caught instanceof Error ? caught.message : String(caught);
          answer = { ok: false, error };
        }
      }
      const ok = !(answer && typeof answer === 'object' && (answer as { ok?: unknown }).ok === false);
      calls.push({ at: started, name, args, ok, ms: Date.now() - started, ...(ok ? {} : { error: error ?? String((answer as { error?: unknown }).error ?? '') }) });
      if (calls.length > LOG_LIMIT) calls.splice(0, calls.length - LOG_LIMIT);
      deskEvent('agent-call', { name, ok });
      return toCloneable(answer);
    },
  };
}

function withTimeout<T>(work: Promise<T>, ms: number, name: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${name} took longer than ${ms} ms`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** A value another window can receive: functions and symbols dropped, cycles named, bigints as text. */
export function toCloneable(value: unknown): unknown {
  const ancestors: unknown[] = [];
  function replacer(this: unknown, _key: string, val: unknown): unknown {
    if (typeof val === 'function' || typeof val === 'symbol') return undefined;
    if (typeof val === 'bigint') return String(val);
    while (ancestors.length > 0 && ancestors[ancestors.length - 1] !== this) ancestors.pop();
    if (typeof val === 'object' && val !== null) {
      if (ancestors.includes(val)) return '[circular]';
      ancestors.push(val);
    }
    return val;
  }
  const json = JSON.stringify(value, replacer);
  return json === undefined ? null : (JSON.parse(json) as unknown);
}

let shared: DeskAgentRuntime | null = null;

/** The app's runtime (desk page tools on), made on first use. */
export function deskAgentRuntime(): DeskAgentRuntime {
  shared ??= createAgentRuntime();
  return shared;
}
