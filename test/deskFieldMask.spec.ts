import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import DeskField from '../src/form/DeskField.vue';
import DeskGrid from '../src/grid/DeskGrid.vue';
import { applyDeskMask } from '../src/form/fieldMask';
import { numericTyping, typed } from '../src/form/typing';

describe('desk field mask', () => {
  it('fills each position with the next character that fits and drops the rest', () => {
    expect(applyDeskMask('abcde 1234 f', 'AAAAA9999A')).toBe('ABCDE1234F');
    expect(applyDeskMask('1abcde', 'AAAAA9999A')).toBe('ABCDE');
    expect(applyDeskMask('AB-12-x9', 'AA99**')).toBe('AB12X9');
    expect(applyDeskMask('ABCDE1234FZZZ', 'AAAAA9999A')).toBe('ABCDE1234F');
  });

  it('is stable: applying it again changes nothing', () => {
    const once = applyDeskMask('ab12 cd', 'AA99**');
    expect(applyDeskMask(once, 'AA99**')).toBe(once);
  });

  it('upper-cases only when the pattern takes letters', () => {
    expect(applyDeskMask('12ab34', '9999')).toBe('1234');
    expect(applyDeskMask('ab', '**')).toBe('AB');
  });

  it('shapes what is typed in a field; the pattern length caps it unless maxlength is given', async () => {
    const wrapper = mount(DeskField, {
      props: { modelValue: '', fieldId: 'code', label: 'Code', mask: 'AA99' },
      attachTo: document.body,
    });
    const input = wrapper.get('input');
    (input.element as HTMLInputElement).value = 'ab 1234';
    await input.trigger('input');
    expect((input.element as HTMLInputElement).value).toBe('AB12');
    expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toBe('AB12');
    wrapper.unmount();
  });
});

describe('desk typing filters: every number box takes numbers only, by default (form/typing.ts)', () => {
  it('keeps digits, one decimal point and a leading minus; drops letters and marks as they come', () => {
    expect(numericTyping('abc')).toBe('');
    expect(numericTyping('12a3')).toBe('123');
    expect(numericTyping('1,234.50')).toBe('1234.50');
    expect(numericTyping('₹ 50')).toBe('50');
    expect(numericTyping('-12.5')).toBe('-12.5');
    expect(numericTyping('1.2.3')).toBe('1.23');
    expect(numericTyping('1.')).toBe('1.');
    expect(numericTyping('5-')).toBe('5');
  });

  it('a kind has its default; a field or column brings its own, or null keeps everything', () => {
    expect(typed('number', 'x1')).toBe('1');
    expect(typed('currency', 'x1')).toBe('1');
    expect(typed('text', 'x1')).toBe('x1');
    expect(typed(undefined, 'x1')).toBe('x1');
    expect(typed('number', 'x1', null)).toBe('x1');
    expect(typed('text', 'ab', (t) => t.toUpperCase())).toBe('AB');
  });

  it('a number field drops letters typed in it; its own formatter, or null, replaces the default', async () => {
    const field = (props: Record<string, unknown>) =>
      mount(DeskField, { props: { modelValue: '', fieldId: 'qty', label: 'Qty', kind: 'number', ...props }, attachTo: document.body });
    for (const [props, typedIn, kept] of [
      [{}, '12abc', '12'],
      [{ formatter: null }, '12abc', '12abc'],
      [{ formatter: (t: string) => t.replace(/\D/g, '') }, '1.5x', '15'],
    ] as const) {
      const wrapper = field(props);
      const input = wrapper.get('input');
      (input.element as HTMLInputElement).value = typedIn;
      await input.trigger('input');
      expect((input.element as HTMLInputElement).value).toBe(kept);
      expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toBe(kept);
      wrapper.unmount();
    }
  });

  it('a number cell: a letter does not start or enter it ("abc" leaves it empty); digits do; a text cell keeps letters', async () => {
    vi.stubGlobal('ResizeObserver', class { observe(): void {} unobserve(): void {} disconnect(): void {} });
    const wrapper = mount(DeskGrid, {
      props: {
        fieldId: 'lines',
        mode: 'entry',
        rows: [{ id: 1, amount: null, note: '' }],
        columns: [
          { id: 'amount', header: 'Amount', width: 100, editor: 'number', type: 'number' },
          { id: 'note', header: 'Note', width: 100, editor: 'text', type: 'text' },
        ],
      },
      attachTo: document.body,
    });
    const press = async (key: string) => {
      await wrapper.get('.table-content').trigger('keydown', { key });
      await flushPromises();
    };
    const typeIn = async (text: string) => {
      const input = wrapper.find('.input-square input');
      if (!input.exists()) return;
      (input.element as HTMLInputElement).value += text;
      await input.trigger('input');
    };
    await press('a');
    await typeIn('bc');
    expect(wrapper.find<HTMLInputElement>('.input-square input').element.value).toBe('');
    await typeIn('12x');
    expect(wrapper.find<HTMLInputElement>('.input-square input').element.value).toBe('12');
    wrapper.unmount();
  });
});
