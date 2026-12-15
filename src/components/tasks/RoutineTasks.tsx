'use client';

import { t as tl, tx } from '@/lib/i18n';
import React, { useState } from 'react';
import { Check, Clock, Pencil, Plus, Repeat, Timer, Trash2, X } from 'lucide-react';
import { confirmDelete } from '@/components/ui/ConfirmDialog';
import { useAppStore } from '@/store/useAppStore';
import { canEdit } from '@/lib/corporate';
import { formatDuration } from '@/lib/academic/study';
import { DURATIONS, WEEKDAYS, WEEKDAY_SHORT, endTime, isDoneFor, isDueOn, parseDays, repeatLabel, type Repeat as RepeatKind } from '@/lib/routines';
import { toLocalDateString } from '@/lib/utils';
import type { Task } from '@/types';

interface Draft {
  id?: string;
  title: string;
  repeat: RepeatKind;
  days: number[];
  time: string;
  /** Minutes; 0 = not set. */
  duration: number;
}
const EMPTY: Draft = { title: '', repeat: 'gunluk', days: [], time: '', duration: 0 };

/**
 * Görevler › Düzenli görevler: what has to be done every day or every week. Ticking one marks it
 * done for today (once-a-week ones: for this week); it comes back on its next day by itself.
 */
export function RoutineTasks({ routines }: { routines: Task[] }) {
  const { addTask, updateTask, deleteTask, currentUser, systemSettings } = useAppStore();
  const editable = canEdit(currentUser, 'work');
  const today = toLocalDateString();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showOthers, setShowOthers] = useState(false);

  const byTime = (a: Task, b: Task) => (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99') || a.title.localeCompare(b.title, 'tr');
  const todays = routines.filter((r) => isDueOn(r, today)).sort(byTime);
  const others = routines.filter((r) => !isDueOn(r, today)).sort(byTime);
  const doneCount = todays.filter((r) => isDoneFor(r, today)).length;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !draft.title.trim()) return;
    const fields = {
      title: draft.title.trim(),
      repeat: draft.repeat,
      repeatDays: draft.repeat === 'haftalik' && draft.days.length ? draft.days.join(',') : undefined,
      dueTime: draft.time || undefined,
      durationMin: draft.duration || undefined,
    };
    if (draft.id) updateTask(draft.id, fields);
    else addTask({ ...fields, completed: false, priority: systemSettings.tasks.defaultPriority });
    setDraft(null);
  };

  const row = (r: Task, due: boolean) => {
    const done = due && isDoneFor(r, today);
    return (
      <li key={r.id} className="flex items-center gap-3 px-3 sm:px-4 py-2.5">
        <button
          onClick={() => updateTask(r.id, { doneOn: done ? undefined : today })}
          disabled={!editable || !due}
          role="checkbox"
          aria-checked={done}
          aria-label={done ? tl('{v0}: yapılmadı olarak işaretle', { v0: r.title }) : tl('{v0}: yapıldı olarak işaretle', { v0: r.title })}
          className={`w-6 h-6 shrink-0 rounded-full border flex items-center justify-center transition-[transform,background-color,border-color] duration-150 active:scale-90 disabled:active:scale-100 ${
            done ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-line-strong text-transparent hover:border-emerald-500'
          } ${!due ? 'opacity-40' : ''}`}
        >
          <Check className="w-3.5 h-3.5" strokeWidth={3} />
        </button>
        <div className="flex-1 min-w-0">
          <p className={`text-sm truncate transition-colors ${done ? 'text-muted line-through' : 'text-fg'}`}>{r.title || tl('Başlıksız görev')}</p>
          <p className="text-[11px] text-muted flex items-center gap-1.5">
            <Repeat className="w-3 h-3 shrink-0" />
            {repeatLabel(r, tx)}
            {r.dueTime && (
              <>
                <span aria-hidden="true">·</span>
                <Clock className="w-3 h-3 shrink-0" />
                {r.durationMin ? `${r.dueTime}–${endTime(r.dueTime, r.durationMin)}` : r.dueTime}
              </>
            )}
            {!!r.durationMin && (
              <>
                <span aria-hidden="true">·</span>
                {!r.dueTime && <Timer className="w-3 h-3 shrink-0" />}
                {formatDuration(r.durationMin)}
              </>
            )}
          </p>
        </div>
        {editable && (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={() => setDraft({ id: r.id, title: r.title, repeat: r.repeat ?? 'gunluk', days: parseDays(r.repeatDays), time: r.dueTime ?? '', duration: r.durationMin ?? 0 })}
              aria-label={tl('{v0}: düzenle', { v0: r.title })}
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-muted hover:text-fg hover:bg-surface-2"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={async () => (await confirmDelete(tl('"{title}" görevi', { title: r.title }))) && deleteTask(r.id)}
              aria-label={tl('{v0}: sil', { v0: r.title })}
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-muted hover:text-rose-300 hover:bg-rose-950/30"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </li>
    );
  };

  return (
    <section className="bg-surface border border-line rounded-xl" aria-labelledby="routines-title">
      <header className="flex items-center justify-between gap-3 px-3 sm:px-4 py-3 border-b border-line">
        <div className="min-w-0">
          <h3 id="routines-title" className="text-sm font-semibold text-fg flex items-center gap-2">
            <Repeat className="w-4 h-4 text-emerald-400" />
            {tl('Düzenli görevler')}
          </h3>
          <p className="text-[11px] text-muted mt-0.5">
            {todays.length
              ? tl('Bugün {v0} / {v1} yapıldı', { v0: doneCount, v1: todays.length })
              : tl('Her gün ya da her hafta yapılacakları buraya yazın; işaretleriniz ertesi gün kendiliğinden yenilenir.')}
          </p>
        </div>
        {editable && !draft && (
          <button
            onClick={() => setDraft(EMPTY)}
            className="shrink-0 min-h-[36px] px-3 rounded-lg bg-surface-2 hover:bg-surface-3 border border-line-strong text-xs font-medium text-body flex items-center gap-1.5 active:scale-[0.97] transition-[transform,background-color]"
          >
            <Plus className="w-4 h-4" />
            {tl('Ekle')}
          </button>
        )}
      </header>

      {draft && (
        <form onSubmit={save} className="px-3 sm:px-4 py-3 border-b border-line space-y-3 bg-surface-2/40">
          <input
            autoFocus
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            placeholder={tl('Örn. İlaçları al, haftalık rapor, spor')}
            maxLength={200}
            className="w-full min-h-[40px] bg-surface border border-line-strong focus:border-brand rounded-lg px-3 text-sm text-fg placeholder-muted focus:outline-none"
            aria-label={tl('Düzenli görev')}
          />
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-surface p-1 rounded-lg border border-line-strong" role="radiogroup" aria-label={tl('Sıklık')}>
              {(['gunluk', 'haftalik'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={draft.repeat === k}
                  onClick={() => setDraft({ ...draft, repeat: k })}
                  className={`min-h-[32px] px-3 text-xs font-medium rounded-md transition-colors ${draft.repeat === k ? 'bg-surface-4 text-fg' : 'text-subtle hover:text-fg'}`}
                >
                  {k === 'gunluk' ? tl('Her gün') : tl('Her hafta')}
                </button>
              ))}
            </div>
            <label className="min-h-[40px] flex items-center gap-1.5 bg-surface border border-line-strong rounded-lg px-2.5 text-xs text-subtle">
              <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <input
                type="time"
                value={draft.time}
                onChange={(e) => setDraft({ ...draft, time: e.target.value })}
                className="bg-transparent text-xs text-fg focus:outline-none w-[76px]"
                aria-label={tl('Saat (isteğe bağlı)')}
              />
              {draft.time && (
                <button type="button" onClick={() => setDraft({ ...draft, time: '' })} aria-label={tl('Saati kaldır')} className="text-muted hover:text-fg">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </label>
            <label className="min-h-[40px] flex items-center gap-1.5 bg-surface border border-line-strong rounded-lg px-2.5 text-xs text-subtle">
              <Timer className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <select
                value={draft.duration}
                onChange={(e) => setDraft({ ...draft, duration: Number(e.target.value) })}
                className="bg-transparent text-xs text-fg focus:outline-none"
                aria-label={tl('Süre (isteğe bağlı)')}
              >
                <option value={0}>{tl('Süre yok')}</option>
                {[...new Set([...DURATIONS, ...(draft.duration ? [draft.duration] : [])])]
                  .sort((a, b) => a - b)
                  .map((m) => (
                    <option key={m} value={m}>
                      {formatDuration(m)}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          {draft.repeat === 'haftalik' && (
            <div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={tl('Günler')}>
                {WEEKDAYS.map((d) => {
                  const on = draft.days.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setDraft({ ...draft, days: on ? draft.days.filter((x) => x !== d) : [...draft.days, d].sort() })}
                      className={`w-11 h-9 rounded-lg border text-xs font-medium transition-colors ${
                        on ? 'bg-brand border-brand text-white' : 'bg-surface border-line-strong text-subtle hover:text-fg'
                      }`}
                    >
                      {tx(WEEKDAY_SHORT[d])}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted mt-1.5">
                {draft.days.length ? tl('Seçtiğiniz her gün listede çıkar.') : tl('Gün seçmezseniz haftada bir kez, istediğiniz gün yapılır.')}
              </p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDraft(null)} className="h-9 px-3 rounded-lg border border-line text-xs text-subtle hover:text-fg hover:bg-surface-2">
              {tl('İptal')}
            </button>
            <button
              type="submit"
              disabled={!draft.title.trim()}
              className="h-9 px-4 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold disabled:opacity-40"
            >
              {draft.id ? tl('Kaydet') : tl('Ekle')}
            </button>
          </div>
        </form>
      )}

      {todays.length > 0 && <ul className="divide-y divide-line">{todays.map((r) => row(r, true))}</ul>}
      {routines.length === 0 && !draft && editable && (
        <div className="px-4 py-5 text-center">
          <button onClick={() => setDraft(EMPTY)} className="text-xs text-emerald-400 hover:underline font-medium inline-flex items-center gap-1">
            <Plus className="w-3 h-3" />
            {tl('İlk düzenli görevi ekle')}
          </button>
        </div>
      )}
      {others.length > 0 && (
        <div className="border-t border-line">
          <button
            onClick={() => setShowOthers((v) => !v)}
            aria-expanded={showOthers}
            className="w-full px-3 sm:px-4 py-2 text-left text-[11px] text-subtle hover:text-fg"
          >
            {showOthers ? tl('Diğer günlerdekileri gizle') : tl('Diğer günlerdekiler ({v0})', { v0: others.length })}
          </button>
          {showOthers && <ul className="divide-y divide-line border-t border-line">{others.map((r) => row(r, false))}</ul>}
        </div>
      )}
    </section>
  );
}
