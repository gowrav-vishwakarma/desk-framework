<template>
  <span class="desk-file-thumb" :class="`is-${kind}`" :title="title">
    <img v-if="kind === 'image' && url && !failed" :src="url" alt="" loading="lazy" draggable="false" @error="failed = true" />
    <span v-else class="desk-file-thumb-badge" aria-hidden="true">{{ badge }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { deskFileUrl } from './fileHost';
import { deskFileKind, deskFileName, deskFileSize, type DeskFile } from './fileValue';

/** One file's small face: the picture itself for an image, a PDF or file badge otherwise. */
const props = defineProps<{ file: DeskFile }>();

const url = ref('');
const failed = ref(false);
const kind = computed(() => deskFileKind(props.file));
const badge = computed(() => {
  if (kind.value === 'pdf') return 'PDF';
  const ext = deskFileName(props.file).split('.').pop() ?? '';
  return ext && ext.length <= 4 ? ext.toUpperCase() : 'FILE';
});
const title = computed(() => [deskFileName(props.file), deskFileSize(props.file.size)].filter(Boolean).join(' · '));

watch(
  () => props.file.path,
  async () => {
    url.value = '';
    failed.value = false;
    if (kind.value !== 'image') return;
    const file = props.file;
    try {
      const link = await deskFileUrl(file);
      if (props.file === file) url.value = link;
    } catch {
      failed.value = true;
    }
  },
  { immediate: true },
);
</script>
