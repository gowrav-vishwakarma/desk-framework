import { afterEach, describe, expect, it } from 'vitest';
import { createDeskControlBar, DESK_CONTROL_BAR_CSS, dragDeskBar, keepDeskFocus } from '../src/automation/control/bar';
import { createDeskControl, type DeskControlState } from '../src/automation/control/controller';
import { holdFor, idCommits, opCommits, paceFor, type DeskControlStep } from '../src/automation/control/decide';
import { controlPage, deskControlInfo, deskControlQuiet, DESK_CONTROL_STOPPED } from '../src/testkit/control';

const click = (what = 'click Add', commits = false): DeskControlStep => ({ kind: 'click', what, commits });
const typing: DeskControlStep = { kind: 'type', what: "type 'Cash'" };
const goto: DeskControlStep = { kind: 'goto', what: 'open /x' };
const tick = () => new Promise((done) => setTimeout(done, 0));

describe('controlled run: the rules', () => {
  it('the bar keeps its own colours and spans the window (no desk theme colour: a theme can make Step white on white)', () => {
    expect(DESK_CONTROL_BAR_CSS.match(/var\(--desk-[a-z-]+/g)).toEqual(['var(--desk-font']);
    expect(DESK_CONTROL_BAR_CSS).toMatch(/\.bar \{ position: fixed; left: 8px; right: 8px;/);
    expect(DESK_CONTROL_BAR_CSS).not.toMatch(/ellipsis/);
  });

  it('the bar drags up and down by its grip, stays inside the window, and is kept for the next page', () => {
    const make = () => {
      const bar = document.body.appendChild(document.createElement('div'));
      const grip = bar.appendChild(document.createElement('div'));
      return { bar, grip };
    };
    const first = make();
    dragDeskBar(first.bar, first.grip);
    const top = first.bar.getBoundingClientRect().top;
    first.grip.dispatchEvent(new PointerEvent('pointerdown', { clientY: top + 5, bubbles: true, cancelable: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { clientY: 205 }));
    window.dispatchEvent(new PointerEvent('pointerup', {}));
    window.dispatchEvent(new PointerEvent('pointermove', { clientY: 400 }));
    expect([first.bar.style.top, first.bar.style.bottom]).toEqual(['200px', 'auto']);
    first.grip.dispatchEvent(new PointerEvent('pointerdown', { clientY: 205, bubbles: true, cancelable: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { clientY: -50 }));
    window.dispatchEvent(new PointerEvent('pointerup', {}));
    expect(first.bar.style.top).toBe('4px');
    // A new page's bar starts where the last one was left.
    const next = make();
    dragDeskBar(next.bar, next.grip);
    expect(next.bar.style.top).toBe('4px');
    first.bar.remove();
    next.bar.remove();
    localStorage.clear();
  });

  it('a press on the bar keeps the desk\'s focus (a sheet cell closes its editor on blur), and its click still fires', () => {
    const input = document.body.appendChild(document.createElement('input'));
    const part = document.body.appendChild(document.createElement('div'));
    let clicked = 0;
    part.addEventListener('click', () => clicked++);
    keepDeskFocus(part);
    input.focus();
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    part.dispatchEvent(down);
    part.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect([down.defaultPrevented, document.activeElement === input, clicked]).toEqual([true, true, 1]);
    input.remove();
    part.remove();
  });

  it('a commit by its id\'s last word (save, yes, lose, close…); an add or an edit is not; ops that answer or close commit', () => {
    expect(['sheet-save', 'confirm-yes', 'leave-lose', 'dialog-close', 'voucher-delete'].map(idCommits)).toEqual([true, true, true, true, true]);
    expect(['gstn-add-new', 'row-edit', 'party-name', '', null].map(idCommits)).toEqual([false, false, false, false, false]);
    expect([opCommits('answer', false), opCommits('close', false), opCommits('set', false), opCommits('press', true)]).toEqual([true, true, false, true]);
  });

  it('holds: step mode every step, commit mode only commits and page changes, play nothing; an address load never itself', () => {
    expect([holdFor('step', click(), false), holdFor('step', click(), true), holdFor('step', click('x', true), false)]).toEqual(['step', 'page', 'commit']);
    expect([holdFor('commit', click(), false), holdFor('commit', click('x', true), false), holdFor('commit', typing, true)]).toEqual([null, 'commit', 'page']);
    expect([holdFor('play', click('x', true), true), holdFor('step', goto, true)]).toEqual([null, null]);
  });

  it('the speed paces moves (a click, a key) and never typing', () => {
    expect([paceFor('normal', click()), paceFor('slow', click()), paceFor('slowest', { kind: 'key', what: 'key Tab' }), paceFor('slowest', typing)]).toEqual([0, 400, 1600, 0]);
  });
});

describe('controlled run: the controller', () => {
  function harness() {
    const states: DeskControlState[] = [];
    const rings: boolean[] = [];
    const waits: number[] = [];
    let place = '/a';
    const control = createDeskControl({ render: (s) => states.push(s), ring: (on) => rings.push(on) }, { place: () => place, wait: async (ms) => void waits.push(ms) });
    return { control, states, rings, waits, go: (to: string) => (place = to), last: () => states.at(-1)! };
  }

  it('a test holds on its first screen (after its address loads); Step runs one step and holds the next', async () => {
    const h = harness();
    h.control.info({ title: 'SO-1', file: 'so.spec.ts' });
    expect(await h.control.before(goto)).toEqual({ stop: false });
    let ran = false;
    void h.control.before(click()).then(() => (ran = true));
    await tick();
    expect([ran, h.last().holding]).toEqual([false, 'page']);
    h.control.command('step');
    await tick();
    expect(ran).toBe(true);
    let second = false;
    void h.control.before(typing).then(() => (second = true));
    await tick();
    expect([second, h.last().holding, h.last().next?.what]).toEqual([false, 'step', "type 'Cash'"]);
  });

  it('To commit runs plain steps and holds before a commit and on a new page; Play runs on; Pause holds the next step', async () => {
    const h = harness();
    h.control.info({ title: 'SO-2' });
    void h.control.before(click());
    await tick();
    h.control.command('commit');
    await tick();
    expect(await h.control.before(typing)).toEqual({ stop: false });
    let saved = false;
    void h.control.before(click('press Save (sheet-save)', true)).then(() => (saved = true));
    await tick();
    expect([saved, h.last().holding]).toEqual([false, 'commit']);
    h.control.command('play');
    await tick();
    expect(saved).toBe(true);
    h.go('/b');
    expect(await h.control.before(click('x', true))).toEqual({ stop: false });
    h.control.command('pause');
    let paused = true;
    void h.control.before(click()).then(() => (paused = false));
    await tick();
    expect([paused, h.last().holding]).toEqual([true, 'step']);
  });

  it('the speed waits before moves only; the ring shows while it waits', async () => {
    const h = harness();
    h.control.command('play');
    h.control.setSpeed('slower');
    await h.control.before(click());
    await h.control.before(typing);
    expect(h.waits).toEqual([900]);
    expect(h.rings).toEqual([true, false]);
  });

  it('a result waits for Next; Stop ends the run: the waiting step and every later one answer stop', async () => {
    const h = harness();
    h.control.command('play');
    let next: { stop: boolean } | null = null;
    void h.control.result({ status: 'gap', message: 'c5/07-49' }).then((r) => (next = r));
    await tick();
    expect([next, h.last().holding, h.last().result?.status]).toEqual([null, 'result', 'gap']);
    h.control.command('step');
    await tick();
    expect(next).toBeNull();
    h.control.command('next');
    await tick();
    expect(next).toEqual({ stop: false });
    h.control.command('step');
    const held = h.control.before(click());
    h.control.command('stop');
    expect(await held).toEqual({ stop: true });
    expect(await h.control.before(click())).toEqual({ stop: true });
  });
});

describe('controlled run: the bar', () => {
  let remove: (() => void) | null = null;
  afterEach(() => remove?.());

  it('while waiting it takes the keys (S steps, V the next speed, every other key swallowed); while running only Pause / Ctrl+. reach it', () => {
    const sent: string[] = [];
    const speeds: string[] = [];
    const bar = createDeskControlBar((c) => sent.push(c), (s) => speeds.push(s));
    remove = bar.remove;
    const seen: string[] = [];
    const app = (e: KeyboardEvent) => seen.push(e.key);
    window.addEventListener('keydown', app);
    const base: DeskControlState = { mode: 'step', speed: 'normal', holding: 'step', next: click(), info: { title: 'SO-3' }, result: null, stopped: false };
    bar.render(base);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v' }));
    bar.render({ ...base, speed: 'slowest' });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'V' }));
    bar.render({ ...base, holding: null });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Pause' }));
    window.removeEventListener('keydown', app);
    expect(sent).toEqual(['step', 'pause']);
    expect(speeds).toEqual(['slow', 'normal']);
    expect(seen).toEqual(['Enter']);
  });
});

describe('controlled run: the Playwright side', () => {
  /** A page whose controller answers `answer`; it records what each step asked. */
  function fakePage(answer: { stop: boolean }) {
    const asked: Array<{ fn: string; arg: unknown }> = [];
    const done: string[] = [];
    class FakeLocator {
      constructor(private selector: string) {}
      page() {
        return page;
      }
      async evaluate() {
        return { label: `Save (${this.selector})`, commits: this.selector.endsWith('save') };
      }
      first() {
        return this;
      }
      async click() {
        done.push(`click ${this.selector}`);
      }
      async fill(value: string) {
        done.push(`fill ${value}`);
      }
      toString() {
        return this.selector;
      }
    }
    const page = {
      async evaluate(_fn: unknown, input: { fn: string; arg: unknown } | undefined) {
        if (input) asked.push(input);
        return answer;
      },
      addInitScript: async () => undefined,
      locator: (selector: string) => new FakeLocator(selector),
      keyboard: { press: async (key: string) => void done.push(`key ${key}`) },
      mouse: { click: async () => void done.push('mouse') },
      goto: async (url: string) => void done.push(`goto ${url}`),
    };
    return { page, asked, done };
  }

  it('each locator step, key and address load asks the controller first, then runs; a commit button says so', async () => {
    const { page, asked, done } = fakePage({ stop: false });
    await controlPage(page as never);
    await page.goto('/x');
    await page.locator('[data-desk-field="sheet-save"]').click();
    await page.locator('#name').fill('Cash');
    await page.keyboard.press('Control+s');
    expect(done).toEqual(['goto /x', 'click [data-desk-field="sheet-save"]', 'fill Cash', 'key Control+s']);
    expect(asked.map((a) => a.fn)).toEqual(['before', 'before', 'before', 'beforeKey']);
    expect(asked[1]!.arg).toMatchObject({ kind: 'click', commits: false });
    expect(asked[2]!.arg).toMatchObject({ kind: 'type', commits: false });
  });

  it('housekeeping in deskControlQuiet runs straight through: nothing asked, then steps ask again', async () => {
    const { page, asked, done } = fakePage({ stop: false });
    await controlPage(page as never);
    await deskControlQuiet(page as never, async () => {
      await page.keyboard.press('Escape');
      await page.locator('#x').click();
    });
    await page.keyboard.press('Enter');
    expect(done).toEqual(['key Escape', 'click #x', 'key Enter']);
    expect(asked.filter((a) => typeof a === 'object').map((a) => a.fn)).toEqual(['beforeKey']);
  });

  it('info told before the desk loads is kept on the test side: a loaded page asks for it (a new title starts afresh)', async () => {
    const { page } = fakePage({ stop: false });
    let ask: (() => unknown) | null = null;
    Object.assign(page, { exposeFunction: async (name: string, fn: () => unknown) => void (name === '__deskControlInfo' && (ask = fn)) });
    await controlPage(page as never);
    await deskControlInfo(page as never, { file: 'c5/07', title: 'SO-1' });
    await deskControlInfo(page as never, { step: 'header' });
    expect(ask!()).toEqual({ file: 'c5/07', title: 'SO-1', step: 'header' });
    await deskControlInfo(page as never, { title: 'SO-2' });
    expect(ask!()).toEqual({ title: 'SO-2' });
  });

  it('Stop on the bar: the step throws and does not run', async () => {
    const { page, done } = fakePage({ stop: true });
    await controlPage(page as never);
    await expect(page.keyboard.press('Enter')).rejects.toThrow(DESK_CONTROL_STOPPED);
    expect(done).toEqual([]);
  });
});

describe('controlled run: installed in the page', () => {
  it('off until a tool switches it on: driver calls go straight through, no bar; on, they wait for the viewer', async () => {
    const { installDeskControl } = await import('../src/automation/control');
    const ran: string[] = [];
    const driver = { act: async (path: string, op: string) => void ran.push(`${op} ${path}`), describe: () => ({ ops: [] }), keys: {}, click: {} };
    (window as unknown as { __desk?: unknown }).__desk = driver;
    const page = installDeskControl();
    await new Promise((done) => setTimeout(done, 0));
    await driver.act('page:x/field:name', 'set');
    expect([ran, page.active(), document.documentElement.childElementCount]).toEqual([['set page:x/field:name'], false, 2]);
    page.activate();
    let done = false;
    const stopped = driver.act('page:x/field:name', 'set').then(() => (done = true));
    await new Promise((r) => setTimeout(r, 0));
    expect([done, page.state().holding, document.documentElement.childElementCount]).toEqual([false, 'page', 3]);
    page.command('stop');
    await expect(stopped).rejects.toThrow('Stopped from the control bar');
    delete (window as unknown as { __desk?: unknown }).__desk;
    delete (window as unknown as { __deskControl?: unknown }).__deskControl;
    sessionStorage.clear();
  });

  it('a full page load keeps what the viewer sees and chose: the test, its mode and speed come back on the new page', async () => {
    const { installDeskControl } = await import('../src/automation/control');
    // The page before the load: a test named, Play pressed, speed slow.
    sessionStorage.setItem('desk-control', JSON.stringify({ info: { file: 'c5/07', title: 'SO-130' }, mode: 'play', speed: 'slow', stopped: false }));
    const page = installDeskControl();
    page.activate();
    const after = page.state();
    expect([after.info, after.mode, after.speed, after.stopped]).toEqual([{ file: 'c5/07', title: 'SO-130' }, 'play', 'slow', false]);
    // And what the viewer changes now is kept for the next load.
    page.command('pause');
    expect(JSON.parse(sessionStorage.getItem('desk-control')!).mode).toBe('step');
    page.command('stop');
    delete (window as unknown as { __deskControl?: unknown }).__deskControl;
    sessionStorage.clear();
  });
});
