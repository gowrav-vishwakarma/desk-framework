import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DeskDateInput from '../src/date/DeskDateInput.vue';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function calendarSized(width: number, height: number): void {
  const real = (name: 'offsetWidth' | 'offsetHeight') =>
    Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)!.get!;
  const realWidth = real('offsetWidth');
  const realHeight = real('offsetHeight');
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains('desk-calendar-pop') ? width : realWidth.call(this);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains('desk-calendar-pop') ? height : realHeight.call(this);
  });
}

function inputAt(rect: { left: number; top: number; bottom: number }): void {
  vi.spyOn(HTMLInputElement.prototype, 'getBoundingClientRect').mockReturnValue({
    ...rect,
    right: rect.left + 120,
    width: 120,
    height: rect.bottom - rect.top,
    x: rect.left,
    y: rect.top,
    toJSON: () => ({}),
  } as DOMRect);
}

async function openCalendar(): Promise<HTMLElement> {
  const wrapper = mount(DeskDateInput, {
    props: { modelValue: null, fieldId: 'dueOn' },
    attachTo: document.body,
  });
  await wrapper.get('.desk-affix').trigger('mousedown');
  await flushPromises();
  const pop = document.querySelector<HTMLElement>('.desk-calendar-pop');
  if (!pop) throw new Error('calendar did not open');
  return pop;
}

describe('date calendar placement', () => {
  it('goes above an input near the bottom by its real height, inside the window', async () => {
    calendarSized(260, 300);
    inputAt({
      left: window.innerWidth - 50,
      top: window.innerHeight - 30,
      bottom: window.innerHeight - 10,
    });
    const pop = await openCalendar();
    expect(pop.style.top).toBe(`${window.innerHeight - 30 - 300 - 2}px`);
    expect(pop.style.left).toBe(`${window.innerWidth - 260 - 4}px`);
  });

  it('sits under an input with room below', async () => {
    calendarSized(260, 300);
    inputAt({ left: 40, top: 100, bottom: 120 });
    const pop = await openCalendar();
    expect(pop.style.top).toBe('122px');
    expect(pop.style.left).toBe('40px');
  });
});

describe('date calendar range', () => {
  it('offers only the days between min and max; a day outside is disabled and picks nothing', async () => {
    const wrapper = mount(DeskDateInput, {
      props: { modelValue: '2026-03-31', fieldId: 'date', min: '2025-04-01', max: '2026-03-31' },
      attachTo: document.body,
    });
    await wrapper.get('.desk-affix').trigger('mousedown');
    await flushPromises();
    const days = [...document.querySelectorAll<HTMLButtonElement>('.desk-calendar-days button')];
    const april = days.filter((day) => day.classList.contains('out') && day.textContent?.trim() === '1').at(-1)!;
    const march31 = days.find((day) => !day.classList.contains('out') && day.textContent?.trim() === '31')!;
    expect([april.disabled, march31.disabled]).toEqual([true, false]);
    april.click();
    await flushPromises();
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
  });
});

describe('month calendar (pick="month")', () => {
  it('shows the twelve months of the view year; months with no day inside min..max are disabled; ‹ › move a year', async () => {
    const { default: DeskCalendar } = await import('../src/date/DeskCalendar.vue');
    const wrapper = mount(DeskCalendar, {
      props: { pick: 'month', view: { y: 2026, m: 7, d: 1 }, selected: '2026-07-01', today: '2026-12-18', min: '2026-03-15', max: '2026-10-01' },
    });
    const buttons = wrapper.findAll('.desk-calendar-months button');
    const state = (name: string) => buttons.find((b) => b.text() === name)!;
    expect(buttons.map((b) => b.text())).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(wrapper.get('.desk-calendar-head strong').text()).toBe('2026');
    expect(['Feb', 'Mar', 'Oct', 'Nov'].map((name) => state(name).attributes('disabled') !== undefined)).toEqual([true, false, false, true]);
    expect(state('Jul').classes()).toContain('on');
    expect(state('Dec').classes()).toContain('today');
    await state('Aug').trigger('click');
    const heads = wrapper.findAll('.desk-calendar-head button');
    await heads[0]!.trigger('click');
    await heads[1]!.trigger('click');
    expect(wrapper.emitted('pick')).toEqual([['2026-08-01']]);
    expect(wrapper.emitted('shift')).toEqual([[-12], [12]]);
    // Day mode is unchanged: no month grid.
    await wrapper.setProps({ pick: 'day' });
    expect(wrapper.findAll('.desk-calendar-months')).toHaveLength(0);
    expect(wrapper.findAll('.desk-calendar-days button')).toHaveLength(42);
  });
});
