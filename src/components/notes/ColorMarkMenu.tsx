'use client';

import { getLocale, t } from '@/lib/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { Baseline, ChevronDown, Highlighter, Strikethrough } from 'lucide-react';
import { NOTE_COLORS, colorMarks, highlightMarks, type NoteColor } from '@/lib/noteMarks';

const LABEL: Record<NoteColor, string> = {
  red: 'Kırmızı',
  orange: 'Turuncu',
  yellow: 'Sarı',
  green: 'Yeşil',
  blue: 'Mavi',
  purple: 'Mor',
};

// Keeps the caret / selection in the text while a toolbar button is pressed.
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

/**
 * Yazı rengi ve fosforlu kalem: each opens a row of six colours; the chosen marks go around the
 * selection (see src/lib/noteMarks.ts). Üstü çizili sits next to them.
 */
export function ColorMarkMenu({ onWrap }: { onWrap: (before: string, after: string) => void }) {
  const [open, setOpen] = useState<'color' | 'mark' | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const locale = getLocale() === 'en' ? 'en' : 'tr';

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const btn = 'min-h-[38px] flex items-center gap-1 px-2.5 py-1.5 border rounded-md text-xs font-medium transition-colors bg-surface-2 border-line-strong text-body hover:text-fg';
  const pick = (c: NoteColor) => {
    const [before, after] = open === 'mark' ? highlightMarks(c, locale) : colorMarks(c, locale);
    onWrap(before, after);
    setOpen(null);
  };

  return (
    <div ref={box} className="relative flex items-center gap-1.5">
      <button type="button" onMouseDown={keepFocus} onClick={() => setOpen(open === 'color' ? null : 'color')} aria-expanded={open === 'color'} className={btn} title={t('Yazı rengi')}>
        <Baseline className="w-4 h-4" />
        <ChevronDown className="w-3 h-3" />
      </button>
      <button type="button" onMouseDown={keepFocus} onClick={() => setOpen(open === 'mark' ? null : 'mark')} aria-expanded={open === 'mark'} className={btn} title={t('Fosforlu kalem')}>
        <Highlighter className="w-4 h-4" />
        <ChevronDown className="w-3 h-3" />
      </button>
      <button type="button" onMouseDown={keepFocus} onClick={() => onWrap('~~', '~~')} className={btn} title={t('Üstü çizili')} aria-label={t('Üstü çizili')}>
        <Strikethrough className="w-4 h-4" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={open === 'mark' ? t('Fosforlu kalem') : t('Yazı rengi')}
          className="absolute top-full left-0 mt-1 z-40 flex gap-1.5 p-2 rounded-lg border border-line bg-surface shadow-xl origin-top-left animate-fade-in"
        >
          {NOTE_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              role="menuitem"
              onMouseDown={keepFocus}
              onClick={() => pick(c.id)}
              title={t(LABEL[c.id])}
              aria-label={t(LABEL[c.id])}
              className="w-8 h-8 rounded-md border border-line-strong flex items-center justify-center text-sm font-bold"
              style={open === 'mark' ? { background: `#${c.mark}`, color: '#111827' } : { color: `#${c.text}`, background: '#ffffff' }}
            >
              A
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
