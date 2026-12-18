<template>
  <div class="desk-calendar" :class="{ 'is-months': pick === 'month' }" @mousedown.prevent>
    <div class="desk-calendar-head">
      <button type="button" tabindex="-1" @click="emit('shift', -step)">‹</button>
      <strong>{{ label }}</strong>
      <button type="button" tabindex="-1" @click="emit('shift', step)">›</button>
    </div>
    <div v-if="pick === 'month'" class="desk-calendar-months">
      <button
        v-for="cell in months"
        :key="cell.iso"
        type="button"
        tabindex="-1"
        :class="{ on: cell.iso === selectedMonth, today: cell.iso === thisMonth }"
        :disabled="cell.outside"
        @click="emit('pick', cell.iso)"
      >
        {{ cell.name }}
      </button>
    </div>
    <template v-else>
      <div class="desk-calendar-week">
        <span v-for="name in WEEK" :key="name">{{ name }}</span>
      </div>
      <div class="desk-calendar-days">
        <button
          v-for="(cell, index) in cells"
          :key="`${cell.iso}-${index}`"
          type="button"
          tabindex="-1"
          :class="{ out: !cell.inMonth, on: cell.iso === selected, today: cell.iso === today }"
          :disabled="cell.outside"
          @click="emit('pick', cell.iso)"
        >
          {{ cell.day }}
        </button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { ymd, type DeskDateParts } from './deskDate';

const WEEK = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const props = withDefaults(defineProps<{
  /** Month on screen (its year, in month mode). Day is ignored. */
  view: DeskDateParts;
  /** Stored date to highlight, when there is one. */
  selected: string | null;
  today: string;
  /** First and last day that may be picked (ISO, inclusive); days (months) outside show disabled. */
  min?: string | undefined;
  max?: string | undefined;
  /** `day`: a month of days. `month`: the twelve months of a year, picked as the 1st (batch and expiry months). */
  pick?: 'day' | 'month';
}>(), { pick: 'day' });

const emit = defineEmits<{
  pick: [iso: string];
  /** Months to move the view by: one in day mode, a year (12) in month mode. */
  shift: [months: number];
}>();

const step = computed(() => (props.pick === 'month' ? 12 : 1));
const label = computed(() => (props.pick === 'month' ? String(props.view.y) : `${MONTHS[props.view.m - 1] ?? ''} ${props.view.y}`));

const cells = computed(() => {
  const first = new Date(props.view.y, props.view.m - 1, 1);
  const start = new Date(props.view.y, props.view.m - 1, 1 - first.getDay());
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    const iso = ymd(date.getFullYear(), date.getMonth() + 1, date.getDate());
    return {
      iso,
      day: date.getDate(),
      inMonth: date.getMonth() === props.view.m - 1,
      outside: Boolean((props.min && iso < props.min) || (props.max && iso > props.max)),
    };
  });
});

/** A date's month as its 1st. */
const firstOf = (iso: string | null): string | null => (iso && iso.length >= 7 ? `${iso.slice(0, 7)}-01` : null);
const selectedMonth = computed(() => firstOf(props.selected));
const thisMonth = computed(() => firstOf(props.today));

const months = computed(() =>
  MONTHS.map((name, index) => {
    const iso = ymd(props.view.y, index + 1, 1);
    const last = ymd(props.view.y, index + 1, new Date(props.view.y, index + 1, 0).getDate());
    // A month is out when none of its days may be picked.
    return { iso, name: name.slice(0, 3), outside: Boolean((props.min && last < props.min) || (props.max && iso > props.max)) };
  }),
);
</script>
