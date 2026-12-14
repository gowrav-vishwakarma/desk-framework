import { agentCommitRefusal, isCommitAction } from '../automation/agent/gate';
import type { DeskBox, DeskDir, DeskJumpStop } from '../focus/jump';
import { commitEditorsBefore } from '../form/openEditors';

/** Where Enter or Tab goes: field ids tried in order. A hidden or missing field is skipped. */
export type DeskFocusTarget = string | string[];

export interface DeskFocusField {
  id: string;
  onEnter?: DeskFocusTarget;
  /** Where Tab goes. Omit to follow `onEnter`, so Tab works like Enter. */
  onTab?: DeskFocusTarget;
  /** Where Ctrl+Enter jumps. Omit to jump to the next section. */
  onJump?: DeskFocusTarget;
  /**
   * This field handles the jump itself, for example a grid cell that opens a line dialog.
   * Return null to keep the normal section jump.
   */
  jumpFrom?: () => DeskJumpStop | null;
  /** Where a jump that lands on this field actually goes, for example the first blank item row. */
  jumpTo?: () => DeskJumpStop | null;
  /** Ctrl+Arrow landed on this field from a neighbour. Return true when it took focus. */
  focusNear?: (from: DeskBox, dir: DeskDir) => boolean;
  visible?: () => boolean;
  /** Custom focus, used by a grid so it lands on its first cell instead of an input. */
  focus?: () => boolean;
  /** Takes focus when its page or dialog opens. The first such field wins. */
  initial?: boolean;
  /** Left out of the initial-focus pass. Still reachable by Enter and Tab. */
  noAutoFocus?: boolean;
}

export interface DeskKeyHandler {
  run: () => void;
  /** Still runs while a modal layer (a dialog) is open above this one. */
  always?: boolean;
  /**
   * Whether it applies now; when false the key goes on to the next handler for the action (a grid's Ctrl+F only while it
   * shows its search row, else the page's filter panel).
   */
  when?: () => boolean;
}

export type DeskHandlerInput = (() => void) | DeskKeyHandler;

/** One page, dialog or the shell. Owns its key handlers and its focus scope. */
export interface DeskLayer {
  readonly id: number;
  modal: boolean;
  root: HTMLElement | null;
  /** Per action, every handler registered on the layer, newest last: the newest that applies runs. */
  handlers: Map<string, DeskKeyHandler[]>;
  fields: Map<string, DeskFocusField>;
  initialFocus: string | undefined;
  disableInitialFocus: boolean;
  /** Ctrl+Arrow is not a field move while this layer is on top, so the caret keeps the browser's word jump. */
  disableSpatialMove: boolean;
  /** Enter on the last field of a modal layer. */
  onAccept: (() => void) | undefined;
  /** Escape pressed while nothing has focus. Only a dialog sets it. */
  onEscape: (() => void) | undefined;
  /** A bare Enter with nothing focused puts focus back on this layer's last or first field. */
  refocusOnEnter: boolean;
  /** The field that last had focus in this layer. */
  lastFieldId: string | null;
  /**
   * The field the initial-focus pass put focus on (null: none yet, or the user has moved since). A field marked
   * `initial` that mounts later (a grid shown once its data loads) may take over only from this one.
   */
  autoFocusedId: string | null;
  /**
   * In a kept-alive part that is not on screen (a background desk window): the layer keeps its place in the
   * stack but no key, action or focus pass reaches it until it is shown again.
   */
  suspended: boolean;
}

let nextId = 1;
let nextAutoField = 1;
const stack: DeskLayer[] = [];

/** Field id for a widget that has none, such as a grid without `fieldId`. */
export function autoDeskFieldId(prefix: string): string {
  const id = `${prefix}-${nextAutoField}`;
  nextAutoField += 1;
  return id;
}

