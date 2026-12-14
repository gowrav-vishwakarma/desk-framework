import { computed, ref } from 'vue';

/**
 * How much motion and see-through chrome the desk draws.
 * - off: no transitions, no animations, no blur; flat shadows. For old or busy machines.
 * - light: short fades and soft shadows; no blur. The safe default.
 * - full: blurred (glass) chrome on fixed bars, menus and dialogs, and window motion.
 *
 * Blur is only ever drawn on fixed chrome, never on grids, rows or anything that scrolls.
 */
export type DeskEffectsLevel = 'off' | 'light' | 'full';

/** What the user picked: a level, or `auto` to follow the suggestion for this machine. */
export type DeskEffectsChoice = DeskEffectsLevel | 'auto';

export interface DeskEffectsOption {
  id: DeskEffectsLevel;
  label: string;
  hint: string;
}

export const DESK_EFFECTS_LEVELS: readonly DeskEffectsOption[] = [
  { id: 'off', label: 'Off', hint: 'No motion or blur' },
  { id: 'light', label: 'Light', hint: 'Short fades, soft shadows' },
  { id: 'full', label: 'Full', hint: 'Glass and motion' },
];

/** What the machine and the user's system settings tell about the effects it can carry. */
export interface DeskDeviceSignals {
  cores?: number | undefined;
  /** navigator.deviceMemory in GB (Chrome; rounded down and capped at 8). */
  memoryGb?: number | undefined;
  reducedMotion?: boolean | undefined;
  reducedTransparency?: boolean | undefined;
  saveData?: boolean | undefined;
  /** The WebGL renderer reports a software rasteriser (no GPU). */
  softwareGpu?: boolean | undefined;
  /** Median frame time in ms over a short idle sample; 16.7 is 60 fps. */
  frameMs?: number | undefined;
}

export interface DeskEffectsSuggestion {
  level: DeskEffectsLevel;
  /** Why, in plain words, one line each. */
  reasons: string[];
}

const LEVEL_RANK: Record<DeskEffectsLevel, number> = { off: 0, light: 1, full: 2 };

/** The level this machine carries well, from its signals. Unknown signals do not lower it. */
export function deskEffectsFromSignals(signals: DeskDeviceSignals): DeskEffectsSuggestion {
  let level: DeskEffectsLevel = 'full';
  const reasons: string[] = [];
  const cap = (most: DeskEffectsLevel, reason: string): void => {
    reasons.push(reason);
    if (LEVEL_RANK[most] < LEVEL_RANK[level]) level = most;
  };
  if (signals.reducedMotion) cap('off', 'The system asks for reduced motion');
  if (signals.saveData) cap('off', 'The browser is in data saver mode');
  if (signals.softwareGpu) cap('off', 'No graphics card in use (software drawing)');
  if (signals.frameMs !== undefined && signals.frameMs > 34) cap('off', `The screen draws slowly (${Math.round(signals.frameMs)} ms a frame)`);
  else if (signals.frameMs !== undefined && signals.frameMs > 20) cap('light', `The screen draws a little slowly (${Math.round(signals.frameMs)} ms a frame)`);
  if (signals.cores !== undefined && signals.cores <= 2) cap('off', `${signals.cores} processor cores`);
  else if (signals.cores !== undefined && signals.cores <= 4) cap('light', `${signals.cores} processor cores`);
  if (signals.memoryGb !== undefined && signals.memoryGb <= 2) cap('off', `${signals.memoryGb} GB memory`);
  else if (signals.memoryGb !== undefined && signals.memoryGb < 8) cap('light', `${signals.memoryGb} GB memory`);
  if (signals.reducedTransparency) cap('light', 'The system asks for less transparency');
  if (reasons.length === 0) reasons.push('This machine has room for every effect');
  return { level, reasons };
}

function media(query: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

function softwareRenderer(): boolean | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) return true;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(renderer);
  } catch {
    return undefined;
  }
}

/** The signals the browser gives at once (no timing). */
export function readDeskDeviceSignals(): DeskDeviceSignals {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return {
    cores: nav.hardwareConcurrency || undefined,
    memoryGb: nav.deviceMemory,
    reducedMotion: media('(prefers-reduced-motion: reduce)'),
    reducedTransparency: media('(prefers-reduced-transparency: reduce)'),
    saveData: nav.connection?.saveData === true,
    softwareGpu: softwareRenderer(),
  };
}

/** The median time between `frames` animation frames, in ms; undefined where frames do not run (hidden tab, tests). */
export function measureDeskFrameMs(frames = 30): Promise<number | undefined> {
  if (typeof requestAnimationFrame !== 'function' || (typeof document !== 'undefined' && document.hidden)) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const gaps: number[] = [];
    let last = 0;
    const timeout = setTimeout(() => resolve(undefined), 3000);
    const tick = (now: number): void => {
      if (last) gaps.push(now - last);
      last = now;
      if (gaps.length < frames) {
        requestAnimationFrame(tick);
        return;
      }
      clearTimeout(timeout);
      gaps.sort((a, b) => a - b);
      resolve(gaps[Math.floor(gaps.length / 2)]);
    };
    requestAnimationFrame(tick);
  });
}

const STORAGE_KEY = 'desk-effects';
const SAMPLE_DELAY_MS = 4000;
const CHOICES: readonly DeskEffectsChoice[] = ['auto', 'off', 'light', 'full'];

/** The user's pick; `auto` follows the suggestion. */
export const deskEffectsChoice = ref<DeskEffectsChoice>('auto');

/** The suggestion for this machine: from the instant signals first, then refined by a frame sample. */
export const deskEffectsSuggestion = ref<DeskEffectsSuggestion>({ level: 'light', reasons: [] });

/** The level in force. */
export const deskEffects = computed<DeskEffectsLevel>(() =>
  deskEffectsChoice.value === 'auto' ? deskEffectsSuggestion.value.level : deskEffectsChoice.value,
);

function paint(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.deskEffects = deskEffects.value;
}

function isChoice(value: unknown): value is DeskEffectsChoice {
  return typeof value === 'string' && (CHOICES as readonly string[]).includes(value);
}

/** Keep `choice` for the next load and paint it now. */
export function applyDeskEffects(choice: DeskEffectsChoice): DeskEffectsLevel {
  deskEffectsChoice.value = isChoice(choice) ? choice : 'auto';
  try {
    localStorage.setItem(STORAGE_KEY, deskEffectsChoice.value);
  } catch {
    // A private window keeps the choice until reload.
  }
  paint();
  return deskEffects.value;
}

/** Work out the suggestion again: instant signals, then a short frame sample. */
export async function refreshDeskEffectsSuggestion(sample = true): Promise<DeskEffectsSuggestion> {
  const signals = readDeskDeviceSignals();
  deskEffectsSuggestion.value = deskEffectsFromSignals(signals);
  paint();
  if (!sample) return deskEffectsSuggestion.value;
  const frameMs = await measureDeskFrameMs();
  if (frameMs !== undefined) {
    deskEffectsSuggestion.value = deskEffectsFromSignals({ ...signals, frameMs });
    paint();
  }
  return deskEffectsSuggestion.value;
}

function paintStoredEffects(): void {
  let stored: string | null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    stored = null;
  }
  deskEffectsChoice.value = isChoice(stored) ? stored : 'auto';
  void refreshDeskEffectsSuggestion(false);
  // The frame sample waits until the first screen has settled, so loading work does not count as a slow machine.
  setTimeout(() => void refreshDeskEffectsSuggestion(true), SAMPLE_DELAY_MS);
}

if (typeof document !== 'undefined') paintStoredEffects();
