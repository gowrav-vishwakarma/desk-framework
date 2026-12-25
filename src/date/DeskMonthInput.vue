<template>
  <div class="desk-date" :class="{ 'is-grid': variant === 'grid', 'is-invalid': invalid }">
    <input
      ref="box"
      :class="{ 'input-box': variant === 'grid' }"
      :value="focused ? draft : face"
      v-bind="{
        ...(fieldId ? { id: fieldId, 'data-desk-field': fieldId } : {}),
        ...(initial ? { 'data-desk-initial': '' } : {}),
        ...(readonly ? { readonly: true } : {}),
        ...(placeholder ? { placeholder } : {}),
        ...(title ? { title } : {}),
      }"
      @focus="onFocus"
      @blur="onBlur"
      @input="onInput"
      @keydown="onKey"
    />
    <DeskMark v-if="!readonly && variant !== 'grid'" kind="date" :field="fieldId" @press="toggleCalendar" />
    <Teleport to="body">
      <div v-if="open" ref="pop" class="desk-calendar-pop" :style="popStyle">
        <DeskCalendar pick="month" :view="view" :selected="highlighted" :today="today" :min="min" :max="max" @pick="onPick" @shift="browse += $event" />
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { claimDeskKey, isDeskNavKey } from '../focus/useDeskFocus';
import { placePopup } from '../menu/placePopup';
import DeskMark from '../form/DeskMark.vue';
import { useOpenEditor } from '../form/openEditors';
import DeskCalendar from './DeskCalendar.vue';
import { useDatePrefs } from './datePrefs';
import { formatDeskMonth, parseDeskMonth, shiftMonth, splitIso, todayIso, type DeskDateParts } from './deskDate';

/**
 * A month and year (a batch's manufacturing or expiry month), stored as the 1st of the month (`2027-03-01`), shown as
 * `Mar 2027`. Typed as `parseDeskMonth` reads it (`03/2027`, `mar 27`, `0327` …), or picked on the month calendar:
 * F4 or Alt+Down opens it (on focus too when the date preference says so); while it is open and nothing is typed,
 * Left / Right move a month, Up / Down three months (a row), PageUp / PageDown a year; Enter keeps the month shown.
 */
const model = defineModel<string | null>({ required: true });
const props = withDefaults(defineProps<{
  fieldId?: string;
  variant?: 'field' | 'grid';
  /** This field takes focus when its page or dialog opens. */
  initial?: boolean;
  readonly?: boolean;
  placeholder?: string;
  title?: string;
  /** When false, a typed seed stays and the caret sits at the end. */
  selectAll?: boolean;
  /** Open with the calendar shown (the settings row's calendar mark). */
  calendar?: boolean;
  /** First and last day the calendar offers (ISO, inclusive). A typed month is the page's check. */
  min?: string | undefined;
  max?: string | undefined;
}>(), { variant: 'field', selectAll: true });

const emit = defineEmits<{
  advance: [via: 'enter' | 'tab'];
  back: [via: 'enter' | 'tab'];
  cancel: [];
}>();

/** Keys that move the shown month while the calendar is open: a month, a row of three, a year. */
const MONTH_STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3, PageUp: -12, PageDown: 12 };

const { prefs } = useDatePrefs();
const box = ref<HTMLInputElement | null>(null);
const pop = ref<HTMLElement | null>(null);
const focused = ref(false);
const typed = ref(false);
const invalid = ref(false);
const draft = ref('');
const open = ref(false);
const browse = ref(0);
const popStyle = ref({ top: '0px', left: '0px' });

const today = computed(() => todayIso());
/** A stored month as `Mar 2027`; text that is not one yet (a typed first key handed in) as it is. */
function shownText(value: string | null): string {
  if (!value) return '';
  const iso = parseDeskMonth(value);
  return iso ? formatDeskMonth(iso) : value;
}
const face = computed(() => shownText(model.value));
const highlighted = computed(() => parseDeskMonth(focused.value ? draft.value : (model.value ?? '')) ?? parseDeskMonth(model.value ?? ''));

const view = computed((): DeskDateParts => {
  const base = splitIso(highlighted.value ?? today.value);
  const cursor = new Date(base?.y ?? 2000, (base?.m ?? 1) - 1 + browse.value, 1);
  return { y: cursor.getFullYear(), m: cursor.getMonth() + 1, d: 1 };
});

