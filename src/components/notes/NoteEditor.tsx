'use client';

import { t as tl, tx } from '@/lib/i18n';
import { thrownError } from '@/lib/errors';
import React, { useEffect, useLayoutEffect, useState, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useNow } from '@/components/academic/useNow';
import { Note } from '@/types';
import { canEdit } from '@/lib/corporate';
import { applyOrder } from '@/lib/preferences';
import { flushPendingMutations, useAppStore } from '@/store/useAppStore';
import { KatexPreview } from './KatexPreview';
import { MathSymbolBar } from './MathDrawer';
import { WritingDrawer } from './WritingDrawer';
import { WRITING_KEYS, writingStats, type WritingTool } from '@/lib/writingTools';
import { NoteDownloadMenu } from './NoteDownloadMenu';
import { SpreadsheetEditor } from './SpreadsheetEditor';
import { PdfViewer } from './PdfViewer';
import { NotePage } from './NotePage';
import { ColorMarkMenu } from './ColorMarkMenu';
import { insertText, replaceAll, wrapSelection as wrapTextarea } from '@/lib/textareaEdit';
import { notePdfBytes } from '@/lib/noteExport';
import { Modal } from '@/components/ui/Modal';
import { pdfToText } from '@/lib/noteImport';
import {
  FileText,
  Loader2,
  Eye,
  Edit3,
  Star,
  Pin,
  Trash2,
  Copy,
  CheckSquare,
  Tag,
  Folder,
  Calendar,
  Sigma,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  PenLine,
  BookOpen,
} from 'lucide-react';
import { formatTurkishDate } from '@/lib/utils';
import { confirmDelete } from '@/components/ui/ConfirmDialog';

