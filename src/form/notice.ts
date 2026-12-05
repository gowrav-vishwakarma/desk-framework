import { ref, type Ref } from 'vue';

/** A system notice: something happened that the person should know (settings changed by someone else). OK only. */
export interface DeskNotice {
  /** Notices of one id merge: a second one while the first is shown adds its details instead of stacking. */
  id: string;
  title: string;
  message: string;
  details?: readonly string[];
  okLabel?: string;
  /** Runs once the person closes it (OK or Escape): reload the page, go to sign in. A merged notice keeps the latest. */
  onClose?: () => void;
}

/** Shown first; the rest wait. `DeskNoticeHost` shows the first and calls `dismissDeskNotice`. */
export const deskNotices: Ref<DeskNotice[]> = ref([]);

/** Shows `notice`, or merges it into a shown or waiting notice of the same id (message replaced, details added once). */
export function showDeskNotice(notice: DeskNotice): void {
  const list = deskNotices.value;
  const same = list.findIndex((n) => n.id === notice.id);
  if (same < 0) {
    deskNotices.value = [...list, { ...notice, details: [...new Set(notice.details ?? [])] }];
    return;
  }
  const merged = { ...list[same]!, ...notice, details: [...new Set([...(list[same]!.details ?? []), ...(notice.details ?? [])])] };
  deskNotices.value = list.map((n, index) => (index === same ? merged : n));
}

/** OK (or Escape) on the shown notice: the next one shows. */
export function dismissDeskNotice(): void {
  const [closed, ...rest] = deskNotices.value;
  deskNotices.value = rest;
  closed?.onClose?.();
}
