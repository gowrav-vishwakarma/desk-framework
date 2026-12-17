import { holdFor, paceFor, type DeskControlHold, type DeskControlMode, type DeskControlSpeed, type DeskControlStep } from './decide';

/** What the running tool tells the viewer: the file, the test, the step it is in, a note (a known gap's meaning). */
export interface DeskControlInfo {
  file?: string | null;
  /** The groups the test sits in (a spec's `describe` titles), outermost first. */
  group?: string | null;
  title?: string | null;
  step?: string | null;
  note?: string | null;
}

/** How a test ended, shown on the bar until the viewer presses Next. `gap`: a known gap (expected to fail). */
export interface DeskControlResult {
  status: 'passed' | 'failed' | 'gap' | 'skipped';
  message?: string | null;
}

export interface DeskControlState {
  mode: DeskControlMode;
  speed: DeskControlSpeed;
  /** Why it waits for the viewer now (a step, a commit, a page change, a test's result), or null while it runs. */
  holding: DeskControlHold | 'result';
  /** The step about to run. */
  next: DeskControlStep | null;
  info: DeskControlInfo;
  result: DeskControlResult | null;
  stopped: boolean;
}

/** The viewer's buttons (and keys) on the bar. `pause` asks a playing run to hold before its next step. */
export type DeskControlCommand = 'step' | 'commit' | 'play' | 'pause' | 'stop' | 'next';

/** What draws the controller: the bar and shield (`bar.ts`), or a fake in tests. */
export interface DeskControlView {
  render(state: DeskControlState): void;
  /** Ring the element the next step acts on (marked by the tool), or take the ring away. */
  ring(on: boolean): void;
}

export interface DeskControl {
  /** Called by the tool before each step; resolves when the step may run (`stop`: the viewer stopped the run). */
  before(step: DeskControlStep): Promise<{ stop: boolean }>;
  info(info: DeskControlInfo): void;
  /** A test ended: shown until the viewer presses Next. */
  result(result: DeskControlResult): Promise<{ stop: boolean }>;
  command(command: DeskControlCommand): void;
  setSpeed(speed: DeskControlSpeed): void;
  state(): DeskControlState;
}

export interface DeskControlOptions {
  /** Where the app is now: a change between two steps is a page change (held before anything runs on the new page). */
  place: () => string;
  /** The pace between moves (a timer; tests pass their own). */
  wait?: (ms: number) => Promise<void>;
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * The controlled run: each test holds on its first screen (the first step after its address loads), then follows the
 * viewer's mode: every step, every commit and page change, or straight through. A new test is an `info` with a title.
 */
export function createDeskControl(view: DeskControlView, options: DeskControlOptions): DeskControl {
  const wait = options.wait ?? sleep;
  const state: DeskControlState = { mode: 'step', speed: 'normal', holding: null, next: null, info: {}, result: null, stopped: false };
  let release: (() => void) | null = null;
  let lastPlace: string | null = null;
  // A test that has not shown its first screen yet: its first step after the address loads holds as a page change.
  let firstScreen = true;
  const show = () => view.render({ ...state, info: { ...state.info } });

  function hold(reason: Exclude<DeskControlHold, null> | 'result'): Promise<void> {
    state.holding = reason;
    show();
    return new Promise<void>((done) => {
      release = done;
    });
  }

  function go(): void {
    const done = release;
    release = null;
    done?.();
  }

  return {
    async before(step) {
      if (state.stopped) return { stop: true };
      const place = options.place();
      const changed = (lastPlace !== null && place !== lastPlace) || (firstScreen && step.kind !== 'goto');
      lastPlace = place;
      if (step.kind !== 'goto') firstScreen = false;
      state.next = step;
      const reason = holdFor(state.mode, step, changed);
      if (reason) {
        view.ring(true);
        await hold(reason);
        view.ring(false);
      }
      if (state.stopped) return { stop: true };
      state.holding = null;
      show();
      const ms = paceFor(state.speed, step);
      if (ms > 0) {
        view.ring(true);
        await wait(ms);
        view.ring(false);
      }
      return { stop: false };
    },
    info(info) {
      if (info.title !== undefined && state.info.title !== undefined && info.title !== state.info.title) {
        // A new test after another: its own steps, no result yet, and its first screen held again. (A page's first
        // title is no change: its first screen is held already.)
        state.info = {};
        state.result = null;
        lastPlace = null;
        firstScreen = true;
      }
      Object.assign(state.info, info);
      show();
    },
    async result(result) {
      if (state.stopped) return { stop: true };
      state.result = result;
      state.next = null;
      await hold('result');
      state.result = null;
      state.holding = null;
      show();
      return { stop: state.stopped };
    },
    command(command) {
      if (command === 'stop') {
        state.stopped = true;
        go();
        show();
        return;
      }
      if (command === 'pause') {
        state.mode = 'step';
        show();
        return;
      }
      if (command === 'next') {
        if (state.holding === 'result') go();
        return;
      }
      state.mode = command;
      if (state.holding && state.holding !== 'result') go();
      else show();
    },
    setSpeed(speed) {
      state.speed = speed;
      show();
    },
    state: () => ({ ...state, info: { ...state.info } }),
  };
}
