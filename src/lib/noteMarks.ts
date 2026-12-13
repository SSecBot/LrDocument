/**
 * Renkli yazı ve fosforlu kalem işaretleri (notlar):
 *   ==metin==            fosforlu (sarı)       ==yeşil:metin==   fosforlu, başka renk
 *   [metin]{kırmızı}     renkli yazı           ~~metin~~         üstü çizili
 * Renk adları Türkçe (kirmizi gibi ASCII yazımı da) ya da İngilizce olabilir.
 */
export type NoteColor = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple';

export const NOTE_COLORS: { id: NoteColor; tr: string; en: string; text: string; mark: string; docxHighlight: 'red' | 'darkYellow' | 'yellow' | 'green' | 'cyan' | 'magenta' }[] = [
  { id: 'red', tr: 'kırmızı', en: 'red', text: 'DC2626', mark: 'FCA5A5', docxHighlight: 'red' },
  { id: 'orange', tr: 'turuncu', en: 'orange', text: 'EA580C', mark: 'FDBA74', docxHighlight: 'darkYellow' },
  { id: 'yellow', tr: 'sarı', en: 'yellow', text: 'CA8A04', mark: 'FDE047', docxHighlight: 'yellow' },
  { id: 'green', tr: 'yeşil', en: 'green', text: '16A34A', mark: '86EFAC', docxHighlight: 'green' },
  { id: 'blue', tr: 'mavi', en: 'blue', text: '2563EB', mark: '93C5FD', docxHighlight: 'cyan' },
  { id: 'purple', tr: 'mor', en: 'purple', text: '9333EA', mark: 'D8B4FE', docxHighlight: 'magenta' },
];

const ascii = (s: string) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c');
const BY_NAME = new Map<string, NoteColor>();
for (const c of NOTE_COLORS) for (const n of [c.tr, c.en, ascii(c.tr)]) BY_NAME.set(n, c.id);

export function colorByName(name: string): NoteColor | null {
  return BY_NAME.get(ascii(name.trim())) ?? null;
}

const NAME_ALT = [...BY_NAME.keys()].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
/** ==text== or ==renk:text== */
export const HIGHLIGHT_RE = new RegExp(`(?<!=)==(?:(${NAME_ALT}):)?([^=\\s](?:[^\\n]*?[^=\\s])?)==(?!=)`, 'giu');
/** [text]{renk} */
export const COLOR_RE = new RegExp(`\\[([^\\]\\n]+)\\]\\{(${NAME_ALT})\\}`, 'giu');
export const STRIKE_RE = /~~([^~\n]+)~~/g;

/** HTML for already HTML-escaped text: only class names from the fixed list are emitted. */
export function renderMarks(escaped: string): string {
  return escaped
    .replace(HIGHLIGHT_RE, (_, name: string | undefined, body: string) => `<mark class="nm-hl nm-${(name && colorByName(name)) || 'yellow'}">${body}</mark>`)
    .replace(COLOR_RE, (all, body: string, name: string) => {
      const c = colorByName(name);
      return c ? `<span class="nm-c nm-${c}">${body}</span>` : all;
    })
    .replace(STRIKE_RE, '<del class="nm-del">$1</del>');
}

/** The marks the toolbar inserts around a selection, in the note's language. */
export function highlightMarks(color: NoteColor, locale: 'tr' | 'en'): [string, string] {
  const c = NOTE_COLORS.find((x) => x.id === color)!;
  return color === 'yellow' ? ['==', '=='] : [`==${locale === 'en' ? c.en : c.tr}:`, '=='];
}
export function colorMarks(color: NoteColor, locale: 'tr' | 'en'): [string, string] {
  const c = NOTE_COLORS.find((x) => x.id === color)!;
  return ['[', `]{${locale === 'en' ? c.en : c.tr}}`];
}
