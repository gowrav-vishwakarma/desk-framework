<template>
  <DeskDialog v-model:open="open" panel-class="is-wide" initial-focus="keys-grid" :keys="dialogKeys">
    <h3>Keyboard shortcuts</h3>
    <DeskField v-model="presetValue" field-id="keys-preset" label="Preset" kind="select" :options="presetOptions" />
    <DeskField v-model="previewValue" field-id="keys-preview" label="Jump preview" kind="select" :options="YES_NO" />
    <DeskGrid
      ref="grid"
      v-model:rows="rows"
      field-id="keys-grid"
      mode="list"
      show-filter
      :columns="columns"
      hint="Enter changes keys · Del clears · type to search"
      class="keys-grid"
      @open="startCapture"
      @filter="onFilter"
    />
    <div
      v-if="capturing"
      ref="captureBox"
      class="capture"
      tabindex="0"
      @keydown.prevent.stop="onCapture"
      @blur="stopCapture"
    >
      Press the new keys for {{ capturing.action }}. Esc cancels.
    </div>
    <p v-if="warning" class="warning">{{ warning }}</p>
    <div class="buttons">
      <button type="button" @click="startCurrent">Change</button>
      <button type="button" data-desk-field="keys-clear" @click="clearCurrent">Clear</button>
      <button type="button" @click="reset">Reset to preset</button>
      <button type="button" data-desk-field="keys-close" @click="open = false">Close</button>
    </div>
  </DeskDialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { deskHost } from '../host';
import DeskDialog from '../form/DeskDialog.vue';
import DeskField from '../form/DeskField.vue';
import { YES_NO } from '../form/yesNo';
import DeskGrid from '../grid/DeskGrid.vue';
import type { DeskColumn, DeskGridApi, DeskGridRow } from '../grid/types';
import { askDeskConfirm } from '../form/confirm';
import { formatCombo, keyInputOf, toCombo } from './combo';
import { jumpModifier } from '../focus/jump';
import {
  applyDeskKeyChange,
  deskBindingRows,
  deskKeyChange,
  deskJumpPreview,
  deskPresetId,
  resetDeskBindings,
  setDeskJumpPreview,
  setDeskBinding,
  setDeskPreset,
  type DeskBindingRow,
} from './deskKeymap';

const open = defineModel<boolean>('open', { required: true });
const grid = ref<DeskGridApi | null>(null);
const captureBox = ref<HTMLElement | null>(null);
const capturing = ref<DeskBindingRow | null>(null);
const warning = ref('');
const search = ref<Record<string, string>>({});

const presetOptions = computed(() =>
  deskHost().presetLabels.map((preset) => ({ label: preset.label, value: preset.id })),
);
const presetValue = computed<string | number | null>({
  get: () => deskPresetId(),
  set: (value) => {
    if (typeof value === 'string') void setDeskPreset(value);
  },
});
const previewValue = computed<string | number | null>({
  get: () => (deskJumpPreview() ? 'Yes' : 'No'),
  set: (value) => setDeskJumpPreview(value === 'Yes'),
});

const SOURCE_LABELS = { preset: 'Preset', custom: 'Custom', desk: 'Desk' } as const;
const LEVEL_LABELS = { field: 'In a field', page: 'On the page', global: 'Everywhere' } as const;
const columns: DeskColumn[] = [
  { id: 'action', header: 'Action', width: 330 },
  { id: 'keys', header: 'Keys', width: 140 },
  { id: 'level', header: 'Where', width: 110, format: (value) => LEVEL_LABELS[value as DeskBindingRow['level']] ?? '' },
  { id: 'source', header: 'Source', width: 80, format: (value) => SOURCE_LABELS[value as DeskBindingRow['source']] ?? '' },
  { id: 'note', header: 'Note', width: 130 },
];

const rows = computed<DeskGridRow[]>({
  get: () => {
    const needles = Object.entries(search.value).filter(([, text]) => text.trim() !== '');
    return deskBindingRows().filter((row) =>
      needles.every(([id, text]) => {
        const value = row[id];
        return typeof value === 'string' && value.toLowerCase().includes(text.trim().toLowerCase());
      }),
    );
  },
  set: () => undefined,
});

const dialogKeys = { 'action-delete': clearCurrent };

function asBinding(row: DeskGridRow | null | undefined): DeskBindingRow | null {
  if (!row || typeof row.id !== 'string') return null;
  return row as DeskBindingRow;
}

function onFilter(next: Record<string, string>): void {
  search.value = next;
}

function startCapture(row: DeskGridRow): void {
  const binding = asBinding(row);
  if (!binding) return;
  warning.value = '';
  capturing.value = binding;
  void nextTick(() => captureBox.value?.focus());
}

function startCurrent(): void {
  const row = grid.value?.currentRow();
  if (row) startCapture(row);
}

function stopCapture(): void {
  if (!capturing.value) return;
  capturing.value = null;
  void nextTick(() => grid.value?.focusGrid());
}

function onCapture(event: KeyboardEvent): void {
  const target = capturing.value;
  const combo = toCombo(keyInputOf(event));
  if (!target || !combo) return;
  stopCapture();
  if (combo === 'escape') return;
  void assign(target, combo);
}

/**
 * Give the combo to the action (`deskKeyChange`): one the browser keeps is refused; one held by a key it may not share
 * with moves here only after the user agrees, that key left without one.
 */
async function assign(target: DeskBindingRow, combo: string): Promise<void> {
  const keys = formatCombo(combo);
  const change = deskKeyChange(target.id, combo);
  if (change.refused) {
    warning.value = `${keys} belongs to the browser: it never reaches the desk. Choose other keys.`;
    return;
  }
  if (change.takesFrom.length) {
    const names = change.takesFrom.map((id) => deskHost().label(id)).join(', ');
    const move = await askDeskConfirm({
      title: 'Keys already in use',
      message: `${keys} is the key of ${names}. Give it to ${target.action} instead?`,
      details: [`${names} will have no key until you give it one.`],
      okLabel: 'Move the key',
    });
    if (!move) return;
  }
  applyDeskKeyChange(target.id, combo, change.takesFrom);
  warning.value =
    target.id === 'desk-jump' && !jumpModifier(combo)
      ? `${keys} jumps; the outline while holding the key shows only for a Ctrl (Cmd) jump key.`
      : '';
}

function clearCurrent(): void {
  const binding = asBinding(grid.value?.currentRow());
  if (!binding) return;
  setDeskBinding(binding.id, []);
  warning.value = '';
}

function reset(): void {
  resetDeskBindings();
  warning.value = '';
}
</script>

<style scoped>
.capture {
  margin-top: 6px;
  padding: 6px 8px;
  border: 1px dashed var(--desk-cursor, rgb(108, 143, 108));
  outline: none;
}
.keys-grid {
  height: min(60vh, 520px);
}
.warning {
  color: darkorange;
  font-size: 0.88rem;
  margin: 4px 0;
}
.buttons {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}
</style>
