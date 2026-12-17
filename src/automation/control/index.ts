import { previewDeskKey } from '../../keys/dispatcher';
import { hasModalDeskLayer } from '../../keys/layers';
import { parseKeyCombo } from '../keys';
import { createDeskControlBar } from './bar';
import { createDeskControl, type DeskControl } from './controller';
import { idCommits, opCommits, type DeskControlStep } from './decide';

export { createDeskControl, type DeskControl, type DeskControlCommand, type DeskControlInfo, type DeskControlResult, type DeskControlState, type DeskControlView } from './controller';
export { DESK_CONTROL_SPEEDS, holdFor, idCommits, opCommits, paceFor, type DeskControlKind, type DeskControlMode, type DeskControlSpeed, type DeskControlStep } from './decide';

/**
 * A controlled run (`automation/control/`): a person watches a tool (the testkit, an MCP agent) drive the desk step by
 * step. Never in a normal bundle: the host imports this entry only under its own build flag (Ankpal: `DESK_CONTROL`),
 * so a normal build carries none of it.
 *
 * The page side, on `window.__deskControl`: the tool calls `before(step)` before each step and waits; `info` names the
 * test and its step; `result` shows how a test ended and waits for Next. `beforeKey` and `beforePoint` describe a key
 * or a click at a point themselves (whether it commits). The driver's acting calls (`act`, `fill`, `keys`, `navigate`,
 * a person's click) are wrapped here, so a tool going through `window.__desk` is controlled without doing anything.
 */
export interface DeskControlPage extends DeskControl {
  beforeKey(combo: string): Promise<{ stop: boolean }>;
  beforePoint(x: number, y: number, kind: 'click' | 'type'): Promise<{ stop: boolean }>;
}

declare global {
  interface Window {
    __deskControl?: DeskControlPage;
  }
}

const STOPPED = 'Stopped from the control bar';
const shortPath = (path: string) => path.split('/').slice(-2).join('/');
const shortText = (value: unknown) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 40 ? `${text.slice(0, 40)}…` : text;
};

/** The key step: a desk action that commits, or Escape over a dialog (it closes it), is a commit. */
function keyStep(combo: string): DeskControlStep {
  const parsed = parseKeyCombo(combo);
  const found = previewDeskKey({ key: parsed.key, ctrl: parsed.ctrlKey, shift: parsed.shiftKey, alt: parsed.altKey, meta: parsed.metaKey });
  const closes = parsed.key === 'Escape' && hasModalDeskLayer();
  return { kind: 'key', what: `key ${combo}${found ? ` (${found.id})` : closes ? ' (closes the dialog)' : ''}`, commits: Boolean(found?.commits) || closes };
}

/** A click (or typing) at a point: what is there, marked for the ring; a button that commits, or a commit by its id. */
function pointStep(x: number, y: number, kind: 'click' | 'type'): DeskControlStep {
  const at = document.elementFromPoint(x, y);
  for (const old of document.querySelectorAll('[data-desk-control-target]')) old.removeAttribute('data-desk-control-target');
  at?.setAttribute('data-desk-control-target', '');
  const id = at?.closest('[data-desk-field]')?.getAttribute('data-desk-field') ?? null;
  const label = (at?.textContent ?? '').trim().slice(0, 40);
  return { kind, what: `${kind} ${label || id || `${x},${y}`}`, commits: kind === 'click' && (Boolean(at?.closest('[data-desk-commits]')) || idCommits(id)) };
}

type Fn = (...args: unknown[]) => unknown;

/** Wraps one driver call: the controller first (a stop refuses the call), then the call. */
function wrap(holder: Record<string, unknown>, name: string, control: DeskControl, step: (...args: unknown[]) => DeskControlStep): void {
  const original = holder[name] as Fn | undefined;
  if (typeof original !== 'function') return;
  holder[name] = async (...args: unknown[]) => {
    if ((await control.before(step(...args))).stop) throw new Error(STOPPED);
    return original.apply(holder, args);
  };
}

function controlDriver(driver: Record<string, unknown>, control: DeskControl): void {
  const declared = (path: string, op: string) => {
    const described = (driver.describe as ((p: string) => { ops?: Array<{ name: string; commits?: boolean }> }) | undefined)?.(path);
    return Boolean(described?.ops?.find((o) => o.name === op)?.commits);
  };
  const actStep = (path: unknown, op: unknown, args: unknown): DeskControlStep => {
    const id = typeof (args as { id?: unknown } | null)?.id === 'string' ? String((args as { id: string }).id) : null;
    return { kind: 'act', what: `${String(op)} ${id ?? shortPath(String(path))}`, commits: opCommits(String(op), declared(String(path), String(op))) || idCommits(id) };
  };
  wrap(driver, 'act', control, actStep);
  wrap(driver, 'fill', control, (path, value) => ({ kind: 'type', what: `fill ${shortPath(String(path))} with ${shortText(value)}` }));
  wrap(driver, 'fillForm', control, (path) => ({ kind: 'type', what: `fill the form ${shortPath(String(path))}` }));
  wrap(driver, 'navigate', control, (target) => ({ kind: 'act', what: `open ${String(target)}` }));
  const keys = driver.keys as Record<string, unknown> | undefined;
  if (keys) {
    wrap(keys, 'press', control, (combo) => keyStep(String(combo)));
    wrap(keys, 'type', control, (text) => ({ kind: 'type', what: `type ${shortText(text)}` }));
  }
  // A person's click: the driver marks the element first (the ring shows it), then the controller; a stop refuses it.
  const click = driver.click as Record<string, unknown> | undefined;
  const prepare = click?.prepare as Fn | undefined;
  if (click && prepare) {
    click.prepare = async (path: unknown, op: unknown, args: unknown) => {
      const prepared = (await prepare.call(click, path, op, args)) as { click?: boolean; selector?: string };
      const button = prepared.click && prepared.selector ? document.querySelector(prepared.selector) : null;
      const step = actStep(path, op, args);
      if (button?.closest('[data-desk-commits]')) step.commits = true;
      if ((await control.before(step)).stop) return { ok: false, error: STOPPED };
      return prepared;
    };
  }
}

/** Puts the controlled run on the page (once): the bar, the controller on `window.__deskControl`, the driver wrapped. */
export function installDeskControl(): DeskControlPage {
  if (window.__deskControl) return window.__deskControl;
  let control: DeskControl | null = null;
  const bar = createDeskControlBar(
    (command) => control?.command(command),
    (speed) => control?.setSpeed(speed),
  );
  control = createDeskControl(bar, { place: () => location.pathname });
  const page: DeskControlPage = {
    ...control,
    beforeKey: (combo) => control!.before(keyStep(combo)),
    beforePoint: (x, y, kind) => control!.before(pointStep(x, y, kind)),
  };
  window.__deskControl = page;
  bar.render(control.state());
  // The driver may come up after this entry loads: wrap it once it is there.
  const wrapWhenReady = () => {
    const driver = window.__desk as unknown as Record<string, unknown> | undefined;
    if (driver) controlDriver(driver, control!);
    else setTimeout(wrapWhenReady, 100);
  };
  wrapWhenReady();
  return page;
}
