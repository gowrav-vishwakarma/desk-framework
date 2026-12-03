import { DESK_DRIVER_VERSION } from '../driver';
import { deskAgentRuntime, type DeskAgentRuntime } from './runtime';

/**
 * An AI agent in an iframe (an AI app's page), talking to the desk by `postMessage`. Only that frame is heard: the
 * message's origin must be the agent app's and its sender the frame's own window. The frame asks `hello?` and gets the
 * handshake: the protocol, the page driver's version, the tools it may call now (`manifest`) and the session's
 * credentials (a token), which are never put in the frame's URL. Then it calls tools by name (`call`) and gets each
 * answer (`result`) with the call's id. Message names are the agent app's (`AITALK_FRAME_MESSAGES` for aitalk).
 */

export const AGENT_PROTOCOL_VERSION = 1;

export interface AgentFrameMessages {
  /** frame → desk: `{ type, tc_id, name, args }` */
  call: string;
  /** desk → frame: `{ type, tc_id, result }` or `{ type, tc_id, error }` */
  result: string;
  /** frame → desk: asks for the handshake. */
  helloAsk: string;
  /** desk → frame: `{ type, protocol, driver, agent, tools, credentials }` */
  hello: string;
}

/** aitalk's names (AITalkV2-frontend's `useHostToolBridge`). */
export const AITALK_FRAME_MESSAGES: AgentFrameMessages = {
  call: 'aitalk:client-tool',
  result: 'aitalk:client-tool-result',
  helloAsk: 'aitalk:host-hello?',
  hello: 'aitalk:host-hello',
};

export interface AgentFrameOptions {
  /** The frame the agent runs in (read when a message comes: a frame mounted later is heard). */
  frame: () => HTMLIFrameElement | null | undefined;
  /** The agent app's origin: the only one heard and the only one answered. */
  origin: string;
  /** Which agent this frame is (`desk_support`, `desk_genie`): in the handshake. */
  agent: string;
  /** The tools this agent may call; default every tool of the runtime. */
  allows?: (name: string) => boolean;
  runtime?: DeskAgentRuntime;
  messages?: AgentFrameMessages;
  /** What the agent signs in with (its token…), handed over in the handshake only. */
  credentials?: () => Record<string, unknown> | null;
  /** Where to listen (tests). */
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
}

/** Starts hearing the frame; answers the remover. */
export function connectAgentFrame(options: AgentFrameOptions): () => void {
  const runtime = options.runtime ?? deskAgentRuntime();
  const names = options.messages ?? AITALK_FRAME_MESSAGES;
  const allows = options.allows ?? (() => true);
  const target = options.target ?? window;

  const listener = (event: MessageEvent) => {
    const frame = options.frame()?.contentWindow;
    if (!frame || event.source !== frame || event.origin !== options.origin) return;
    const data = event.data as Record<string, unknown> | null;
    if (!data || typeof data.type !== 'string') return;
    const answer = (message: Record<string, unknown>) => frame.postMessage(message, options.origin);
    if (data.type === names.helloAsk) {
      answer({
        type: names.hello,
        protocol: AGENT_PROTOCOL_VERSION,
        driver: DESK_DRIVER_VERSION,
        agent: options.agent,
        tools: runtime.manifest().filter((tool) => allows(tool.name)),
        credentials: options.credentials?.() ?? null,
      });
      return;
    }
    if (data.type !== names.call) return;
    const id = data.tc_id;
    const name = data.name;
    if (typeof id !== 'string' || typeof name !== 'string') return;
    if (!allows(name)) {
      answer({ type: names.result, tc_id: id, error: `${name} is not a tool of this agent` });
      return;
    }
    void runtime.call(name, (data.args ?? {}) as Record<string, unknown>).then(
      (result) => answer({ type: names.result, tc_id: id, result }),
      (error: unknown) => answer({ type: names.result, tc_id: id, error: error instanceof Error ? error.message : String(error) }),
    );
  };
  target.addEventListener('message', listener as EventListener);
  return () => target.removeEventListener('message', listener as EventListener);
}
