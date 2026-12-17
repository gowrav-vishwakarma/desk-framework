/**
 * A controlled run, Node side (the page side is `automation/control/`, on `window.__deskControl` in a build that
 * carries it). `controlPage(page)` puts every step a Playwright test takes on that page through the controller first,
 * so a person watching can step, run to the next commit or play, at the speed they choose:
 * - a locator's click, typing, key, check or choice (`click`, `fill`, `press`, `pressSequentially`, `selectOption`…),
 * - `page.click` / `fill` / `press` / `type`, `page.keyboard.press` / `type` / `insertText`, `page.mouse.click`,
 * - `page.goto` (never held itself: the page it loads is held at the next step).
 * Calls through the desk driver (`createDeskClient`: `act`, `fill`, `press`, `navigate`) are held in the page already;
 * a person's click the driver prepared (`data-desk-click`) is not held twice.
 * A viewer's Stop makes the next step throw `Stopped from the control bar`. Off (`controlPage` not called, or a build
 * without the control): nothing changes.
 */

import { DESK_COMMIT_WORDS } from '../automation/control/decide';

type Fn = (...args: unknown[]) => Promise<unknown>;
type Step = { kind: 'click' | 'key' | 'type' | 'goto'; what: string; commits?: boolean };

/** The parts of a Playwright page this needs (the testkit has no runtime imports). */
export interface DeskControlledPage {
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
  addInitScript(script: () => void): Promise<unknown>;
  /** Playwright's: lets the page ask the test for the latest info after a load (kept across navigations). */
  exposeFunction?(name: string, fn: () => unknown): Promise<unknown>;
  locator(selector: string): unknown;
  keyboard: object;
  mouse: object;
}

interface ControlWindow {
  __deskControl?: {
    before(step: Step): Promise<{ stop: boolean }>;
    beforeKey(combo: string): Promise<{ stop: boolean }>;
    beforePoint(x: number, y: number, kind: 'click' | 'type'): Promise<{ stop: boolean }>;
    info(info: Record<string, unknown>): void;
    result(result: Record<string, unknown>): Promise<{ stop: boolean }>;
  };
}

export const DESK_CONTROL_STOPPED = 'Stopped from the control bar';

const controlled = new WeakSet<object>();
/** Pages inside `deskControlQuiet`: their steps go straight through. */
const quiet = new WeakSet<object>();
const patchedLocators = new WeakSet<object>();
/** The latest info told to each page's bar (`deskControlInfo`): a freshly loaded page asks for it. */
const latestInfo = new WeakMap<object, Record<string, unknown>>();

/** A page being torn down or navigating: the step goes on (the page it lands on holds at the next one). */
const gone = (error: unknown) => /closed|destroyed|navigat|detached/i.test(error instanceof Error ? error.message : String(error));

/** Asks the page's controller (`fn` with `arg`) and waits for its answer; a stop throws. */
async function ask(page: DeskControlledPage, fn: 'before' | 'beforeKey' | 'beforePoint', arg: unknown): Promise<void> {
  if (quiet.has(page)) return;
  let answer: { stop: boolean } = { stop: false };
  try {
    answer = await page.evaluate(
      async (input: { fn: string; arg: unknown }) => {
        const control = (window as unknown as ControlWindow).__deskControl;
        if (!control) return { stop: false };
        const args = Array.isArray(input.arg) ? input.arg : [input.arg];
        return (control as unknown as Record<string, (...a: unknown[]) => Promise<{ stop: boolean }>>)[input.fn]!(...args);
      },
      { fn, arg },
    );
  } catch (error) {
    if (!gone(error)) throw error;
  }
  if (answer.stop) throw new Error(DESK_CONTROL_STOPPED);
}

const before = (page: DeskControlledPage, step: Step) => (quiet.has(page) ? Promise.resolve() : ask(page, 'before', step));

