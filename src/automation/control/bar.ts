import { DESK_CONTROL_SPEEDS, type DeskControlSpeed } from './decide';
import type { DeskControlCommand, DeskControlState, DeskControlView } from './controller';

/**
 * The controlled run's bar, shield and ring, drawn in a shadow root (the app's styles and the testkit's readers never
 * see it; it carries no `data-desk-*`):
 * - the bar (bottom centre): the file, the test, its step, what runs next and why it waits; Step / To commit / Play /
 *   Stop, the speed, and at a test's end its result with Next. It takes the pointer only while the run waits, so a
 *   playing run's clicks never land on it;
 * - the shield: while the run waits, it covers the page, so the viewer's mouse and keys cannot change what the test sees;
 * - the ring: around the element the next step acts on.
 * Keys while waiting: S step, C to the next commit, P play, N next test, X stop (every other key is swallowed). While
 * playing: Pause or Ctrl+. holds before the next step.
 */

const TARGET = '[data-desk-control-target], [data-desk-click]';

/** The bar's own look: fixed colours, never a desk theme's (a theme's "on" colour can be near white: white on white). */
export const DESK_CONTROL_BAR_CSS = `
:host { all: initial; }
.shield { position: fixed; inset: 0; background: rgba(15, 23, 42, .04); cursor: not-allowed; display: none; }
.shield.on { display: block; }
.ring { position: fixed; border: 3px solid #f59e0b; border-radius: 6px; pointer-events: none;
  box-shadow: 0 0 0 3px rgba(245, 158, 11, .25); display: none; transition: all .15s ease; }
.bar { position: fixed; left: 8px; right: 8px; bottom: 8px;
  display: flex; align-items: center; gap: 12px; padding: 6px 10px; border-radius: 8px;
  font: 12px/1.35 var(--desk-font, system-ui, sans-serif); color: #111827;
  background: #f3f4f6; border: 1px solid #d1d5db;
  box-shadow: 0 6px 24px rgba(0, 0, 0, .18); pointer-events: none; opacity: .9; }
.bar.waiting { pointer-events: auto; opacity: 1; }
.grip { pointer-events: auto; cursor: ns-resize; align-self: stretch; display: flex; align-items: center; padding: 0 4px;
  margin: -6px 0 -6px -10px; border-radius: 8px 0 0 8px; color: #6b7280; background: #e5e7eb; user-select: none; }
.grip:hover { background: #d1d5db; color: #111827; }
.text { min-width: 0; flex: 1; }
.where { color: #4b5563; overflow-wrap: anywhere; }
.title { font-weight: 600; overflow-wrap: anywhere; }
.doing { overflow-wrap: anywhere; }
.why { display: inline-block; margin-right: 6px; padding: 0 6px; border-radius: 4px; font-weight: 600;
  background: #dbeafe; }
.why.commit, .why.page { background: #fde68a; }
.result { display: inline-block; margin-right: 6px; padding: 0 8px; border-radius: 4px; font-weight: 700; color: #fff; }
.result.passed { background: #15803d; } .result.failed { background: #b91c1c; }
.result.gap { background: #fdba74; color: #431407; } .result.skipped { background: #6b7280; }
.buttons { display: flex; gap: 4px; align-items: center; }
button { font: inherit; padding: 3px 8px; border-radius: 4px; border: 1px solid #d1d5db;
  background: #fff; color: #111827; cursor: pointer; white-space: nowrap; }
button.on { background: #1d4ed8; border-color: #1d4ed8; color: #fff; }
button:disabled { opacity: .45; cursor: default; }
kbd { font: 10px ui-monospace, monospace; opacity: .7; }
.hint { color: #4b5563; white-space: nowrap; }
`;

const WHY: Record<string, string> = { step: 'Next step', commit: 'Before a commit', page: 'New page', result: 'Test ended' };
const RESULT: Record<string, string> = { passed: 'Passed', failed: 'Failed', gap: 'Known gap', skipped: 'Skipped' };

