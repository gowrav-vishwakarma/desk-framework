<template>
  <DeskDialog name="leave" front :open="deskLeaveAsked" initial-focus="leave-keep" :says="says" @close="answerDeskLeave(false)">
    <h3>Unsaved changes</h3>
    <p>{{ message }}</p>
    <button type="button" data-desk-field="leave-keep" @click="answerDeskLeave(false)">Keep editing</button>
    <button v-if="deskLeaveSave" type="button" data-desk-field="leave-save" @click="saveAndLeave">Save</button>
    <button type="button" data-desk-field="leave-lose" @click="answerDeskLeave(true)">Lose changes</button>
  </DeskDialog>
</template>

<script setup lang="ts">
import DeskDialog from './DeskDialog.vue';
import { computed } from 'vue';
import type { DeskDialogSays } from './dialogSays';
import { answerDeskLeave, deskLeaveAsked, deskLeaveSave, deskLeaveWhat, saveAndLeave } from './leaveGuard';

const message = computed(() =>
  deskLeaveSave.value
    ? `${deskLeaveWhat.value} has changes that are not saved. Save them now, keep editing, or lose them.`
    : `${deskLeaveWhat.value} has changes that are not saved. Keep editing, then save with Ctrl+S or the Save button.`,
);
/** For a reader: the same words; Save commits (an agent keeps editing or tells the user). */
const says = (): DeskDialogSays => ({ message: message.value, commits: ['leave-save'] });

/** The one question every host asks before dirty work is dropped. It saves only when the asker offered a save. */
</script>