function placeCalendar(): void {
  const input = box.value;
  if (!input) return;
  const size = { width: pop.value?.offsetWidth || 206, height: pop.value?.offsetHeight || 150 };
  const spot = placePopup(input.getBoundingClientRect(), size);
  popStyle.value = { top: `${spot.top}px`, left: `${spot.left}px` };
}

function showMonth(iso: string): void {
  draft.value = formatDeskMonth(iso);
  typed.value = false;
  invalid.value = false;
}

function openCalendar(): void {
  // What was typed becomes the month shown, so the keys move on from it.
  const typedMonth = parseDeskMonth(draft.value);
  if (typedMonth) showMonth(typedMonth);
  open.value = true;
  browse.value = 0;
  void nextTick(() => placeCalendar());
}

function toggleCalendar(): void {
  if (props.readonly) return;
  if (open.value) open.value = false;
  else openCalendar();
  box.value?.focus();
}

function onPick(iso: string): void {
  model.value = iso;
  showMonth(iso);
  open.value = false;
  browse.value = 0;
  box.value?.focus();
}

/** Write a good month, or null when the box is empty. Stay when the text is not a month. */
function finish(): boolean {
  const text = draft.value.trim();
  if (text === '') {
    model.value = null;
    invalid.value = false;
    return true;
  }
  const iso = parseDeskMonth(text);
  if (!iso) {
    invalid.value = true;
    return false;
  }
  model.value = iso;
  showMonth(iso);
  return true;
}

// The text is this box's own until Enter or a blur: Ctrl+S or a dialog's OK, pressed while typing, writes it first.
useOpenEditor(() => focused.value && !props.readonly, () => void finish());

function onFocus(): void {
  focused.value = true;
  invalid.value = false;
  typed.value = props.selectAll === false;
  draft.value = shownText(model.value);
  if (!props.readonly && (props.calendar || prefs.value.calendar === 'focus')) openCalendar();
  void nextTick(() => {
    const input = box.value;
    if (!input) return;
    if (props.selectAll === false) {
      const end = input.value.length;
      input.setSelectionRange(end, end);
    } else input.select();
  });
}

function onBlur(): void {
  focused.value = false;
  open.value = false;
  if (props.readonly) return;
  if (!finish()) {
    invalid.value = false;
    draft.value = face.value;
  }
}

/** A box in a cell keeps the cell's text up to date, so the cell judges what was typed, never just its first key. */
function tellCell(): void {
  if (props.variant === 'grid') model.value = draft.value;
}

function onInput(event: Event): void {
  typed.value = true;
  invalid.value = false;
  draft.value = (event.target as HTMLInputElement).value;
  tellCell();
}

const plain = (event: KeyboardEvent): boolean => !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;

function onKey(event: KeyboardEvent): void {
  if (isDeskNavKey(event)) return;
  if (event.key === 'Escape') {
    if (open.value) {
      claimDeskKey(event);
      event.preventDefault();
      open.value = false;
      return;
    }
    if (props.variant === 'grid') {
      claimDeskKey(event);
      event.preventDefault();
      emit('cancel');
    }
    return;
  }
  if (!props.readonly && ((event.altKey && event.key === 'ArrowDown' && !event.shiftKey && !event.ctrlKey && !event.metaKey) || event.key === 'F4')) {
    claimDeskKey(event);
    event.preventDefault();
    toggleCalendar();
    return;
  }
  const step = MONTH_STEPS[event.key];
  if (open.value && !typed.value && step !== undefined && plain(event)) {
    claimDeskKey(event);
    event.preventDefault();
    const next = shiftMonth(parseDeskMonth(draft.value) ?? highlighted.value ?? today.value, step);
    if (next) showMonth(next);
    return;
  }
  if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    claimDeskKey(event);
    event.preventDefault();
    if (!props.readonly && !finish()) return;
    if (event.shiftKey) emit('back', 'enter');
    else emit('advance', 'enter');
    return;
  }
  if (event.key === 'Tab') {
    claimDeskKey(event);
    event.preventDefault();
    if (!props.readonly && !finish()) return;
    if (event.shiftKey) emit('back', 'tab');
    else emit('advance', 'tab');
  }
}

onMounted(() => {
  if (props.variant === 'grid') box.value?.focus();
});

watch(highlighted, () => {
  browse.value = 0;
});
</script>
