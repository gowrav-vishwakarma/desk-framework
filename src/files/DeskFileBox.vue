<template>
  <div
    :id="fieldId"
    class="desk-file-box"
    :class="{ 'is-readonly': readonly, 'is-over': over, 'is-empty': files.length === 0, 'is-gallery': layout === 'gallery' }"
    tabindex="0"
    role="group"
    :data-desk-field="fieldId"
    v-bind="{ ...(label ? { 'aria-label': label } : {}), ...(initial ? { 'data-desk-initial': '' } : {}) }"
    @keydown="onKey"
    @paste="onPaste"
    @dragover.prevent="over = !readonly"
    @dragleave="over = false"
    @drop.prevent="onDrop"
  >
    <button
      v-for="(file, at) in files"
      :key="file.path"
      type="button"
      tabindex="-1"
      class="desk-file-box-item"
      :class="{ 'is-current': at === selected }"
      :data-desk-action="`${fieldId}-file-${at}`"
      @mousedown.prevent
      @click="selected = at"
      @dblclick="view(at)"
    >
      <DeskFileThumb :file="file" />
      <span class="desk-file-box-name">{{ deskFileName(file) }}</span>
      <span v-if="at === 0 && firstLabel && files.length > 0" class="desk-file-box-first">{{ firstLabel }}</span>
    </button>
    <span v-for="item in uploads.pending.value" :key="`up-${item.id}`" class="desk-file-box-item is-uploading">
      <span class="desk-file-box-bar" :style="{ width: `${Math.round(item.progress * 100)}%` }" />
      <span class="desk-file-box-name">{{ item.name }}</span>
    </span>
    <button
      v-if="!readonly && canAdd"
      type="button"
      tabindex="-1"
      class="desk-file-box-add"
      :data-desk-action="`${fieldId}-file-add`"
      :title="`${pickKey} picks a file; or paste or drop one here`"
      @mousedown.prevent
      @click="pick"
    >
      {{ files.length === 0 ? placeholder || 'Choose file…' : '+ Add' }}
    </button>
    <span v-else-if="readonly && files.length === 0" class="desk-file-box-none">{{ placeholder }}</span>
    <span v-for="refusal in uploads.refusals.value" :key="refusal" class="desk-file-box-refusal" role="alert">{{ refusal }}</span>
    <DeskFileViewer v-if="viewing" v-model:open="viewing" v-model:index="selected" :files="files" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { claimDeskKey } from '../focus/useDeskFocus';
import { deskActionsFor, deskKeyLabel } from '../keys/deskKeymap';
import { keyInputOf, toCombo } from '../keys/combo';
import DeskFileThumb from './DeskFileThumb.vue';
import DeskFileViewer from './DeskFileViewer.vue';
import { deskFilesFromClipboard, deskFilesFromDrop, pickDeskFiles } from './filePicker';
import { deskFileName, deskFilesOf, deskFileValue, type DeskFile, type DeskFileRules, type DeskFileValue } from './fileValue';
import { useDeskFileUploads } from './useDeskFileUploads';

/**
 * A file field: the files it holds as thumbnails, uploaded the moment they are picked, pasted or dropped.
 *
 * Keys (Keys dialog): `grid-cell-dialog` (Ctrl+Enter) picks a file, `file-view` (Space) opens the current one in
 * the viewer (or picks when there is none), `file-remove` (Delete) takes it out, Left / Right choose among several.
 * Enter and Tab move to the next field as on every desk field. The value is a stored file (`{ path, … }`) or null,
 * or the list on a several-file field; what the page sends is the paths.
 *
 * `layout: 'gallery'` shows large tiles (a product's images); `reorder` lets `file-move-back` / `file-move-on`
 * (Alt+Left / Alt+Right) move the current file, and `firstLabel` marks the first one (the cover, the main file).
 */
const model = defineModel<DeskFileValue>({ required: true });
const props = withDefaults(
  defineProps<{
    fieldId: string;
    label?: string;
    multiple?: boolean;
    accept?: string;
    /** Largest file in bytes. */
    maxSize?: number;
    maxFiles?: number;
    readonly?: boolean;
    initial?: boolean;
    placeholder?: string;
    layout?: 'row' | 'gallery';
    /** The files' order matters (a several-file field): Alt+Left / Alt+Right move the current one. */
    reorder?: boolean;
    /** Shown on the first file (`Cover`), whose place the order decides. */
    firstLabel?: string;
  }>(),
  { label: '', multiple: false, readonly: false, initial: false, placeholder: '', layout: 'row', reorder: false, firstLabel: '' },
);
const emit = defineEmits<{ advance: [via: 'enter' | 'tab']; back: []; busy: [boolean] }>();

