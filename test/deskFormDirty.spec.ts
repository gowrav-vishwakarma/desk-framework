import { describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import { useDeskFormDirty } from '../src/form/formDirty';

function record() {
  return reactive({ name: '', units: { base: 'PC' }, lines: [] as string[], ready: { units: false } });
}

describe('desk form dirty tracker', () => {
  it('takes changes before the first input as the baseline', async () => {
    const form = record();
    const changes = useDeskFormDirty(() => form, { ignore: ['ready'] });
    form.units.base = 'KG';
    await nextTick();
    changes.arm();
    expect(changes.dirty.value).toBe(false);
    form.name = 'Typed';
    expect(changes.dirty.value).toBe(true);
    expect(changes.changed.value).toEqual(['name']);
  });

  it('rebases one key and resets all', () => {
    const form = record();
    const changes = useDeskFormDirty(() => form, { ignore: ['ready'] });
    changes.arm();
    form.name = 'Typed';
    form.lines.push('late load');
    changes.rebase('lines');
    expect(changes.isDirty('lines')).toBe(false);
    expect(changes.isDirty('name')).toBe(true);
    changes.reset();
    expect(changes.dirty.value).toBe(false);
  });

  it('settles a pane without hiding edits made before', async () => {
    const form = record();
    const changes = useDeskFormDirty(() => form, { ignore: ['ready'] });
    changes.arm();
    form.name = 'Typed';
    await changes.settle(['units', 'name'], () => {
      form.units.base = 'BOX';
      form.name = 'Typed by pane';
    });
    expect(changes.isDirty('units')).toBe(false);
    expect(changes.isDirty('name')).toBe(true);
  });

  it('counts parts and offers their save when only parts are dirty', async () => {
    const form = record();
    const changes = useDeskFormDirty(() => form);
    let lines = 0;
    const save = vi.fn(() => {
      lines = 0;
      return Promise.resolve(true);
    });
    const remove = changes.addPart({ dirty: () => lines > 0, save, guard: 'page', node: () => null });
    lines = 2;
    expect(changes.pendingSave()).not.toBeNull();
    expect(await changes.pendingSave()?.()).toBe(true);
    expect(save).toHaveBeenCalledOnce();
    expect(changes.beforeSwap(null)).toBe(true);
    remove();
  });
});

describe('parts saved by the form\'s own Save (withForm)', () => {
  it('asks every dirty withForm part before the save, saves them in turn after it, stops at the first refusal', async () => {
    const form = record();
    const changes = useDeskFormDirty(() => form, { ignore: ['ready'] });
    changes.arm();
    const saved: string[] = [];
    let aLines = 1;
    let bReady = false;
    const part = (name: string, lines: () => number, ready: () => boolean, ok: boolean) => ({
      dirty: () => lines() > 0,
      ready,
      save: async () => {
        saved.push(name);
        return ok;
      },
      withForm: true,
      guard: 'page' as const,
      node: () => null,
    });
    changes.addPart(part('a', () => aLines, () => true, true));
    changes.addPart(part('b', () => 1, () => bReady, false));
    // A part that saves on its own (no withForm) is neither asked nor saved by the form's Save.
    changes.addPart({ dirty: () => true, ready: () => false, save: async () => (saved.push('own'), true), guard: 'page', node: () => null });
    // A withForm part that is clean is not asked either.
    changes.addPart(part('clean', () => 0, () => false, true));

    expect(changes.partsDirty.value).toBe(true);
    expect(changes.readyToSave()).toBe(false);
    bReady = true;
    expect(changes.readyToSave()).toBe(true);
    expect(await changes.saveWithForm()).toBe(false);
    expect(saved).toEqual(['a', 'b']);

    // Only clean withForm parts left: nothing to do, and the save is a success.
    aLines = 0;
    const onlyClean = useDeskFormDirty(() => record());
    onlyClean.addPart(part('clean', () => 0, () => false, true));
    expect(onlyClean.partsDirty.value).toBe(false);
    expect(onlyClean.readyToSave()).toBe(true);
    expect(await onlyClean.saveWithForm()).toBe(true);
  });
});

describe('DeskForm arms its tracker on a tool\'s act', () => {
  it('a change before any input is the baseline; after a desk-act from inside the form, a change is an edit', async () => {
    const { mount } = await import('@vue/test-utils');
    const { defineComponent, h } = await import('vue');
    const DeskForm = (await import('../src/form/DeskForm.vue')).default;
    const record = reactive({ qty: 10 });
    let tracker: ReturnType<typeof useDeskFormDirty> | null = null;
    const Host = defineComponent({
      setup() {
        tracker = useDeskFormDirty(() => record, { draft: false });
        return () => h(DeskForm, { dirty: tracker! }, () => h('div', { class: 'cell' }));
      },
    });
    const wrapper = mount(Host, { attachTo: document.body });
    record.qty = 11; // a late load: no input yet
    await nextTick();
    expect(tracker!.dirty.value).toBe(false);
    wrapper.find('.cell').element.dispatchEvent(new CustomEvent('desk-act', { bubbles: true }));
    record.qty = 99;
    await nextTick();
    expect(tracker!.dirty.value).toBe(true);
    wrapper.unmount();
  });
});
