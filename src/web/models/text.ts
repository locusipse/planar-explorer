/**
 * Names, titles, paths and next steps are anyone's text. It is only ever set as
 * text, and what would draw nothing, reorder the line or start a new one is
 * written out.
 */

// Joiners and variation selectors stay: scripts and emoji need them.
const KEPT = /\u200c|\u200d|[\ufe00-\ufe0f]|[\u{e0100}-\u{e01ef}]/u;
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\p{Cs}\u2800]/gu;

/** The text as it is shown, cut after `most` characters; "" when nothing would show. */
export function shown(value: string, most = 2_000): string {
  const points = Array.from(value.slice(0, most * 2 + 2));
  const cut = points.length > most || value.length > most * 2 + 2;
  const written = points
    .slice(0, most)
    .join("")
    .replace(UNSEEN, (mark) => {
      if (KEPT.test(mark)) return mark;
      if (mark === "\n") return "⏎ ";
      if (mark === "\t" || mark === "\r") return " ";
      const code = (mark.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");
      return `⟨U+${code}⟩`;
    });
  if (written.replace(/\s|\u200c|\u200d|[\ufe00-\ufe0f]/g, "") === "") return "";
  return cut ? `${written}…` : written;
}
