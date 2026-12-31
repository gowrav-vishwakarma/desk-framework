/**
 * How long the testkit waits, on this machine. Every upper limit in the testkit (a click, a grid's rows, a tab, a menu
 * item, a dialog) is written for a fast machine and multiplied by the time factor; poll intervals are not, so a fast
 * machine never waits longer than it needs. The app sets the factor once, from its own setting (`setDeskTimeFactor`,
 * e.g. in its Playwright fixtures): 1 on a fast machine, 2 or 3 on a slow one. A limit a caller passes is scaled too.
 */
let factor = 1;

/** Set the machine's time factor (below 1, or not a number, is 1). */
export function setDeskTimeFactor(value: number): void {
  factor = Number.isFinite(value) && value >= 1 ? value : 1;
}

/** The time factor in force. */
export function deskTimeFactor(): number {
  return factor;
}

/** An upper limit in milliseconds on this machine: `ms` times the time factor. */
export function deskLimit(ms: number): number {
  return Math.round(ms * factor);
}