interface NoteEditorProps {
  note: Note;
  onBack?: () => void;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({ note, onBack }) => {
  const {
    updateNote,
    deleteNote,
    toggleFavoriteNote,
    togglePinNote,
    folders,
    addTask,
    setActiveTab,
    addToast,
    preferences,
    setPreference,
    systemSettings,
    currentUser,
    addNote,
    setActiveNoteId,
    remoteEdits,
  } = useAppStore();
  // Kurumsal: members with view-only access to Ortak Notlar read the note, they cannot change it.
  const editable = canEdit(currentUser, 'notes');

  // Opens in the editor; Sayfa (Word gibi) and Önizleme are one click away.
  const [viewMode, setViewMode] = useState<'edit' | 'page' | 'preview'>(editable ? 'edit' : 'preview');
  // Önizleme: the formatted text as on screen, or the A4 PDF it downloads as (like a PDF in Drive).
  const [previewKind, setPreviewKind] = useState<'standard' | 'pdf'>('standard');
  // Tablo notları: Excel görünümü (beyaz) ya da uygulamanın koyu görünümü.
  const [excelLook, setExcelLook] = useState(true);
  const [pdfBytes, setPdfBytes] = useState<{ content: string; data: Uint8Array } | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const showPdf = (note.kind ?? 'text') === 'text' && viewMode === 'preview' && previewKind === 'pdf';
  useEffect(() => {
    if (!showPdf || pdfBytes?.content === note.title + '\u0000' + note.content) return;
    // Rebuilt shortly after typing stops (a teammate may be editing while this is open).
    const timer = setTimeout(() => {
      const key = note.title + '\u0000' + note.content;
      notePdfBytes(note)
        .then((data) => {
          setPdfBytes({ content: key, data });
          setPdfError(null);
        })
        .catch((err) => setPdfError(thrownError(err, tl('PDF görünümü hazırlanamadı.'))));
    }, pdfBytes ? 600 : 0);
    return () => clearTimeout(timer);
  }, [showPdf, note, pdfBytes]);
  const kind = note.kind ?? 'text';
  const isText = kind === 'text';
  // PDF note → "Metne dönüştür" (printed or handwritten text) creates a separate text note.
  const [convertBytes, setConvertBytes] = useState<Uint8Array | null>(null);
  const [converting, setConverting] = useState<string | null>(null);
  const convertPdf = async (handwriting: boolean) => {
    const data = convertBytes;
    setConvertBytes(null);
    if (!data) return;
    setConverting(tl('Hazırlanıyor…'));
    try {
      const notes: string[] = [];
      const text = await pdfToText(data, notes, (p) =>
        setConverting(p.stage === 'ocr' ? tl('Sayfa {page}/{pages} okunuyor… %{v2}', { page: p.page, pages: p.pages, v2: Math.round(p.progress * 100) }) : p.stage === 'hazirlik' ? tl('Metin tanıma hazırlanıyor…') : tl('Sayfa {page}/{pages}', { page: p.page, pages: p.pages }))
      , handwriting);
      if (!text.trim()) throw new Error(tl('PDF’te okunabilir yazı bulunamadı.'));
      const id = addNote({ title: `${note.title} (metin)`, content: text.slice(0, 200_000), folder: note.folder });
      setActiveNoteId(id);
      addToast({ type: notes.length ? 'warning' : 'success', title: tl('Metin notu oluşturuldu'), message: notes.join(' ') || tl('PDF’teki yazı yeni bir nota aktarıldı.') });
    } catch (err) {
      addToast({ type: 'error', title: tl('Metne dönüştürülemedi'), message: thrownError(err) });
    } finally {
      setConverting(null);
    }
  };
  // Kitap görünümü (tablet / computer): the preview flows into two columns and turns like pages.
  const [wide, setWide] = useState(() => typeof window === 'undefined' || window.innerWidth >= 768);
  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const bookRef = useRef<HTMLDivElement>(null);
  const BOOK_GAP = 64;
  const turnPage = (dir: 1 | -1) => {
    const el = bookRef.current;
    if (el) el.scrollBy({ left: dir * (el.clientWidth + BOOK_GAP), behavior: 'smooth' });
  };
  const symbolsOpen = preferences.mathDrawerOpen;
  const writingOpen = preferences.writingDrawerOpen;
  const [newTagInput, setNewTagInput] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // The text field the toolbars act on: the editor, or the paragraph open in Sayfa görünümü.
  const lastField = useRef<HTMLTextAreaElement | null>(null);
  const currentField = () => {
    const ta = lastField.current;
    return ta?.isConnected && !ta.readOnly ? ta : textareaRef.current;
  };
  const wrapMarks = (before: string, after: string) => {
    const ta = currentField();
    if (!ta || !editable) {
      addToast({ type: 'info', title: tl('Önce yazıyı seçin'), message: tl('Renk vermek istediğiniz yazıyı seçin ya da bir paragrafa dokunun.') });
      return;
    }
    wrapTextarea(ta, before, after, tl('metin'));
  };

  // Kurumsal live editing: a teammate's saved change replaces the content while this note is open.
  // Keep the caret where it was (shifted by the inserted / removed text before it).
  const prevContent = useRef(note.content);
  const localContent = useRef(note.content);
  const selection = useRef({ start: 0, end: 0 });
  useLayoutEffect(() => {
    const old = prevContent.current;
    const next = note.content;
    prevContent.current = next;
    if (next === localContent.current) return;
    localContent.current = next;
    const ta = textareaRef.current;
    if (!ta || document.activeElement !== ta) return;
    let p = 0;
    while (p < old.length && p < next.length && old[p] === next[p]) p++;
    const shift = next.length - old.length;
    const adjust = (i: number) => (i <= p ? i : Math.max(p, i + shift));
    ta.setSelectionRange(adjust(selection.current.start), adjust(selection.current.end));
  }, [note.content]);

  const remote = remoteEdits[`note:${note.id}`];
  const now = useNow(2000);
  const remoteLive = !!remote && now.getTime() - remote.at < 6000;

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    localContent.current = e.target.value;
    prevContent.current = e.target.value;
    updateNote(note.id, { content: e.target.value });
  };

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    updateNote(note.id, { title: e.target.value });
  };

  const handleInsertLatex = (latex: string) => {
    const textarea = currentField();
    if (!textarea) {
      updateNote(note.id, { content: note.content + '\n' + latex });
      return;
    }
    insertText(textarea, latex);
  };

  /** Yazım araçları: applies a roman / tez tool at the caret (at the end when the editor is hidden). */
  const applyTool = (tool: WritingTool) => {
    if (!editable) return;
    const field = currentField();
    if (field && field !== textareaRef.current) {
      // A paragraph open in Sayfa görünümü: the tool works on that paragraph.
      const r = tool.apply(field.value, field.selectionStart, field.selectionEnd);
      replaceAll(field, r.text, r.start, r.end);
      return;
    }
    const ta = textareaRef.current;
    const text = ta ? ta.value : note.content;
    const start = ta ? ta.selectionStart : text.length;
    const end = ta ? ta.selectionEnd : text.length;
    const result = tool.apply(text, start, end);
    localContent.current = result.text;
    prevContent.current = result.text;
    if (ta) {
      // Render the new text now and place the caret right away, so fast typing continues there.
      flushSync(() => updateNote(note.id, { content: result.text }));
      ta.focus();
      ta.setSelectionRange(result.start, result.end);
      selection.current = { start: result.start, end: result.end };
      return;
    }
    updateNote(note.id, { content: result.text });
    setViewMode('edit');
    setTimeout(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(result.start, result.end);
    }, 0);
  };


  // Klavye kısayolları: Ctrl/⌘+B kalın, +I italik, +S hemen kaydet, +Shift+E düzenle/önizleme.
  const handleEditorKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 's') {
      e.preventDefault();
      flushPendingMutations();
      addToast({ type: 'success', title: tl('Kaydedildi') });
    } else if (key === 'e' && e.shiftKey) {
      e.preventDefault();
      setViewMode((m) => (m === 'preview' ? 'edit' : 'preview'));
    } else if (!e.shiftKey && (key === 'b' || key === 'i') && e.target instanceof HTMLTextAreaElement && editable) {
      e.preventDefault();
      const mark = key === 'b' ? '**' : '*';
      wrapTextarea(e.target, mark, mark, tl('metin'));
    } else if (e.shiftKey && WRITING_KEYS[key] && e.target instanceof HTMLTextAreaElement) {
      // Yazım araçları: Ctrl+Shift+B bölüm, +H sahne, +D diyalog, +F dipnot, +Q alıntı.
      e.preventDefault();
      applyTool(WRITING_KEYS[key]);
    }
  };

  const handleAddTag = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && newTagInput.trim()) {
      e.preventDefault();
      const tag = newTagInput.trim();
      if (!note.tags.includes(tag)) {
        updateNote(note.id, { tags: [...note.tags, tag] });
      }
      setNewTagInput('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    updateNote(note.id, { tags: note.tags.filter(t => t !== tagToRemove) });
  };

  const handleCopyMarkdown = () => {
    navigator.clipboard.writeText(note.content);
    addToast({ type: 'success', title: tl('Panoya Kopyalandı'), message: tl('Markdown içeriği kopyalandı.') });
  };

  const handleCreateTaskFromNote = () => {
    addTask({
      title: tl('"{title}" notunu incele ve geliştir', { title: note.title }),
      completed: false,
      priority: systemSettings.tasks.defaultPriority,
      linkedNoteId: note.id,
    });
    setActiveTab('tasks');
  };

  const stats = writingStats(note.content);
  const wordCount = stats.words;
  const charCount = note.content.length;

  return (
    <div
      className="flex-1 flex flex-col h-full bg-app overflow-hidden relative"
      onKeyDown={handleEditorKeys}
      onFocus={(e) => {
        if (e.target instanceof HTMLTextAreaElement) lastField.current = e.target;
      }}
      // Toolbar and drawer buttons do not take the focus, so the selection they act on stays.
      onMouseDownCapture={(e) => {
        if (lastField.current?.isConnected && (e.target as HTMLElement).closest('button') && !(e.target as HTMLElement).closest('.paper')) e.preventDefault();
      }}
    >
      {/* Top action bar */}
      <div className="flex items-center justify-between px-3.5 sm:px-6 py-3 border-b border-line bg-surface gap-3 flex-wrap">
        <div className="kb-hide flex items-center gap-2 flex-1 min-w-[200px]">
          {onBack && (
            <button
              onClick={onBack}
              className="md:hidden min-h-[38px] min-w-[38px] p-2 bg-surface-2 hover:bg-surface-3 active:bg-surface-4 border border-line-strong rounded-lg text-body flex items-center justify-center transition-colors shrink-0"
              title={tl('Not Listesine Dön')}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}

          <input
            type="text"
            value={note.title}
            onChange={handleTitleChange}
            readOnly={!editable}
            placeholder={tl('Not Başlığı...')}
            className="text-base sm:text-lg font-bold text-white bg-transparent border-b border-transparent hover:border-line-strong focus:border-brand focus:outline-none px-1 py-0.5 w-full transition-colors truncate"
          />
        </div>

        {/* View Mode Toggle & Action Buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          {/* Symbol drawer toggle (the drawer opens as a strip below this bar) */}
          {isText && editable && viewMode !== 'preview' && <ColorMarkMenu onWrap={wrapMarks} />}

          {isText && viewMode !== 'preview' && (
          <button
            onClick={() => setPreference('mathDrawerOpen', !symbolsOpen)}
            aria-expanded={symbolsOpen}
            className={`min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 border rounded-md text-xs font-medium transition-colors ${
              symbolsOpen ? 'bg-surface-4 border-line-strong text-fg' : 'bg-surface-2 border-line-strong text-body hover:text-fg'
            }`}
            title={symbolsOpen ? tl('Sembol çekmecesini kapat') : tl('Sembol çekmecesini aç')}
          >
            <Sigma className="w-4 h-4" />
            <span className="hidden sm:inline">{tl('Semboller')}</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${symbolsOpen ? 'rotate-180' : ''}`} />
          </button>
          )}

          {isText && editable && viewMode !== 'preview' && (
          <button
            onClick={() => setPreference('writingDrawerOpen', !writingOpen)}
            aria-expanded={writingOpen}
            className={`min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 border rounded-md text-xs font-medium transition-colors ${
              writingOpen ? 'bg-surface-4 border-line-strong text-fg' : 'bg-surface-2 border-line-strong text-body hover:text-fg'
            }`}
            title={tl('Yazım araçları: roman ve tez yazarken kısayollar')}
          >
            <PenLine className="w-4 h-4" />
            <span className="hidden sm:inline">{tl('Yazım')}</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${writingOpen ? 'rotate-180' : ''}`} />
          </button>
          )}

          {kind === 'table' && (
            <div className="flex bg-surface-2 p-1 rounded-lg border border-line-strong" role="group" aria-label={tl('Tablo görünümü')}>
              {([true, false] as const).map((excel) => (
                <button
                  key={String(excel)}
                  onClick={() => setExcelLook(excel)}
                  aria-pressed={excelLook === excel}
                  className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${excelLook === excel ? 'bg-surface-4 text-fg' : 'text-subtle hover:text-white'}`}
                >
                  {excel ? tl('Excel') : tl('Koyu')}
                </button>
              ))}
            </div>
          )}

          {/* View switches */}
          {isText && (
          <div className="kb-hide flex bg-surface-2 p-1 rounded-lg border border-line-strong">
            <button
              onClick={() => setViewMode('edit')}
              className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors ${
                viewMode === 'edit' ? 'bg-surface-4 text-fg font-medium' : 'text-subtle hover:text-white'
              }`}
              title={tl('Yalnızca Editör')}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{tl('Editör')}</span>
            </button>
            <button
              onClick={() => setViewMode('page')}
              className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors ${
                viewMode === 'page' ? 'bg-surface-4 text-fg font-medium' : 'text-subtle hover:text-white'
              }`}
              title={tl('Sayfa görünümü: not Word’deki gibi sayfada görünür; düzenlemek için bir paragrafa dokunun')}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{tl('Sayfa')}</span>
            </button>
            <button
              onClick={() => setViewMode('preview')}
              className={`min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors ${
                viewMode === 'preview' ? 'bg-surface-4 text-fg font-medium' : 'text-subtle hover:text-white'
              }`}
              title={tl('Yalnızca Önizleme')}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{tl('Önizleme')}</span>
            </button>
          </div>
          )}

          {/* Pin & Favorite */}
          {editable && (
            <>
          <button
            onClick={() => togglePinNote(note.id)}
            className={`kb-hide min-h-[38px] min-w-[38px] p-2 rounded-xl border transition-colors flex items-center justify-center ${
              note.isPinned
                ? 'bg-amber-950/40 border-amber-600/50 text-amber-300'
                : 'bg-surface-2 border-line-strong text-subtle hover:text-white'
            }`}
            title={note.isPinned ? tl('Sabitlemeyi Kaldır') : tl('Başa Sabitle')}
          >
            <Pin className="w-4 h-4" />
          </button>

          <button
            onClick={() => toggleFavoriteNote(note.id)}
            className={`kb-hide min-h-[38px] min-w-[38px] p-2 rounded-xl border transition-colors flex items-center justify-center ${
              note.isFavorite
                ? 'bg-amber-950/40 border-amber-600/50 text-amber-400 fill-amber-400'
                : 'bg-surface-2 border-line-strong text-subtle hover:text-white'
            }`}
            title={note.isFavorite ? tl('Favorilerden Çıkar') : tl('Favorilere Ekle')}
          >
            <Star className={`w-4 h-4 ${note.isFavorite ? 'fill-amber-400' : ''}`} />
          </button>
            </>
          )}

          {/* Quick Actions */}
          {isText && (
          <button
            onClick={handleCopyMarkdown}
            className="kb-hide min-h-[38px] min-w-[38px] p-2 bg-surface-2 hover:bg-surface-3 border border-line-strong text-subtle hover:text-white rounded-lg transition-colors flex items-center justify-center"
            title={tl('Markdown İçeriğini Kopyala')}
          >
            <Copy className="w-4 h-4" />
          </button>
          )}

          <span className="kb-hide contents"><NoteDownloadMenu note={note} /></span>

          {viewMode !== 'preview' && (
          <button
            onClick={handleCreateTaskFromNote}
            className="kb-hide hidden lg:flex min-h-[38px] px-2.5 py-1.5 bg-surface-2 hover:bg-surface-3 border border-line-strong text-body rounded-lg text-xs font-medium items-center gap-1.5 transition-colors"
            title={tl('Bu not için görev ekle')}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>{tl('Görev Oluştur')}</span>
          </button>
          )}

          {editable && (
          <button
            onClick={async () => {
              if (!(await confirmDelete(`"${note.title || 'Başlıksız not'}" notu`))) return;
              deleteNote(note.id);
              if (onBack) onBack();
            }}
            className="kb-hide min-h-[38px] min-w-[38px] p-2 bg-surface-2 hover:bg-rose-950/40 border border-line-strong hover:border-rose-800 text-subtle hover:text-rose-300 rounded-lg transition-colors flex items-center justify-center"
            title={tl('Notu Sil')}
          >
            <Trash2 className="w-4 h-4" />
          </button>
          )}
        </div>
      </div>

      {/* Metadata bar: Folder, Tags, Dates */}
      <div className="kb-hide flex items-center gap-2.5 sm:gap-3 px-4 sm:px-6 py-2 bg-surface border-b border-line text-xs text-subtle flex-wrap">
        {/* Folder Select */}
        <div className="flex items-center gap-1.5">
          <Folder className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <select
            value={note.folder}
            onChange={(e) => updateNote(note.id, { folder: e.target.value })}
            disabled={!editable}
            className="bg-surface-2 text-body border border-line-strong rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-brand min-h-[34px]"
          >
            <option value="">{tl('Klasörsüz')}</option>
            {applyOrder(folders, preferences.folderOrder).map(f => (
              <option key={f.id} value={f.id}>
                {tx(f.name)}
              </option>
            ))}
            {!!note.folder && !folders.some((f) => f.id === note.folder) && <option value={note.folder}>{tl('Silinmiş klasör')}</option>}
          </select>
        </div>

        {/* Tags */}
        <div className="flex items-center gap-1.5 flex-wrap flex-1">
          <Tag className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          {note.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 bg-surface-2 border border-line-strong px-2 py-0.5 rounded text-[11px] text-body"
            >
              #{tx(tag)}
              {editable && (
              <button
                onClick={() => handleRemoveTag(tag)}
                className="text-muted hover:text-rose-400 ml-0.5"
              >
                ×
              </button>
              )}
            </span>
          ))}
          {editable && (
          <input
            type="text"
            value={newTagInput}
            onChange={(e) => setNewTagInput(e.target.value)}
            onKeyDown={handleAddTag}
            placeholder={tl('+ Etiket ekle (Enter)')}
            className="bg-transparent border border-dashed border-line-strong focus:border-brand rounded-lg px-2 py-1 text-[11px] text-body focus:outline-none w-28 min-h-[32px]"
          />
          )}
        </div>

        {/* Updated Date */}
        {remote && (
          <div className="flex items-center gap-1.5 text-[11px] text-subtle" role="status" aria-live="polite">
            <span className={`w-1.5 h-1.5 rounded-full ${remoteLive ? 'bg-emerald-400 animate-pulse' : 'bg-surface-4'}`} aria-hidden="true" />
            {remoteLive ? tl('{by} düzenliyor', { by: remote.by }) : tl('Son değişiklik: {by}', { by: remote.by })}
          </div>
        )}
        <div className="hidden sm:flex items-center gap-1 text-[11px] text-muted">
          <Calendar className="w-3 h-3" />
          <span>{tl('Son düzenleme:')}{' '}{tx(formatTurkishDate(note.updatedAt))}</span>
        </div>
      </div>

      {isText && viewMode !== 'preview' && symbolsOpen && <MathSymbolBar onInsertLatex={handleInsertLatex} />}
      {isText && editable && viewMode !== 'preview' && writingOpen && <WritingDrawer onApply={applyTool} />}

      {kind === 'table' && (
        <div className={`flex-1 min-h-0 ${excelLook ? 'sheet-excel' : ''}`}>
          <SpreadsheetEditor value={note.content} readOnly={!editable} onChange={(json) => updateNote(note.id, { content: json })} />
        </div>
      )}
      {kind === 'pdf' && (
        <div className="flex-1 min-h-0">
          {note.fileId ? (
            <PdfViewer fileId={note.fileId} onConvert={editable ? setConvertBytes : undefined} />
          ) : (
            <p className="p-6 text-sm text-muted">{tl('PDF dosyası bulunamadı.')}</p>
          )}
          {converting && (
            <p className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-2 rounded-lg bg-surface border border-line text-xs text-body shadow-lg" aria-live="polite">
              {tx(converting)}
            </p>
          )}
        </div>
      )}
      <Modal isOpen={!!convertBytes} onClose={() => setConvertBytes(null)} title={tl('Metne dönüştür')} subtitle={tl('PDF’teki yazı yeni bir metin notuna aktarılır; PDF olduğu gibi kalır.')} maxWidth="max-w-md">
        <div className="grid gap-2">
          <button onClick={() => convertPdf(false)} className="text-left p-3 rounded-lg border border-line hover:border-brand hover:bg-surface-2">
            <span className="block text-sm text-fg font-medium">{tl('Basılı yazı')}</span>
            <span className="block text-xs text-muted">{tl('Bilgisayarda yazılmış veya taranmış belgeler')}</span>
          </button>
          <button onClick={() => convertPdf(true)} className="text-left p-3 rounded-lg border border-line hover:border-brand hover:bg-surface-2">
            <span className="block text-sm text-fg font-medium">{tl('El yazısı')}</span>
            <span className="block text-xs text-muted">{tl('Elle yazılmış notların fotoğrafı / taraması. Okunaklı yazıda en iyi sonucu verir; sonucu kontrol edin.')}</span>
          </button>
        </div>
      </Modal>

      {/* Main editor / preview content area */}
      {isText && (
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
        {/* Editor Column */}
        {viewMode === 'edit' && (
          <div className="flex flex-col h-full w-full">
            <div className="kb-hide px-4 py-2 bg-surface border-b border-line text-[11px] font-medium text-muted">{tl('Markdown ve formül')}</div>
            <textarea
              ref={textareaRef}
              value={note.content}
              onChange={handleContentChange}
              onSelect={(e) => {
                selection.current = { start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd };
              }}
              readOnly={!editable}
              placeholder={tl('Notunuzu buraya yazın... Matematik formülleri için $..$ veya $$..$$ kullanın.')}
              className="flex-1 w-full p-4 sm:p-5 bg-app text-fg font-mono text-sm leading-relaxed resize-none focus:outline-none overflow-y-auto selection:bg-brand selection:text-white"
            />
          </div>
        )}

        {viewMode === 'page' && (
          <div className="flex-1 min-h-0 w-full">
            <NotePage content={note.content} editable={editable} onChange={(content) => updateNote(note.id, { content })} />
          </div>
        )}

        {/* Önizleme: standart ya da PDF */}
        {viewMode === 'preview' && (
          <div className="flex flex-col h-full bg-app overflow-hidden w-full">
            <div className="px-3 sm:px-4 py-1.5 bg-surface border-b border-line flex items-center justify-between gap-2 sticky top-0 z-10">
              <div className="flex bg-surface-2 p-0.5 rounded-md border border-line-strong" role="group" aria-label={tl('Önizleme türü')}>
                {(['standard', 'pdf'] as const).map((k) => (
                  <button
                    key={k}
                    onClick={() => setPreviewKind(k)}
                    aria-pressed={previewKind === k}
                    className={`h-7 px-2.5 rounded text-[11px] font-medium transition-colors ${previewKind === k ? 'bg-surface-4 text-fg' : 'text-subtle hover:text-fg'}`}
                  >
                    {k === 'standard' ? tl('Standart') : tl('PDF')}
                  </button>
                ))}
              </div>

              <span className="flex items-center gap-1 text-[11px] text-muted">
                {previewKind === 'standard' && wide && preferences.pdfSpread && (
                  <>
                    <button onClick={() => turnPage(-1)} className="w-7 h-7 rounded-md inline-flex items-center justify-center hover:bg-surface-2 hover:text-fg" aria-label={tl('Önceki sayfa')}>
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button onClick={() => turnPage(1)} className="w-7 h-7 rounded-md inline-flex items-center justify-center hover:bg-surface-2 hover:text-fg" aria-label={tl('Sonraki sayfa')}>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
                {previewKind === 'standard' && wide && (
                  <button
                    onClick={() => setPreference('pdfSpread', !preferences.pdfSpread)}
                    aria-pressed={preferences.pdfSpread}
                    className={`h-7 px-2 rounded-md inline-flex items-center gap-1 hover:bg-surface-2 hover:text-fg ${preferences.pdfSpread ? 'bg-surface-2 text-fg' : ''}`}
                    title={tl('Kitap görünümü: metin kitap gibi iki sayfa yan yana gösterilir')}
                  >
                    <BookOpen className="w-3.5 h-3.5" />{' '}{tl('Kitap')}
                  </button>
                )}
                <span className="ml-1">
                  {wordCount} kelime • {charCount} karakter
                </span>
              </span>
            </div>

            {/* Content view */}
            {previewKind === 'pdf' ? (
              <div className="flex-1 min-h-0">
                {pdfError ? (
                  <p className="p-6 text-sm text-rose-300">{tx(pdfError)}</p>
                ) : pdfBytes ? (
                  <PdfViewer data={pdfBytes.data} />
                ) : (
                  <div className="flex items-center justify-center h-40 text-muted gap-2 text-sm" role="status">
                    <Loader2 className="w-4 h-4 animate-spin" />{' '}{tl('PDF hazırlanıyor…')}
                  </div>
                )}
              </div>
            ) : wide && preferences.pdfSpread ? (
              <div className="flex-1 min-h-0 px-6 py-6 sm:px-10">
                <div
                  ref={bookRef}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight' || e.key === 'PageDown') {
                      e.preventDefault();
                      turnPage(1);
                    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
                      e.preventDefault();
                      turnPage(-1);
                    }
                  }}
                  className="book-columns h-full overflow-x-auto overflow-y-hidden focus:outline-none"
                  style={{ columnGap: BOOK_GAP }}
                  aria-label={tl('Kitap görünümü (sağ / sol ok tuşlarıyla sayfa çevirin)')}
                >
                  <KatexPreview content={note.content} />
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 sm:p-5">
                <KatexPreview content={note.content} />
              </div>
            )}
          </div>
        )}
      </div>

      )}

      {/* Footer stats bar */}
      {isText && (
      <div className="kb-hide flex items-center justify-between px-4 sm:px-6 py-2 border-t border-line bg-surface text-xs text-muted">
        <div className="flex items-center gap-3 sm:gap-4 text-[11px]">
          <span>{wordCount} kelime</span>
          <span>{charCount} karakter</span>
          {wordCount > 0 && (
            <span className="hidden sm:inline" title={tl('Yaklaşık: sayfa başına 250 kelime, dakikada 200 kelime okuma')}>
              ≈ {stats.pages} sayfa · {stats.minutes} dk okuma
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-muted text-[11px]">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
          <span>{tl('Otomatik kaydedilir')}</span>
        </div>
      </div>
      )}

    </div>
  );
};
