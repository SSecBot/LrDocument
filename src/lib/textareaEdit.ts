/**
 * Edits a textarea as if the person typed: React's onChange runs and Ctrl+Z undoes the change.
 * Used by the note toolbars (renk, fosforlu, semboller) for the editor and the page view alike.
 */
export function insertText(ta: HTMLTextAreaElement, text: string) {
  ta.focus();
  // execCommand keeps the browser's undo history; it is deprecated but still the only way to do so.
  if (document.execCommand?.('insertText', false, text)) return;
  const { selectionStart: s, selectionEnd: e } = ta;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  setter?.call(ta, ta.value.slice(0, s) + text + ta.value.slice(e));
  ta.setSelectionRange(s + text.length, s + text.length);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Puts marks around the selection (or a placeholder word). A selection over several lines is marked
 * line by line, because the marks themselves do not span lines.
 */
export function wrapSelection(ta: HTMLTextAreaElement, before: string, after: string, placeholder: string) {
  const s = ta.selectionStart;
  const e = ta.selectionEnd;
  const inner = ta.value.slice(s, e) || placeholder;
  const wrapped = inner
    .split('\n')
    .map((line) => (line.trim() ? before + line + after : line))
    .join('\n');
  ta.focus();
  ta.setSelectionRange(s, e);
  insertText(ta, wrapped);
  if (!inner.includes('\n')) ta.setSelectionRange(s + before.length, s + before.length + inner.length);
}

/** Replaces the whole text (writing tools work on the full text) and selects `start`–`end`. */
export function replaceAll(ta: HTMLTextAreaElement, value: string, start: number, end: number) {
  ta.focus();
  ta.select();
  insertText(ta, value);
  ta.setSelectionRange(start, end);
}