export function createDeskLayer(modal = false): DeskLayer {
  const layer: DeskLayer = {
    id: nextId,
    modal,
    root: null,
    handlers: new Map(),
    fields: new Map(),
    initialFocus: undefined,
    disableInitialFocus: false,
    disableSpatialMove: false,
    onAccept: undefined,
    onEscape: undefined,
    refocusOnEnter: true,
    lastFieldId: null,
    autoFocusedId: null,
    suspended: false,
  };
  nextId += 1;
  return layer;
}

/** The layers in reach: the stack without suspended ones (background windows). Usually the stack itself. */
function live(): readonly DeskLayer[] {
  return stack.some((layer) => layer.suspended) ? stack.filter((layer) => !layer.suspended) : stack;
}

/** The layer whose root element is `root`. The stack is a few entries, so a scan is cheap. */
export function layerByRoot(root: Element): DeskLayer | null {
  const layers = live();
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const layer = layers[index];
    if (layer?.root === root) return layer;
  }
  return null;
}

export function pushDeskLayer(layer: DeskLayer): void {
  if (!stack.includes(layer)) stack.push(layer);
}

export function popDeskLayer(layer: DeskLayer): void {
  const index = stack.indexOf(layer);
  if (index >= 0) stack.splice(index, 1);
}

/** The layers keys and actions reach, bottom first. Suspended layers (background windows) are left out. */
export function deskLayers(): readonly DeskLayer[] {
  return live();
}

export function topDeskLayer(): DeskLayer | null {
  const layers = live();
  return layers[layers.length - 1] ?? null;
}

export function hasModalDeskLayer(): boolean {
  return live().some((layer) => layer.modal);
}

function asHandler(input: DeskHandlerInput): DeskKeyHandler {
  return typeof input === 'function' ? { run: input } : input;
}

/** Register handlers on a layer. The returned function removes only what it added. */
export function addDeskHandlers(layer: DeskLayer, handlers: Record<string, DeskHandlerInput>): () => void {
  const added = Object.entries(handlers).map(([id, input]) => {
    const handler = asHandler(input);
    layer.handlers.set(id, [...(layer.handlers.get(id) ?? []), handler]);
    return [id, handler] as const;
  });
  // Each registration removes only its own handler: another component's for the same action stays (it used to be lost).
  return () => {
    for (const [id, handler] of added) {
      const left = (layer.handlers.get(id) ?? []).filter((item) => item !== handler);
      if (left.length) layer.handlers.set(id, left);
      else layer.handlers.delete(id);
    }
  };
}

export function addDeskFields(layer: DeskLayer, fields: DeskFocusField[]): () => void {
  for (const field of fields) layer.fields.set(field.id, field);
  return () => {
    for (const field of fields) {
      if (layer.fields.get(field.id) === field) layer.fields.delete(field.id);
    }
  };
}

/**
 * First handler for any of the action ids, walking from the top layer down.
 * Below a modal layer only handlers marked `always` still run.
 */
/** The handler a key's actions reach, and which action it answers. */
export function resolveLayerAction(layers: readonly DeskLayer[], actionIds: readonly string[]): { id: string; handler: DeskKeyHandler } | null {
  let blocked = false;
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const layer = layers[index];
    if (!layer) continue;
    for (const id of actionIds) {
      const handlers = layer.handlers.get(id) ?? [];
      for (let at = handlers.length - 1; at >= 0; at -= 1) {
        const handler = handlers[at]!;
        if ((!blocked || handler.always) && handler.when?.() !== false) return { id, handler };
      }
    }
    if (layer.modal) blocked = true;
  }
  return null;
}

export function resolveLayerHandler(layers: readonly DeskLayer[], actionIds: readonly string[]): DeskKeyHandler | null {
  return resolveLayerAction(layers, actionIds)?.handler ?? null;
}

/** Run an action through the same stack a key press uses. Used by toolbar buttons. */
export function runDeskAction(actionId: string): boolean {
  const handler = resolveLayerHandler(live(), [actionId]);
  if (!handler) return false;
  // An AI agent never commits for the user (`automation/agent/gate.ts`).
  if (isCommitAction(actionId) && agentCommitRefusal(actionId)) return false;
  commitEditorsBefore([actionId]);
  handler.run();
  return true;
}