export interface DeskControlBar extends DeskControlView {
  remove(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Presses on `part` never move focus (its clicks still fire): the desk's focused field stays focused. */
export function keepDeskFocus(part: HTMLElement): void {
  for (const type of ['pointerdown', 'mousedown'] as const) part.addEventListener(type, (event) => event.preventDefault());
}

const BAR_TOP = 'desk-control-bar-top';

/**
 * The bar moves up or down by its grip (it spans the window's width), kept off the window's edges, and stays where it
 * was put: on the next page and the next tests (localStorage; the run's browser profile starts empty).
 */
export function dragDeskBar(bar: HTMLElement, grip: HTMLElement): void {
  const place = (top: number) => {
    const most = Math.max(0, window.innerHeight - bar.offsetHeight - 4);
    const at = Math.min(Math.max(4, top), most);
    Object.assign(bar.style, { top: `${at}px`, bottom: 'auto' });
    return at;
  };
  const kept = Number(localStorage.getItem(BAR_TOP) ?? NaN);
  if (Number.isFinite(kept)) place(kept);
  grip.addEventListener('pointerdown', (down) => {
    down.preventDefault();
    const from = down.clientY - bar.getBoundingClientRect().top;
    const move = (event: PointerEvent) => {
      const at = place(event.clientY - from);
      try {
        localStorage.setItem(BAR_TOP, String(at));
      } catch {
        // Storage refused: the bar still moves, only not kept.
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}

export function createDeskControlBar(send: (command: DeskControlCommand) => void, speed: (speed: DeskControlSpeed) => void): DeskControlBar {
  const host = el('div');
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  const root = host.attachShadow({ mode: 'closed' });
  const style = el('style');
  style.textContent = DESK_CONTROL_BAR_CSS;
  const shield = el('div', 'shield');
  const ring = el('div', 'ring');
  const bar = el('div', 'bar');
  const text = el('div', 'text');
  const where = el('div', 'where');
  const title = el('div', 'title');
  const doing = el('div', 'doing');
  text.append(where, title, doing);
  const buttons = el('div', 'buttons');
  const button = (label: string, key: string, command: DeskControlCommand) => {
    const b = el('button');
    b.append(`${label} `, el('kbd', undefined, key));
    b.addEventListener('click', () => send(command));
    return b;
  };
  const stepButton = button('Step', 'S', 'step');
  const commitButton = button('To commit', 'C', 'commit');
  const playButton = button('Play', 'P', 'play');
  const nextButton = button('Next', 'N', 'next');
  const stopButton = button('Stop', 'X', 'stop');
  // Speed cycles on a button (V): a native dropdown takes focus to open, and focus leaving the desk closes its editors.
  let shownSpeed: DeskControlSpeed = DESK_CONTROL_SPEEDS[0]!.id;
  const nextSpeed = () => {
    const at = DESK_CONTROL_SPEEDS.findIndex((s) => s.id === shownSpeed);
    speed(DESK_CONTROL_SPEEDS[(at + 1) % DESK_CONTROL_SPEEDS.length]!.id);
  };
  const speedButton = el('button');
  speedButton.addEventListener('click', nextSpeed);
  const hint = el('span', 'hint', 'Pause or Ctrl+. to hold');
  buttons.append(stepButton, commitButton, playButton, nextButton, stopButton, speedButton, hint);
  const grip = el('div', 'grip', '⠿');
  grip.title = 'Drag to move the bar up or down';
  dragDeskBar(bar, grip);
  bar.append(grip, text, buttons);
  root.append(style, shield, ring, bar);
  // A press on the bar or the shield never moves focus: the desk keeps its focused field (a sheet cell's editor closes
  // when focus leaves it, and the test's next step would find no input). The click itself still happens.
  for (const part of [shield, bar]) keepDeskFocus(part);
  document.documentElement.append(host);

  let waiting = false;
  let ringOn = false;
  const placeRing = () => {
    const target = ringOn ? [...document.querySelectorAll(TARGET)].at(-1) : null;
    const box = target?.getBoundingClientRect();
    if (!box || box.width === 0) {
      ring.style.display = 'none';
      return;
    }
    Object.assign(ring.style, { display: 'block', left: `${box.left - 4}px`, top: `${box.top - 4}px`, width: `${box.width + 2}px`, height: `${box.height + 2}px` });
  };

  // Keys: the bar's own while it waits (every other key swallowed: the shield's keyboard half); a hold while playing.
  const onKey = (event: KeyboardEvent) => {
    if (!waiting) {
      if (event.key === 'Pause' || (event.ctrlKey && event.key === '.')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        send('pause');
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type !== 'keydown') return;
    if (event.key.toLowerCase() === 'v') return nextSpeed();
    const command = ({ s: 'step', c: 'commit', p: 'play', n: 'next', x: 'stop' } as Record<string, DeskControlCommand>)[event.key.toLowerCase()];
    if (command) send(command);
  };
  for (const type of ['keydown', 'keyup', 'keypress'] as const) window.addEventListener(type, onKey, true);
  window.addEventListener('resize', placeRing);

  return {
    render(state: DeskControlState) {
      waiting = state.holding !== null && !state.stopped;
      shield.classList.toggle('on', waiting);
      bar.classList.toggle('waiting', waiting);
      where.textContent = [state.info.file, state.info.group, state.info.step].filter(Boolean).join('  ›  ');
      title.textContent = state.info.title ?? 'Waiting for a test';
      doing.replaceChildren();
      if (state.stopped) doing.append('Stopped.');
      else if (state.result) {
        doing.append(el('span', `result ${state.result.status}`, RESULT[state.result.status] ?? state.result.status));
        if (state.result.message) doing.append(state.result.message);
      } else {
        if (state.holding) doing.append(el('span', `why ${state.holding}`, WHY[state.holding] ?? state.holding));
        if (state.next) doing.append(state.next.what);
        if (state.info.note) doing.append(`  ·  ${state.info.note}`);
      }
      const atResult = state.holding === 'result';
      for (const b of [stepButton, commitButton, playButton]) b.disabled = !waiting || atResult;
      stepButton.classList.toggle('on', state.mode === 'step');
      commitButton.classList.toggle('on', state.mode === 'commit');
      playButton.classList.toggle('on', state.mode === 'play');
      nextButton.disabled = !atResult;
      stopButton.disabled = state.stopped;
      shownSpeed = state.speed;
      speedButton.replaceChildren(`Speed: ${DESK_CONTROL_SPEEDS.find((s) => s.id === state.speed)?.label ?? state.speed} `, el('kbd', undefined, 'V'));
      hint.style.display = waiting ? 'none' : '';
    },
    ring(on: boolean) {
      ringOn = on;
      placeRing();
    },
    remove() {
      for (const type of ['keydown', 'keyup', 'keypress'] as const) window.removeEventListener(type, onKey, true);
      window.removeEventListener('resize', placeRing);
      host.remove();
    },
  };
}