/** Locator methods that act, and how: typing is never paced, the rest are moves. */
const LOCATOR_STEPS: Record<string, Step['kind']> = {
  click: 'click',
  dblclick: 'click',
  tap: 'click',
  check: 'click',
  uncheck: 'click',
  setChecked: 'click',
  selectOption: 'click',
  hover: 'click',
  press: 'key',
  fill: 'type',
  clear: 'type',
  type: 'type',
  pressSequentially: 'type',
  setInputFiles: 'type',
};

/** A locator's element, described for the bar and marked for the ring; null when the driver already holds it. */
async function describeLocator(locator: Record<string, Fn>, timeout: number): Promise<{ label: string; commits: boolean } | null> {
  try {
    return (await locator.evaluate!(
      (element: Element, words: readonly string[]) => {
        if (element.closest('[data-desk-click]')) return null;
        document.querySelectorAll('[data-desk-control-target]').forEach((old) => old.removeAttribute('data-desk-control-target'));
        element.setAttribute('data-desk-control-target', '');
        const id = element.closest('[data-desk-field]')?.getAttribute('data-desk-field') ?? '';
        const text = (element.textContent ?? '').trim().slice(0, 40);
        const word = id.toLowerCase().split(/[-_:]/).filter(Boolean).at(-1) ?? '';
        const commitWord = words.includes(word);
        return { label: text && id ? `${text} (${id})` : text || id, commits: Boolean(element.closest('[data-desk-commits]')) || commitWord };
      },
      DESK_COMMIT_WORDS,
      { timeout },
    )) as { label: string; commits: boolean } | null;
  } catch {
    return { label: '', commits: false };
  }
}

/** The timeout a call gave (its last argument's), so describing the element never waits longer than the call would. */
function timeoutOf(args: unknown[]): number {
  const last = args.at(-1) as { timeout?: unknown } | undefined;
  return typeof last?.timeout === 'number' ? Math.min(last.timeout, 5_000) : 5_000;
}

function patchLocators(sample: object): void {
  const proto = Object.getPrototypeOf(sample) as Record<string, Fn>;
  if (patchedLocators.has(proto)) return;
  patchedLocators.add(proto);
  for (const [name, kind] of Object.entries(LOCATOR_STEPS)) {
    const original = proto[name];
    if (typeof original !== 'function') continue;
    proto[name] = async function (this: Record<string, Fn>, ...args: unknown[]) {
      const page = (this.page?.() ?? null) as unknown as DeskControlledPage | null;
      if (page && controlled.has(page) && !quiet.has(page)) {
        const seen = await describeLocator(this, timeoutOf(args));
        if (seen) {
          const detail = kind === 'type' ? ` with ${JSON.stringify(String(args[0] ?? '')).slice(0, 40)}` : kind === 'key' ? ` ${String(args[0])}` : '';
          await before(page, { kind, what: `${name} ${seen.label || String(this)}${detail}`, commits: kind !== 'type' && seen.commits });
        }
      }
      return original.apply(this, args);
    };
  }
}

function patchMethod(target: Record<string, unknown>, name: string, gate: (...args: unknown[]) => Promise<void>): void {
  const original = target[name] as Fn | undefined;
  if (typeof original !== 'function') return;
  target[name] = async (...args: unknown[]) => {
    await gate(...args);
    return original.apply(target, args);
  };
}

/**
 * Put a page under the controller (`automation/control/`): call once, right after the page is made. It switches the
 * page's control on (now, and on every load after), so the bar shows and steps wait.
 */
