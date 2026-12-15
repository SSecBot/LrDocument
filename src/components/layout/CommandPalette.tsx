'use client';

import { t as tl, tx } from '@/lib/i18n';
import React, { useState, useEffect } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { canEdit, canView } from '@/lib/corporate';
import {
  Search,
  FileText,
  CheckSquare,
  Calendar,
  Wallet,
  Kanban,
  Plus,
} from 'lucide-react';
import { formatCurrencyTRY } from '@/lib/utils';
import { isRoutine } from '@/lib/routines';

export const CommandPalette: React.FC = () => {
  const {
    isCommandPaletteOpen,
    setIsCommandPaletteOpen,
    notes,
    tasks,
    kanbanCards,
    transactions,
    setActiveTab,
    setPreference,
    setActiveNoteId,
    addNote,
    currentUser,
  } = useAppStore();
  // Kurumsal permissions and the sections turned off in Ayarlar.
  const show = {
    notes: canView(currentUser, 'notes'),
    work: canView(currentUser, 'work'),
    calendar: canView(currentUser, 'calendar'),
    finance: canView(currentUser, 'finance'),
  };

  const [query, setQuery] = useState('');

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen(!isCommandPaletteOpen);
      }
      if (e.key === 'Escape' && isCommandPaletteOpen) {
        setIsCommandPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCommandPaletteOpen, setIsCommandPaletteOpen]);

  if (!isCommandPaletteOpen) return null;

  const q = query.toLowerCase().trim();

  const matchingNotes = !show.notes ? [] : notes.filter(n =>
    !q || n.title.toLowerCase().includes(q) || n.tags.some(t => t.toLowerCase().includes(q))
  ).slice(0, 3);

  const matchingKanban = !show.work ? [] : kanbanCards.filter(k =>
    !q || k.title.toLowerCase().includes(q) || k.tags.some(t => t.toLowerCase().includes(q))
  ).slice(0, 3);

  const matchingTransactions = !show.finance ? [] : transactions.filter(t =>
    !q || t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)
  ).slice(0, 3);

  const handleSelectNote = (id: string) => {
    setActiveNoteId(id);
    setActiveTab('notes');
    setIsCommandPaletteOpen(false);
  };

  const handleSelectKanban = () => {
    setPreference('tasksView', 'pano');
    setActiveTab('tasks');
    setIsCommandPaletteOpen(false);
  };

  const handleSelectTasks = () => {
    setPreference('tasksView', 'liste');
    setActiveTab('tasks');
    setIsCommandPaletteOpen(false);
  };

  const handleSelectCalendar = () => {
    setActiveTab('calendar');
    setIsCommandPaletteOpen(false);
  };

  const handleSelectFinance = () => {
    setActiveTab('finance');
    setIsCommandPaletteOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center p-4 pt-[calc(5rem+env(safe-area-inset-top))] animate-fade-in select-none">
      <div
        className="fixed inset-0"
        onClick={() => setIsCommandPaletteOpen(false)}
      />

      <div className="relative w-full max-w-2xl bg-surface border border-line rounded-xl overflow-hidden z-10 flex flex-col max-h-[80vh]">
        {/* Search input header */}
        <div className="p-4 border-b border-line flex items-center gap-3 bg-surface-2">
          <Search className="w-5 h-5 text-emerald-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tl('Notlarda, kanbanda, medyada veya finansta arayın...')}
            className="w-full bg-transparent text-white placeholder-muted text-sm focus:outline-none"
          />
          <kbd className="text-[11px] font-mono bg-surface-3 text-muted px-2 py-0.5 rounded-md border border-line-strong">
            ESC
          </kbd>
        </div>

        {/* Results area */}
        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          {/* Quick Actions */}
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted px-2">{tl('Hızlı İşlemler')}</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              {canEdit(currentUser, 'notes') && <button
                onClick={() => {
                  const id = addNote();
                  handleSelectNote(id);
                }}
                className="flex items-center gap-2 p-2.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs font-semibold text-white transition-colors text-left"
              >
                <Plus className="w-4 h-4 text-emerald-400" />
                <span>{tl('Yeni Not Oluştur')}</span>
              </button>}

              {show.work && <button
                onClick={handleSelectTasks}
                className="flex items-center gap-2 p-2.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs font-semibold text-white transition-colors text-left"
              >
                <CheckSquare className="w-4 h-4 text-sky-400" />
                <span>{tl('Görevleri Aç')}</span>
              </button>}

              {show.work && <button
                onClick={handleSelectKanban}
                className="flex items-center gap-2 p-2.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs font-semibold text-white transition-colors text-left"
              >
                <Kanban className="w-4 h-4 text-emerald-400" />
                <span>{tl('Kanban Panosunu Aç')}</span>
              </button>}
            </div>
          </div>

          {/* Notes */}
          {matchingNotes.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted px-2">{tl('Notlar')}</span>
              <div className="space-y-1 pt-1">
                {matchingNotes.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => handleSelectNote(n.id)}
                    className="w-full flex items-center justify-between p-2.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs text-white transition-colors text-left"
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">{tx(n.title)}</span>
                    </div>
                    <span className="text-[10px] text-muted bg-surface-3 px-2 py-0.5 rounded">
                      {tx(n.folder)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Kanban Cards */}
          {matchingKanban.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted px-2">{tl('Kanban Kartları')}</span>
              <div className="space-y-1 pt-1">
                {matchingKanban.map((k) => (
                  <button
                    key={k.id}
                    onClick={handleSelectKanban}
                    className="w-full flex items-center justify-between p-2.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs text-white transition-colors text-left"
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <Kanban className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">{tx(k.title)}</span>
                    </div>
                    <span className="text-[10px] text-emerald-300 bg-emerald-950/60 px-2 py-0.5 rounded">
                      {tx(k.columnId)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}


          {/* Finance Records */}
          {matchingTransactions.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted px-2">{tl('Finans İşlemleri')}</span>
              <div className="space-y-1 pt-1">
                {matchingTransactions.map((t) => (
                  <button
                    key={t.id}
                    onClick={handleSelectFinance}
                    className="w-full flex items-center justify-between p-2.5 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs text-white transition-colors text-left"
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <Wallet className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">{tx(t.title)}</span>
                    </div>
                    <span className={`text-[11px] font-mono font-bold ${t.type === 'gelir' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {t.type === 'gelir' ? '+' : '-'}{tx(formatCurrencyTRY(t.amount))}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Navigation Links */}
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted px-2">{tl('Modüllere Git')}</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
              {show.work && <button
                onClick={handleSelectKanban}
                className="flex items-center gap-1.5 p-2 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs text-white transition-colors text-left"
              >
                <Kanban className="w-3.5 h-3.5 text-emerald-400" />
                <span>{tl('Kanban (')}{kanbanCards.length})</span>
              </button>}

              {show.work && <button
                onClick={handleSelectTasks}
                className="flex items-center gap-1.5 p-2 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs text-white transition-colors text-left"
              >
                <CheckSquare className="w-3.5 h-3.5 text-amber-400" />
                <span>{tl('Görevler (')}{tasks.filter(t => !t.completed && !isRoutine(t)).length})</span>
              </button>}

              {show.calendar && <button
                onClick={handleSelectCalendar}
                className="flex items-center gap-1.5 p-2 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs text-white transition-colors text-left"
              >
                <Calendar className="w-3.5 h-3.5 text-purple-400" />
                <span>{tl('Takvim')}</span>
              </button>}

              {show.finance && <button
                onClick={handleSelectFinance}
                className="flex items-center gap-1.5 p-2 rounded-lg bg-surface-2 hover:bg-surface-3 text-xs text-white transition-colors text-left"
              >
                <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                <span>{tl('Finans')}</span>
              </button>}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-app border-t border-line flex items-center justify-between text-[11px] text-muted">
          <span>{tl('Gezinmek için arama yapın veya bir modüle tıklayın')}</span>
          <span className="font-mono text-[10px] text-muted">{tl('ESC veya Tıkla ile Kapat')}</span>
        </div>
      </div>
    </div>
  );
};
