<template>
  <span class="desk-file-preview" :class="{ 'is-empty': files.length === 0 }">
    <span v-if="files.length === 0" class="desk-file-preview-empty">{{ empty }}</span>
    <button
      v-for="(file, at) in files"
      :key="file.path"
      type="button"
      class="desk-file-preview-item"
      :data-desk-field="`${fieldId}-file-${at}`"
      :tabindex="zoom === 'none' ? -1 : 0"
      :disabled="zoom === 'none'"
      @click="show(at)"
    >
      <DeskFileThumb :file="file" />
      <span v-if="names" class="desk-file-preview-name">{{ deskFileName(file) }}</span>
    </button>
    <DeskFileViewer v-if="zoom === 'dialog' && viewing" v-model:open="viewing" v-model:index="at" :files="files" />
  </span>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import DeskFileThumb from './DeskFileThumb.vue';
import DeskFileViewer from './DeskFileViewer.vue';
import { deskFileUrl } from './fileHost';
import { deskFileName, deskFilesOf } from './fileValue';

/**
 * Stored files shown read-only as thumbnails (a view page, a list cell, a locked form). A click or Enter on one
 * opens it: in the viewer over the page (`dialog`, the default), in a new browser tab (`tab`), or not at all (`none`).
 */
const props = withDefaults(
  defineProps<{
    /** A stored value: a path, a file, or a list of either. */
    value: unknown;
    fieldId: string;
    zoom?: 'dialog' | 'tab' | 'none';
    /** Show each file's name beside its thumbnail. */
    names?: boolean;
    /** Shown when there is no file. */
    empty?: string;
  }>(),
  { zoom: 'dialog', names: false, empty: '' },
);

const files = computed(() => deskFilesOf(props.value));
const viewing = ref(false);
const at = ref(0);

async function show(index: number): Promise<void> {
  const file = files.value[index];
  if (!file || props.zoom === 'none') return;
  if (props.zoom === 'tab') {
    // A blank tab first, while the click still counts as the person's, then the link once it is known.
    const tab = window.open('', '_blank');
    const link = await deskFileUrl(file);
    if (tab) tab.location.href = link;
    return;
  }
  at.value = index;
  viewing.value = true;
}

defineExpose({ show });
</script>
