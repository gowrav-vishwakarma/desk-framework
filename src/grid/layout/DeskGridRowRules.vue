<template>
  <details class="desk-grid-studio-section" :open="rules.length > 0">
    <summary>Row rules<span class="hint"> · {{ rules.length }}/{{ DESK_ROW_RULES_MAX }}</span></summary>
    <div class="desk-grid-studio-section-body">
      <p class="hint">The first matching rule tints the whole row. Dates count in days: <code>dueDate &lt; today</code>, <code>today - billDate &gt; 45</code>. Checked as data, never run as code.</p>
      <div v-for="(rule, index) in rules" :key="index" class="desk-grid-designer-rule">
        <label class="desk-designer-style">
          <span>When</span>
          <span class="desk-rule-expr">
            <input
              type="text"
              spellcheck="false"
              autocomplete="off"
              placeholder='accountType = "systemDefine"'
              :data-desk-field="`grid-layout-row-rule-when-${index}`"
              :value="rule.when"
              @input="patch(index, { when: ($event.target as HTMLInputElement).value.slice(0, 240) })"
            />
            <DesignerSelect bare button-label="Field" label="Insert field" :field-id="`grid-layout-row-rule-insert-${index}`" value="" :choices="fieldChoices" @change="insertField(index, $event)" />
          </span>
        </label>
        <p v-if="problem(rule)" class="desk-designer-note">{{ problem(rule) }}</p>
        <div class="desk-grid-studio-pair">
          <DesignerSelect label="Row colour" :field-id="`grid-layout-row-rule-tint-${index}`" :value="colourChoice(rule)" :choices="TINT_CHOICES" @change="onColour(index, $event)" />
          <label v-if="colourChoice(rule) === 'custom'" class="desk-designer-style">
            <span>Colour</span>
            <input type="color" :data-desk-field="`grid-layout-row-rule-color-${index}`" :value="rule.color ?? DEFAULT_CUSTOM" @input="patch(index, { color: ($event.target as HTMLInputElement).value })" />
          </label>
        </div>
        <p v-if="colourChoice(rule) === 'custom'" class="hint">Your own colour stays the same in every theme; named colours follow the theme.</p>
        <div class="desk-grid-studio-filter-head">
          <label class="desk-grid-designer-checks"><input type="checkbox" :checked="rule.muted === true" @change="patch(index, { muted: checked($event) })" /> Quiet text</label>
          <label class="desk-grid-designer-checks"><input type="checkbox" :checked="rule.strike === true" @change="patch(index, { strike: checked($event) })" /> Struck</label>
          <label class="desk-grid-designer-checks"><input type="checkbox" :checked="rule.bold === true" @change="patch(index, { bold: checked($event) })" /> Bold</label>
          <button type="button" class="desk-grid-studio-icon" title="Remove row rule" @click="remove(index)">×</button>
        </div>
      </div>
      <button v-if="rules.length < DESK_ROW_RULES_MAX" type="button" data-desk-field="grid-layout-add-row-rule" @click="add">+ Row rule</button>
    </div>
  </details>
</template>

<script setup lang="ts">
/** The designer's row rules: a whole-row tint, quiet text, strike or bold by a condition. */
import { computed } from 'vue';
import DesignerSelect from '../../formLayout/designer/DesignerSelect.vue';
import { parseRule } from './ruleExpr';
import { catalogField, ruleFieldKeys } from './compile';
import { DESK_ROW_RULES_MAX, type DeskFieldCatalog, type DeskRowRule, type DeskRowTint } from './types';

const props = defineProps<{ rules: readonly DeskRowRule[]; catalog: DeskFieldCatalog }>();
const emit = defineEmits<{ 'update:rules': [rules: DeskRowRule[]] }>();

const TINT_CHOICES: { value: '' | 'custom' | DeskRowTint; label: string }[] = [
  { value: '', label: 'None' },
  { value: 'light-grey', label: 'Light grey' },
  { value: 'grey', label: 'Grey' },
  { value: 'red', label: 'Red' },
  { value: 'amber', label: 'Amber' },
  { value: 'green', label: 'Green' },
  { value: 'blue', label: 'Blue' },
  { value: 'custom', label: 'Custom…' },
];
const DEFAULT_CUSTOM = '#eef2ff';

const allowed = computed(() => ruleFieldKeys(props.catalog));
const fieldChoices = computed(() => [
  { value: 'today', label: 'Today (days)' },
  ...allowed.value.map((key) => ({ value: key, label: catalogField(props.catalog, key)?.label ?? key })),
]);

function colourChoice(rule: DeskRowRule): string {
  if (rule.tint) return rule.tint;
  return rule.color ? 'custom' : '';
}

/** A named tint or your own colour, never both. */
function onColour(index: number, value: string): void {
  if (value === 'custom') {
    patch(index, { tint: undefined, color: props.rules[index]?.color ?? DEFAULT_CUSTOM });
    return;
  }
  const tint = TINT_CHOICES.find((choice) => choice.value === value)?.value;
  patch(index, { tint: tint && tint !== 'custom' ? tint : undefined, color: undefined });
}

function checked(event: Event): boolean {
  return (event.target as HTMLInputElement).checked;
}

function problem(rule: DeskRowRule): string {
  return parseRule(rule.when, allowed.value).error;
}

/** A new array every time: compiled rules are cached by array. */
function patch(index: number, change: { [K in keyof DeskRowRule]?: DeskRowRule[K] | undefined }): void {
  emit(
    'update:rules',
    props.rules.map((rule, at) => {
      if (at !== index) return rule;
      const next = { ...rule, ...change } as DeskRowRule;
      for (const key of ['tint', 'color', 'muted', 'strike', 'bold'] as const) if (!next[key]) delete next[key];
      return next;
    }),
  );
}

function insertField(index: number, key: string): void {
  const rule = props.rules[index];
  if (!rule || !key) return;
  const lead = rule.when && !/\s$/.test(rule.when) ? ' ' : '';
  patch(index, { when: `${rule.when}${lead}${key}`.slice(0, 240) });
}

function add(): void {
  if (props.rules.length >= DESK_ROW_RULES_MAX) return;
  const first = allowed.value[0] ?? 'id';
  emit('update:rules', [...props.rules, { when: `${first} is empty`, tint: 'grey' }]);
}

function remove(index: number): void {
  emit('update:rules', props.rules.filter((_, at) => at !== index));
}
</script>
