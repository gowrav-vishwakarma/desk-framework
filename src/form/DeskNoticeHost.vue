<template>
  <DeskDialog v-if="notice" name="notice" :open="true" front initial-focus="notice-ok" @update:open="!$event && dismissDeskNotice()" @accept="dismissDeskNotice()" :says="says">
    <h3>{{ notice.title }}</h3>
    <p>{{ notice.message }}</p>
    <ul v-if="notice.details?.length" class="desk-confirm-details">
      <li v-for="line in notice.details" :key="line">{{ line }}</li>
    </ul>
    <button type="button" data-desk-field="notice-ok" data-form-save-btn :class="deskActionClass({})" @click="dismissDeskNotice()">
      {{ notice.okLabel ?? 'OK' }}
    </button>
  </DeskDialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { deskActionClass } from '../grid/actionClass';
import DeskDialog from './DeskDialog.vue';
import type { DeskDialogSays } from './dialogSays';
import { deskNotices, dismissDeskNotice } from './notice';

/** The system notices every host shows (`showDeskNotice`), one at a time, above pages and dialogs. Mount it once. */
const notice = computed(() => deskNotices.value[0] ?? null);
/** For a reader: the notice's words; OK only dismisses it. */
const says = (): DeskDialogSays => ({ message: notice.value?.message ?? '', details: notice.value?.details ?? [] });
</script>
