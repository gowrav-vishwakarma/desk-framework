/** Initials and a fixed colour for a name: the `avatar` look of a layout field. Text only, no lookup. */

/** Up to two letters: the first of the first two words (`Ravi Kumar` → `RK`), or the first two of one word. */
export function avatarInitials(text: string): string {
  const words = text.trim().split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
  if (words.length === 0) return '';
  const first = [...words[0]!.replace(/[^\p{L}\p{N}]/gu, '')];
  if (words.length === 1) return first.slice(0, 2).join('').toUpperCase();
  const second = [...words[1]!.replace(/[^\p{L}\p{N}]/gu, '')];
  return `${first[0] ?? ''}${second[0] ?? ''}`.toUpperCase();
}

/** A hue 0-359 from the name, so one name always gets the same colour. */
export function avatarHue(text: string): number {
  let hash = 0;
  for (const char of text.trim().toLowerCase()) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 360;
  return hash;
}
