<template>
  <details class="desk-grid-studio-section">
    <summary>Two values<span class="hint"> · Yes / No, true / false, any pair</span></summary>
    <div class="desk-grid-studio-section-body">
      <p class="hint">The values that count as positive; anything else shows as the other side, a blank stays blank. Writes the field's rules, which stay editable below.</p>
      <label class="desk-designer-style">
        <span>Positive</span>
        <input v-model="positives" type="text" spellcheck="false" autocomplete="off" placeholder="Yes, true, active" data-desk-field="grid-layout-two-values" />
      </label>
      <DesignerSelect label="Show as" field-id="grid-layout-two-values-look" :value="look" :choices="DESK_TWO_VALUE_LOOKS" @change="onLook" />
      <button type="button" data-desk-field="grid-layout-two-values-apply" :disabled="!twoValueList(positives).length" @click="apply">Apply</button>
    </div>
  </details>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import DesignerSelect from '../../formLayout/designer/DesignerSelect.vue';
import type { DeskStyleRule } from './types';
import { DESK_TWO_VALUE_LOOKS, twoValueList, twoValueRules, type DeskTwoValueLook } from './twoValues';

const props = defineProps<{
  /** The field being styled; a new field starts the positive list afresh. */
  fieldKey: string;
  /** A Yes / No field reads its true value as Yes. */
  boolean: boolean;
}>();
const emit = defineEmits<{ 'update:rules': [rules: DeskStyleRule[]] }>();

const positives = ref(props.boolean ? 'Yes' : '');
const look = ref<DeskTwoValueLook>('tick-only');
watch(
  () => props.fieldKey,
  () => {
    positives.value = props.boolean ? 'Yes' : '';
  },
);

function onLook(value: string): void {
  const found = DESK_TWO_VALUE_LOOKS.find((choice) => choice.value === value);
  if (found) look.value = found.value;
}

function apply(): void {
  emit('update:rules', twoValueRules(look.value, twoValueList(positives.value)));
}
</script>
