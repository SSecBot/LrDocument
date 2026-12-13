'use client';

import { t } from '@/lib/i18n';
import React, { memo, useLayoutEffect, useRef, useState } from 'react';
import { renderNoteHtml } from './KatexPreview';

export interface Block {
  start: number;
  end: number;
}

/**
 * Paragraphs of a note: runs of lines between blank lines. A code fence (```) or a $$ formula keeps
 * its blank lines inside one block. Offsets point into the content, so nothing is ever rewritten.
 */
export function splitBlocks(content: string, offset = 0): Block[] {
  const blocks: Block[] = [];
  let pos = 0;
  let cur: Block | null = null;
  let fence = false;
  let math = false;
  for (const line of content.split('\n')) {
    const start = pos;
    const end = pos + line.length;
    pos = end + 1;
    if (!line.trim() && !fence && !math) {
      if (cur) blocks.push(cur);
      cur = null;
      continue;
    }
    if (cur) cur.end = end + offset;
    else cur = { start: start + offset, end: end + offset };
    if (/^\s*```/.test(line)) fence = !fence;
    else if (!fence && (line.match(/\$\$/g)?.length ?? 0) % 2) math = !math;
  }
  if (cur) blocks.push(cur);
  return blocks;
}

/** The paragraph being edited: content = prefix + (text ? sep : '') + text + suffix. */
interface Editing {
  prefix: string;
  suffix: string;
  /** Blank lines put before a new paragraph at the end, once it has text */
  sep: string;
  caret: 'start' | 'end';
}

function editedText(content: string, e: Editing): string | null {
  if (content === e.prefix + e.suffix) return '';
  const head = e.prefix + e.sep;
  if (content.length < head.length + e.suffix.length || !content.startsWith(head) || !content.endsWith(e.suffix)) return null;
  return content.slice(head.length, content.length - e.suffix.length);
}

const Rendered = memo(function Rendered({ text }: { text: string }) {
  return <div dangerouslySetInnerHTML={{ __html: renderNoteHtml(text) }} />;
});

/**
 * Sayfa görünümü (Word gibi): the note on a white A4 page, formatted. Tapping a paragraph turns just
 * that paragraph into its text for editing; leaving it shows it formatted again.
 */
export function NotePage({
  content,
  editable,
  onChange,
}: {
  content: string;
  editable: boolean;
  onChange: (content: string) => void;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  // A teammate's change elsewhere in the note (or an undo past the paragraph) ends the editing.
  const text = editing ? editedText(content, editing) : null;
  const active = editing && text !== null ? editing : null;

  useLayoutEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight}px`;
  }, [text, active]);

  const open = (b: Block, caret: Editing['caret']) => {
    if (!editable) return;
    setEditing({ prefix: content.slice(0, b.start), suffix: content.slice(b.end), sep: '', caret });
  };
  const openNew = () => {
    if (!editable) return;
    const sep = !content.trim() ? '' : content.endsWith('\n\n') ? '' : content.endsWith('\n') ? '\n' : '\n\n';
    setEditing({ prefix: content, suffix: '', sep, caret: 'end' });
  };

  useLayoutEffect(() => {
    const ta = taRef.current;
    if (!ta || !active) return;
    ta.focus({ preventScroll: true });
    const at = active.caret === 'start' ? 0 : ta.value.length;
    ta.setSelectionRange(at, at);
    ta.scrollIntoView({ block: 'nearest' });
    // Only when a paragraph is opened, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.prefix.length, active?.suffix.length, !!active]);

  const before = active ? splitBlocks(active.prefix) : splitBlocks(content);
  const afterOffset = active ? content.length - active.suffix.length : 0;
  const after = active ? splitBlocks(active.suffix, afterOffset) : [];

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;
    const collapsed = ta.selectionStart === ta.selectionEnd;
    if (e.key === 'Escape') {
      e.preventDefault();
      setEditing(null);
    } else if (e.key === 'ArrowUp' && collapsed && ta.selectionStart === 0 && before.length) {
      e.preventDefault();
      open(before[before.length - 1], 'end');
    } else if (e.key === 'ArrowDown' && collapsed && ta.selectionEnd === ta.value.length && after.length) {
      e.preventDefault();
      open(after[0], 'start');
    }
  };

  const block = (b: Block) => (
    <div
      key={`${b.start}-${b.end}`}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a')) return;
        open(b, 'end');
      }}
      className={`rounded-sm -mx-2 px-2 ${editable ? 'cursor-text hover:bg-surface-2/70' : ''}`}
    >
      <Rendered text={content.slice(b.start, b.end)} />
    </div>
  );

  return (
    <div className="h-full overflow-y-auto bg-surface-2 sm:px-6 sm:py-8">
      <div
        ref={pageRef}
        className="paper mx-auto w-full max-w-[816px] min-h-full sm:min-h-[1056px] bg-white sm:shadow-lg sm:rounded-sm px-5 py-6 sm:px-16 sm:py-14 text-[15px] leading-relaxed flex flex-col"
        onBlur={(e) => {
          // Toolbar buttons keep the focus (see NoteEditor); anywhere else ends the editing.
          if (!pageRef.current?.contains(e.relatedTarget as Node | null)) setEditing(null);
        }}
      >
        {before.map(block)}
        {active && (
          <textarea
            ref={taRef}
            value={text ?? ''}
            onChange={(e) => onChange(active.prefix + (e.target.value ? active.sep : '') + e.target.value + active.suffix)}
            onKeyDown={onKeyDown}
            rows={1}
            aria-label={t('Paragrafı düzenle')}
            placeholder={t('Yazmaya başlayın…')}
            className="block w-full -mx-2 px-2 py-1 my-1 resize-none overflow-hidden bg-surface-2 rounded-sm text-body leading-relaxed font-sans outline-none ring-1 ring-line"
          />
        )}
        {after.map(block)}
        {editable && (
          <button
            type="button"
            onClick={openNew}
            className="flex-1 min-h-24 w-full text-left text-muted text-sm cursor-text active:scale-100"
            aria-label={t('Sona yeni paragraf ekle')}
          >
            {!content.trim() && !active ? t('Yazmaya başlamak için dokunun') : ''}
          </button>
        )}
      </div>
    </div>
  );
}
