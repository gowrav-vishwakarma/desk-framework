import { ref } from 'vue';
import { deskHost } from '../host';
import { comboToPreset, formatCombo, isBrowserKeptCombo, presetToCombo, type DeskCombo } from './combo';
import type { DeskPresetLoader } from '../host';
import { bindingSource, comboConflicts, indexBindings, keyLevel, mergeBindings, type DeskBindingSource, type DeskBindings, type DeskKeyLevel } from './keymap';

/** Bumped on every keymap change so labels re-render. Nothing reads it per keystroke. */
export const deskKeymapRevision = ref(0);

let storageKey = '';
let preset = '';
let overrides: DeskBindings = {};
/** Presets fetched so far (a loader runs once). */
const loaded = new Map<string, DeskBindings>();
let bindings: DeskBindings = mergeBindings({}, {}, deskHost().extraBindings);
let index = indexBindings(bindings);

interface StoredKeymap {
  preset?: unknown;
  bindings?: unknown;
  jumpPreview?: unknown;
}

/** Outlining the jump target while its modifier is held. On unless the user turned it off. */
let jumpPreview = true;

/** A preset the host gave as bindings is known at once; a loader's is fetched once. */
async function presetBindings(id: string): Promise<void> {
  if (loaded.has(id)) return;
  const source = deskHost().presets[id];
  if (!source) return;
  if (typeof source !== 'function') {
    loaded.set(id, source);
    return;
  }
  const value = await (source as DeskPresetLoader)();
  loaded.set(id, ('default' in value && typeof value.default === 'object' ? value.default : value) as DeskBindings);
}

function rebuild(): void {
  const { extraBindings, offers } = deskHost();
  const merged = mergeBindings(loaded.get(preset) ?? {}, overrides, extraBindings);
  bindings = offers ? Object.fromEntries(Object.entries(merged).filter(([id]) => offers(id))) : merged;
  index = indexBindings(bindings);
  deskKeymapRevision.value += 1;
}

function parseBindings(raw: unknown): DeskBindings {
  if (!raw || typeof raw !== 'object') return {};
  const out: DeskBindings = {};
  for (const [id, keys] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(keys) && keys.every((key) => typeof key === 'string')) out[id] = keys;
  }
  return out;
}

function readStored(): StoredKeymap {
  if (!storageKey) return {};
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? '{}') as StoredKeymap;
  } catch {
    return {};
  }
}

function write(): void {
  if (!storageKey) return;
  localStorage.setItem(storageKey, JSON.stringify({ preset, bindings: overrides, jumpPreview }));
}

/**
 * Load this user's preset and custom bindings. Called once when the desk shell mounts.
 * Call `configureDesk` first. The host may supply a starting preset when none is stored. Framework and custom keys
 * work at once; the preset's keys join when its file has arrived (resolves then).
 */
export async function loadDeskKeymap(userId: string | number | null | undefined): Promise<void> {
  storageKey = userId === null || userId === undefined || userId === '' ? '' : `desk.keys.${String(userId)}`;
  const stored = readStored();
  const seeded = deskHost().initialPreset?.() ?? null;
  const wanted = typeof stored.preset === 'string' ? stored.preset : seeded;
  const available = deskHost().presets;
  preset = wanted && available[wanted] ? wanted : deskHost().defaultPreset;
  overrides = parseBindings(stored.bindings);
  jumpPreview = stored.jumpPreview !== false;
  loaded.clear();
  const wantedPreset = preset;
  const fetching = presetBindings(wantedPreset);
  rebuild();
  await fetching;
  if (preset === wantedPreset) rebuild();
}

/** Whether holding the jump key outlines where it will land. */
export function deskJumpPreview(): boolean {
  void deskKeymapRevision.value;
  return jumpPreview;
}

export function setDeskJumpPreview(on: boolean): void {
  jumpPreview = on;
  write();
  deskKeymapRevision.value += 1;
}

export function deskPresetId(): string {
  void deskKeymapRevision.value;
  return preset;
}

export async function setDeskPreset(id: string): Promise<void> {
  if (!deskHost().presets[id]) return;
  await presetBindings(id);
  preset = id;
  write();
  rebuild();
}

export function deskActionsFor(combo: DeskCombo): readonly string[] {
  return index.get(combo) ?? [];
}

export function deskComboFor(actionId: string): DeskCombo | null {
  return presetToCombo(bindings[actionId] ?? []);
}

/** Display label such as `Ctrl+S`. Reactive through `deskKeymapRevision`. */
export function deskKeyLabel(actionId: string): string {
  void deskKeymapRevision.value;
  return formatCombo(deskComboFor(actionId));
}

/** An empty list unbinds the action. */
export function setDeskBinding(actionId: string, keys: string[]): void {
  overrides = { ...overrides, [actionId]: keys };
  write();
  rebuild();
}

/** Several keys at once, one save and one rebuild (a key moved: the new action takes it, the old ones lose it). */
export function setDeskBindings(changes: DeskBindings): void {
  overrides = { ...overrides, ...changes };
  write();
  rebuild();
}

export function resetDeskBindings(): void {
  overrides = {};
  write();
  rebuild();
}

export function deskConflicts(actionId: string, combo: DeskCombo): string[] {
  return comboConflicts(bindings, actionId, combo);
}

/**
 * What giving `combo` to an action would do: refused when the browser keeps it (it never reaches the page), else the
 * keys it would take the combo from (they may not share it: `keysMayShare`), none when it is free.
 */
export type DeskKeyChange = { refused: 'browser' } | { refused: null; takesFrom: string[] };

export function deskKeyChange(actionId: string, combo: DeskCombo): DeskKeyChange {
  if (isBrowserKeptCombo(combo)) return { refused: 'browser' };
  return { refused: null, takesFrom: comboConflicts(bindings, actionId, combo) };
}

/** Give the combo to the action; the keys it takes it from are left without one. */
export function applyDeskKeyChange(actionId: string, combo: DeskCombo, takesFrom: readonly string[]): void {
  setDeskBindings({ [actionId]: comboToPreset(combo), ...Object.fromEntries(takesFrom.map((id) => [id, []])) });
}

export interface DeskBindingRow extends Record<string, unknown> {
  id: string;
  action: string;
  keys: string;
  level: DeskKeyLevel;
  source: DeskBindingSource;
  note: string;
}

export function deskBindingRows(): DeskBindingRow[] {
  void deskKeymapRevision.value;
  const { label, keyNote, extraBindings } = deskHost();
  return Object.keys(bindings)
    .map((id) => ({
      id,
      action: label(id),
      keys: formatCombo(deskComboFor(id)),
      level: keyLevel(id),
      source: bindingSource(id, overrides, extraBindings),
      note: keyNote?.(id) ?? '',
    }))
    .sort((a, b) => a.action.localeCompare(b.action));
}
