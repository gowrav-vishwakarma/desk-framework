import { previewDeskKey } from '../../keys/dispatcher';
import { hasModalDeskLayer } from '../../keys/layers';
import { parseKeyCombo } from '../keys';
import { createDeskControlBar } from './bar';
import { createDeskControl, type DeskControl, type DeskControlState } from './controller';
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
  /** Switch the run on (the bar shows, steps wait); until then every call goes straight through. */
  activate(): void;
  active(): boolean;
  /** Housekeeping between tests (closing what the last one left): its steps go straight through while hushed. */
  hush(on: boolean): void;
  beforeKey(combo: string): Promise<{ stop: boolean }>;
  beforePoint(x: number, y: number, kind: 'click' | 'type'): Promise<{ stop: boolean }>;
}

declare global {
  interface Window {
    __deskControl?: DeskControlPage;
    /** Set by the tool before the page loads (`controlPage`): the run is controlled from the first screen. */
    __DESK_CONTROL_ON__?: boolean;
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
function wrap(holder: Record<string, unknown>, name: string, control: DeskControl, on: () => boolean, step: (...args: unknown[]) => DeskControlStep): void {
  const original = holder[name] as Fn | undefined;
  if (typeof original !== 'function') return;
  holder[name] = async (...args: unknown[]) => {
    if (on() && (await control.before(step(...args))).stop) throw new Error(STOPPED);
    return original.apply(holder, args);
  };
}

function controlDriver(driver: Record<string, unknown>, control: DeskControl, on: () => boolean): void {
  const declared = (path: string, op: string) => {
    const described = (driver.describe as ((p: string) => { ops?: Array<{ name: string; commits?: boolean }> }) | undefined)?.(path);
    return Boolean(described?.ops?.find((o) => o.name === op)?.commits);
  };
  const actStep = (path: unknown, op: unknown, args: unknown): DeskControlStep => {
    const id = typeof (args as { id?: unknown } | null)?.id === 'string' ? String((args as { id: string }).id) : null;
    return { kind: 'act', what: `${String(op)} ${id ?? shortPath(String(path))}`, commits: opCommits(String(op), declared(String(path), String(op))) || idCommits(id) };
  };
  wrap(driver, 'act', control, on, actStep);
  wrap(driver, 'fill', control, on, (path, value) => ({ kind: 'type', what: `fill ${shortPath(String(path))} with ${shortText(value)}` }));
  wrap(driver, 'fillForm', control, on, (path) => ({ kind: 'type', what: `fill the form ${shortPath(String(path))}` }));
  // Opening a page is the tool's setup (an address, a menu pick by name): the page it opens holds at its next step.
  wrap(driver, 'navigate', control, on, (target) => ({ kind: 'goto', what: `open ${String(target)}` }));
  const keys = driver.keys as Record<string, unknown> | undefined;
  if (keys) {
    wrap(keys, 'press', control, on, (combo) => keyStep(String(combo)));
    wrap(keys, 'type', control, on, (text) => ({ kind: 'type', what: `type ${shortText(text)}` }));
  }
  // A person's click: the driver marks the element first (the ring shows it), then the controller; a stop refuses it.
  const click = driver.click as Record<string, unknown> | undefined;
  const prepare = click?.prepare as Fn | undefined;
  if (click && prepare) {
    click.prepare = async (path: unknown, op: unknown, args: unknown) => {
      const prepared = (await prepare.call(click, path, op, args)) as { click?: boolean; selector?: string };
      if (!on()) return prepared;
      const button = prepared.click && prepared.selector ? document.querySelector(prepared.selector) : null;
      const step = actStep(path, op, args);
      if (button?.closest('[data-desk-commits]')) step.commits = true;
      if ((await control.before(step)).stop) return { ok: false, error: STOPPED };
      return prepared;
    };
  }
}

/**
 * A full page load starts a fresh controller: what the viewer sees and chose (the test, its step, Step / To commit /
 * Play, the speed) is kept in the tab's sessionStorage and taken back when the new page switches on.
 */
const KEPT = 'desk-control';
type Kept = Pick<DeskControlState, 'info' | 'mode' | 'speed' | 'stopped'>;

function keep(state: DeskControlState): void {
  const kept: Kept = { info: state.info, mode: state.mode, speed: state.speed, stopped: state.stopped };
  try {
    sessionStorage.setItem(KEPT, JSON.stringify(kept));
  } catch {
    // Storage refused (private mode, quota): a reload then starts the bar afresh.
  }
}

function restore(control: DeskControl): void {
  let kept: Kept | null = null;
  try {
    kept = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as Kept | null;
  } catch {
    kept = null;
  }
  if (!kept) return;
  control.info(kept.info);
  control.setSpeed(kept.speed);
  control.command(kept.stopped ? 'stop' : kept.mode);
}

/**
 * Puts the controlled run on the page (once): the controller on `window.__deskControl`, the driver wrapped. It stays
 * off (every call straight through, no bar) until the tool switches it on: `__DESK_CONTROL_ON__` before the page
 * loads, or `activate()`. So one test build serves normal runs and controlled ones alike.
 */
export function installDeskControl(): DeskControlPage {
  if (window.__deskControl) return window.__deskControl;
  let on = false;
  let hushed = false;
  const live = () => on && !hushed;
  let control: DeskControl | null = null;
  let bar: ReturnType<typeof createDeskControlBar> | null = null;
  // The bar only exists while on; until then the controller draws nowhere.
  const view = {
    render: (state: DeskControlState) => {
      if (!bar) return;
      bar.render(state);
      keep(state);
    },
    ring: (ringOn: boolean) => bar?.ring(ringOn),
  };
  control = createDeskControl(view, { place: () => location.pathname });
  const activate = () => {
    if (on) return;
    on = true;
    bar = createDeskControlBar(
      (command) => control!.command(command),
      (speed) => control!.setSpeed(speed),
    );
    bar.render(control!.state());
    restore(control!);
    // The test's latest info, kept on its side (`controlPage`): told before this page loaded, it was lost.
    const pull = (window as unknown as { __deskControlInfo?: () => Promise<Record<string, unknown> | null> }).__deskControlInfo;
    void pull?.()
      .then((info) => info && control!.info(info))
      .catch(() => undefined);
  };
  const page: DeskControlPage = {
    ...control,
    before: (step) => (live() ? control!.before(step) : Promise.resolve({ stop: false })),
    activate,
    active: () => on,
    hush: (value) => {
      hushed = value;
    },
    beforeKey: (combo) => (live() ? control!.before(keyStep(combo)) : Promise.resolve({ stop: false })),
    beforePoint: (x, y, kind) => (live() ? control!.before(pointStep(x, y, kind)) : Promise.resolve({ stop: false })),
  };
  window.__deskControl = page;
  if (window.__DESK_CONTROL_ON__) activate();
  // The driver may come up after this entry loads: wrap it once it is there.
  const wrapWhenReady = () => {
    const driver = window.__desk as unknown as Record<string, unknown> | undefined;
    if (driver) controlDriver(driver, control!, live);
    else setTimeout(wrapWhenReady, 100);
  };
  wrapWhenReady();
  return page;
}
