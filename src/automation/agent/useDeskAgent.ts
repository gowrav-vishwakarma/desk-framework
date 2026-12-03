import { onMounted, onUnmounted } from 'vue';
import { connectAgentFrame, type AgentFrameOptions } from './frame';
import { deskAgentRuntime, type AgentTool, type DeskAgentRuntime } from './runtime';

/** A page's own agent tools, answering while the page is open (`rd_apply_report` while the designer is). */
export function useDeskAgentTools(tools: readonly AgentTool[], runtime: DeskAgentRuntime = deskAgentRuntime()): void {
  let remove: (() => void) | null = null;
  onMounted(() => {
    remove = runtime.register(tools);
  });
  onUnmounted(() => remove?.());
}

/** A panel's agent frame heard while the panel is mounted (`connectAgentFrame`). */
export function useDeskAgentFrame(options: AgentFrameOptions): void {
  let disconnect: (() => void) | null = null;
  onMounted(() => {
    disconnect = connectAgentFrame(options);
  });
  onUnmounted(() => disconnect?.());
}
