import { ref, type InjectionKey } from 'vue';

/**
 * The little the rest of the framework needs to know about desk windows (deskWindows.ts), kept free of the
 * router so the leave guard and the key layers can read it without pulling the window manager in.
 */

/** The id of the window a component sits in; absent outside windows (windows off, dialogs, the shell). */
export const DESK_WINDOW_ID: InjectionKey<string> = Symbol('desk-window-id');

/** The window on screen; null on the desktop or with windows off. */
export const deskActiveWindowId = ref<string | null>(null);

let switching = false;

/** True while the navigation under way only changes the window on screen: the page left stays open. */
export function deskWindowSwitching(): boolean {
  return switching;
}

export function setDeskWindowSwitching(on: boolean): void {
  switching = on;
}