export async function controlPage(page: DeskControlledPage): Promise<void> {
  if (controlled.has(page)) return;
  controlled.add(page);
  await page.addInitScript(() => {
    (window as unknown as { __DESK_CONTROL_ON__?: boolean }).__DESK_CONTROL_ON__ = true;
  });
  // Info told while the tab is still blank (before the desk loads), or lost to a full load, is asked for again.
  await page.exposeFunction?.('__deskControlInfo', () => latestInfo.get(page) ?? null).catch(() => undefined);
  await page.evaluate(() => (window as unknown as { __deskControl?: { activate(): void } }).__deskControl?.activate(), undefined).catch(() => undefined);
  patchLocators(page.locator('html') as object);
  const methods = page as unknown as Record<string, unknown>;
  // Page shortcuts act on a selector: the same as its locator's first element.
  for (const [name, kind] of Object.entries({ click: 'click', dblclick: 'click', fill: 'type', press: 'key', type: 'type', check: 'click', selectOption: 'click' } as const)) {
    patchMethod(methods, name, async (selector, value) => {
      const seen = await describeLocator((page.locator(String(selector)) as { first(): Record<string, Fn> }).first(), 5_000);
      if (seen) await before(page, { kind, what: `${name} ${seen.label || String(selector)}${kind === 'type' ? ` with ${JSON.stringify(String(value ?? '')).slice(0, 40)}` : ''}`, commits: kind !== 'type' && seen.commits });
    });
  }
  patchMethod(methods, 'goto', async (url) => before(page, { kind: 'goto', what: `open ${String(url)}` }));
  patchMethod(page.keyboard as Record<string, unknown>, 'press', async (combo) => ask(page, 'beforeKey', String(combo)));
  patchMethod(page.keyboard as Record<string, unknown>, 'type', async (text) => before(page, { kind: 'type', what: `type ${JSON.stringify(String(text)).slice(0, 40)}` }));
  patchMethod(page.keyboard as Record<string, unknown>, 'insertText', async (text) => before(page, { kind: 'type', what: `type ${JSON.stringify(String(text)).slice(0, 40)}` }));
  patchMethod(page.mouse as Record<string, unknown>, 'click', async (x, y) => ask(page, 'beforePoint', [Number(x), Number(y), 'click']));
  patchMethod(page.mouse as Record<string, unknown>, 'dblclick', async (x, y) => ask(page, 'beforePoint', [Number(x), Number(y), 'click']));
}

/**
 * Housekeeping that should not hold (closing what the last test left, a reset between tests): its steps run straight
 * through, on both sides (Playwright's own and the driver's in the page).
 */
export async function deskControlQuiet<T>(page: DeskControlledPage, work: () => Promise<T>): Promise<T> {
  const hush = (on: boolean) => page.evaluate((value: boolean) => (window as unknown as { __deskControl?: { hush(on: boolean): void } }).__deskControl?.hush(value), on).catch(() => undefined);
  quiet.add(page);
  await hush(true);
  try {
    return await work();
  } finally {
    quiet.delete(page);
    await hush(false);
  }
}

/** Tell the bar which test runs and the step it is in (`step`), with a note (a known gap's meaning). */
export async function deskControlInfo(page: DeskControlledPage, info: { file?: string; group?: string | null; title?: string; step?: string | null; note?: string | null }): Promise<void> {
  const known = latestInfo.get(page);
  // A new title is a new test: its info starts afresh, as on the page.
  latestInfo.set(page, info.title !== undefined && info.title !== known?.title ? { ...info } : { ...known, ...info });
  await page.evaluate((i: Record<string, unknown>) => (window as unknown as ControlWindow).__deskControl?.info(i), info as Record<string, unknown>).catch(() => undefined);
}

/** Show how a test ended and wait for the viewer's Next; `stop`: the viewer stopped the run. */
export async function deskControlResult(page: DeskControlledPage, result: { status: 'passed' | 'failed' | 'gap' | 'skipped'; message?: string | null }): Promise<{ stop: boolean }> {
  try {
    return await page.evaluate((r: Record<string, unknown>) => (window as unknown as ControlWindow).__deskControl?.result(r) ?? { stop: false }, result as Record<string, unknown>);
  } catch (error) {
    if (gone(error)) return { stop: false };
    throw error;
  }
}