const uploads = useDeskFileUploads();
const files = computed(() => deskFilesOf(model.value));
const selected = ref(0);
const viewing = ref(false);
const over = ref(false);
const pickKey = computed(() => deskKeyLabel('grid-cell-dialog'));
const rules = computed<DeskFileRules>(() => ({
  ...(props.accept ? { accept: props.accept } : {}),
  ...(props.maxSize !== undefined ? { maxSize: props.maxSize } : {}),
  maxFiles: props.multiple ? props.maxFiles ?? Number.POSITIVE_INFINITY : 1,
}));
/** A one-file field takes a new file in place of the old; a several-file field stops at its most. */
const canAdd = computed(() => !props.multiple || files.value.length < (props.maxFiles ?? Number.POSITIVE_INFINITY));

watch(files, (list) => {
  if (selected.value >= list.length) selected.value = Math.max(0, list.length - 1);
});
watch(uploads.busy, (busy) => emit('busy', busy));

async function take(picked: readonly File[]): Promise<void> {
  if (props.readonly || picked.length === 0) return;
  const kept = props.multiple ? files.value.length : 0;
  const chosen = props.multiple ? picked : picked.slice(0, 1);
  const stored = await uploads.upload(chosen, rules.value, kept);
  if (stored.length === 0) return;
  const next: DeskFile[] = props.multiple ? [...deskFilesOf(model.value), ...stored] : stored;
  model.value = deskFileValue(next, props.multiple);
  selected.value = next.length - 1;
}

function pick(): void {
  if (props.readonly) return;
  void pickDeskFiles({ multiple: props.multiple, ...(props.accept ? { accept: props.accept } : {}) }).then(take);
}

function view(at = selected.value): void {
  if (!files.value[at]) return;
  selected.value = at;
  viewing.value = true;
}

function remove(at = selected.value): void {
  if (props.readonly || !files.value[at]) return;
  const next = files.value.filter((_, index) => index !== at);
  model.value = deskFileValue(next, props.multiple);
}

/** Moves the current file one place back (-1) or on (1); the selection follows it. */
function move(by: -1 | 1, at = selected.value): void {
  const to = at + by;
  if (props.readonly || !props.reorder || !files.value[at] || !files.value[to]) return;
  const next = [...files.value];
  [next[at], next[to]] = [next[to]!, next[at]!];
  model.value = deskFileValue(next, props.multiple);
  selected.value = to;
}

function onKey(event: KeyboardEvent): void {
  if (event.target !== event.currentTarget) return;
  const combo = toCombo(keyInputOf(event));
  const actions = combo ? deskActionsFor(combo) : [];
  const claim = () => {
    claimDeskKey(event);
    event.preventDefault();
  };
  if (actions.includes('grid-cell-dialog')) {
    claim();
    pick();
  } else if (actions.includes('file-view')) {
    claim();
    if (files.value.length > 0) view();
    else pick();
  } else if (actions.includes('file-remove') && files.value.length > 0 && !props.readonly) {
    claim();
    remove();
  } else if ((actions.includes('file-move-back') || actions.includes('file-move-on')) && props.reorder && !props.readonly && files.value.length > 1) {
    claim();
    move(actions.includes('file-move-back') ? -1 : 1);
  } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && files.value.length > 1 && !event.ctrlKey && !event.altKey) {
    claim();
    const by = event.key === 'ArrowLeft' ? -1 : 1;
    selected.value = Math.min(files.value.length - 1, Math.max(0, selected.value + by));
  } else if (event.key === 'Enter' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
    claim();
    emit('advance', 'enter');
  } else if (event.key === 'Tab' && !event.ctrlKey && !event.altKey) {
    claim();
    if (event.shiftKey) emit('back');
    else emit('advance', 'tab');
  }
}

function onPaste(event: ClipboardEvent): void {
  const pasted = deskFilesFromClipboard(event);
  if (pasted.length === 0) return;
  event.preventDefault();
  void take(pasted);
}

function onDrop(event: DragEvent): void {
  over.value = false;
  void take(deskFilesFromDrop(event));
}

defineExpose({ pick, view, remove, take, move });
</script>
