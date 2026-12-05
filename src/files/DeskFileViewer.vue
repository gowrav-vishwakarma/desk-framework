<template>
  <DeskDialog v-model:open="open" panel-class="is-full desk-file-viewer" name="file-viewer" disable-spatial-move>
    <div class="desk-file-viewer-bar">
      <span class="desk-file-viewer-name">{{ current ? deskFileName(current) : '' }}</span>
      <span v-if="files.length > 1" class="desk-file-viewer-count">{{ index + 1 }} / {{ files.length }}</span>
      <span class="desk-file-viewer-tools">
        <template v-if="kind === 'image'">
          <button type="button" data-desk-action="file-viewer-zoom-out" title="Zoom out (-)" @click="zoomBy(1 / STEP)">−</button>
          <button type="button" data-desk-action="file-viewer-fit" title="Fit (0)" @click="fit">{{ Math.round(scale * 100) }}%</button>
          <button type="button" data-desk-action="file-viewer-zoom-in" title="Zoom in (+)" @click="zoomBy(STEP)">+</button>
        </template>
        <button type="button" data-desk-action="file-viewer-download" title="Download (D)" :disabled="!url" @click="download">Download</button>
        <button type="button" data-desk-action="file-viewer-close" title="Close (Esc)" @click="open = false">Close</button>
      </span>
    </div>
    <div
      ref="stage"
      class="desk-file-viewer-stage"
      tabindex="0"
      data-desk-initial
      data-desk-field="file-viewer-stage"
      @keydown="onKey"
      @wheel.prevent="onWheel"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <span v-if="failed" class="desk-file-viewer-note">This file could not be opened.</span>
      <span v-else-if="!url" class="desk-file-viewer-note">Opening…</span>
      <img
        v-else-if="kind === 'image'"
        :src="url"
        :alt="current ? deskFileName(current) : ''"
        class="desk-file-viewer-image"
        :style="{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }"
        draggable="false"
        @error="failed = true"
      />
      <iframe v-else-if="kind === 'pdf'" :src="url" class="desk-file-viewer-pdf" :title="current ? deskFileName(current) : ''" />
      <span v-else class="desk-file-viewer-note">
        No preview for this kind of file. <a :href="url" target="_blank" rel="noopener">Open {{ current ? deskFileName(current) : '' }}</a>
      </span>
      <button v-if="files.length > 1" type="button" class="desk-file-viewer-step is-prev" data-desk-action="file-viewer-prev" title="Previous (Left)" @click="step(-1)">‹</button>
      <button v-if="files.length > 1" type="button" class="desk-file-viewer-step is-next" data-desk-action="file-viewer-next" title="Next (Right)" @click="step(1)">›</button>
    </div>
  </DeskDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import DeskDialog from '../form/DeskDialog.vue';
import { claimDeskKey } from '../focus/useDeskFocus';
import { deskFileUrl } from './fileHost';
import { deskFileKind, deskFileName, type DeskFile } from './fileValue';

/**
 * Shows stored files one at a time over the page: an image zooms (+ / - / wheel, 0 fits) and pans (drag), a PDF
 * opens in the browser's own reader, anything else offers a link. Left / Right step through several files, D
 * downloads, Esc closes.
 */
const open = defineModel<boolean>('open', { required: true });
const index = defineModel<number>('index', { default: 0 });
const props = defineProps<{ files: readonly DeskFile[] }>();

const STEP = 1.25;
const MIN = 0.1;
const MAX = 8;
const stage = ref<HTMLElement | null>(null);
const url = ref('');
const failed = ref(false);
const scale = ref(1);
const pan = ref({ x: 0, y: 0 });
let drag: { x: number; y: number; from: { x: number; y: number } } | null = null;

const current = computed<DeskFile | undefined>(() => props.files[index.value]);
const kind = computed(() => (current.value ? deskFileKind(current.value) : 'other'));

function fit(): void {
  scale.value = 1;
  pan.value = { x: 0, y: 0 };
}

watch(
  [open, current],
  async ([isOpen, file]) => {
    fit();
    failed.value = false;
    url.value = '';
    if (!isOpen || !file) return;
    try {
      const link = await deskFileUrl(file);
      if (current.value === file) url.value = link;
    } catch {
      if (current.value === file) failed.value = true;
    }
  },
  { immediate: true },
);

function zoomBy(factor: number): void {
  scale.value = Math.min(MAX, Math.max(MIN, scale.value * factor));
}

function step(by: number): void {
  const count = props.files.length;
  if (count > 1) index.value = (index.value + by + count) % count;
}

function download(): void {
  if (!url.value || !current.value) return;
  const link = document.createElement('a');
  link.href = url.value;
  link.download = deskFileName(current.value);
  link.target = '_blank';
  link.rel = 'noopener';
  link.click();
}

function onKey(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const actions: Record<string, () => void> = {
    '+': () => zoomBy(STEP),
    '=': () => zoomBy(STEP),
    '-': () => zoomBy(1 / STEP),
    _: () => zoomBy(1 / STEP),
    '0': fit,
    ArrowLeft: () => step(-1),
    ArrowRight: () => step(1),
    d: download,
    D: download,
  };
  const run = actions[event.key];
  if (!run || (kind.value !== 'image' && ['+', '=', '-', '_', '0'].includes(event.key))) return;
  claimDeskKey(event);
  event.preventDefault();
  run();
}

function onWheel(event: WheelEvent): void {
  if (kind.value === 'image') zoomBy(event.deltaY < 0 ? STEP : 1 / STEP);
}

function onPointerDown(event: PointerEvent): void {
  if (kind.value !== 'image' || event.button !== 0 || !(event.target instanceof HTMLImageElement)) return;
  drag = { x: event.clientX, y: event.clientY, from: { ...pan.value } };
  stage.value?.setPointerCapture?.(event.pointerId);
}

function onPointerMove(event: PointerEvent): void {
  if (!drag) return;
  pan.value = { x: drag.from.x + event.clientX - drag.x, y: drag.from.y + event.clientY - drag.y };
}

function onPointerUp(): void {
  drag = null;
}
</script>
