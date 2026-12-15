'use client';

import { t as tl, tx } from '@/lib/i18n';
import React, { useState } from 'react';
import { useAppStore, isTaskOverdue, isTransactionOverdue } from '@/store/useAppStore';
import {
  AlertTriangle,
  Clock,
  Calendar,
  X,
  ChevronRight,
  Check,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';
import { formatTurkishDate, formatCurrencyTRY, toLocalDateString } from '@/lib/utils';
import { canView } from '@/lib/corporate';

export const AlertBanner: React.FC = () => {
  const {
    tasks,
    events,
    transactions,
    toggleTask,
    toggleTransactionConfirmation,
    setActiveTab,
    currentUser,
  } = useAppStore();
  // Kurumsal permissions and the sections turned off in Ayarlar.
  const work = canView(currentUser, 'work');

  const [isDismissed, setIsDismissed] = useState(false);

  const todayStr = toLocalDateString();
  const nowTime = new Date().setHours(0, 0, 0, 0);

  // 1. Overdue uncompleted tasks
  const overdueTasks = work ? tasks.filter((t) => isTaskOverdue(t)) : [];

  // 2. Today's pending tasks (a task whose saat already passed is listed as overdue instead)
  const todayTasks = !work ? [] : tasks.filter((t) => {
    if (t.completed || !t.dueDate || isTaskOverdue(t)) return false;
    return t.dueDate === todayStr;
  });

  // 3. Overdue / pending release events
  const overdueEvents = !canView(currentUser, 'calendar') ? [] : events.filter((ev) => {
    if (ev.status === 'yayinlandi') return false;
    return new Date(ev.date).getTime() <= nowTime;
  });

  // 4. Overdue unconfirmed financial transactions
  const overdueTransactions = canView(currentUser, 'finance') ? transactions.filter((t) => isTransactionOverdue(t)) : [];

  const totalAlertCount = overdueTasks.length + todayTasks.length + overdueEvents.length + overdueTransactions.length;

  if (isDismissed || totalAlertCount === 0) return null;

  return (
    <div className="bg-rose-950/60 border border-rose-500/40 rounded-xl sm:rounded-xl p-4 sm:p-5 space-y-3.5 animate-fade-in relative overflow-hidden">
      {/* Top Banner Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-bold text-white tracking-tight">{tl('Geciken & Acil Eylem Bildirimleri')}</h3>
              <span className="bg-rose-950 text-rose-300 text-[10px] font-bold px-2 py-0.5 rounded-full border border-rose-700/60 font-mono">
                {totalAlertCount}{' '}{tl('Bildirim')}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-body mt-0.5">
              {tl('Teslim tarihi geçen görevler veya onaylanmamış finansal ödemeler bulunmaktadır.')}
            </p>
          </div>
        </div>

        <button
          onClick={() => setIsDismissed(true)}
          className="min-h-[38px] min-w-[38px] p-2 rounded-lg bg-surface-2 hover:bg-rose-900/60 text-subtle hover:text-white transition-colors flex items-center justify-center shrink-0"
          title={tl('Bildirimi Gizle')}
          aria-label={tl('Gizle')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Alert Item Cards List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3 pt-1">
        {/* Overdue Financial Items */}
        {overdueTransactions.map((tr) => (
          <div
            key={tr.id}
            className="p-3 bg-rose-950/50/95 border border-rose-600/70 rounded-xl flex items-start justify-between gap-2.5"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-rose-300 uppercase tracking-wider mb-1">
                {tr.type === 'gelir' ? (
                  <TrendingUp className="w-3 h-3 text-emerald-400" />
                ) : (
                  <TrendingDown className="w-3 h-3 text-rose-400" />
                )}
                <span>{tl('Gecikmiş')}{' '}{tr.type === 'gelir' ? tl('Gelir') : tl('Ödeme')}</span>
              </div>
              <h4 className="text-xs font-semibold text-white truncate">{tx(tr.title)}</h4>
              <p className="text-[11px] font-mono font-bold text-rose-300 mt-0.5">
                {tx(formatCurrencyTRY(tr.amount))}
              </p>
            </div>

            <button
              onClick={() => toggleTransactionConfirmation(tr.id)}
              className="min-h-[36px] px-3 py-1.5 bg-brand hover:bg-brand-hover text-white border border-brand-hover rounded-lg text-xs font-bold transition shrink-0 flex items-center gap-1"
              title={tr.type === 'gelir' ? tl('Gelir Geldi (Onayla)') : tl('Gider Ödendi (Onayla)')}
            >
              <Check className="w-3.5 h-3.5" />
              <span className="text-[10px]">{tr.type === 'gelir' ? tl('Tahsil Et') : tl('Öde')}</span>
            </button>
          </div>
        ))}

        {/* Overdue Tasks */}
        {overdueTasks.map((t) => (
          <div
            key={t.id}
            className="p-3 bg-app/90 border border-rose-900/50 rounded-xl flex items-start justify-between gap-2.5"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-rose-400 uppercase tracking-wider mb-1">
                <Clock className="w-3 h-3" />
                <span>{tl('Gecikmiş Görev')}</span>
              </div>
              <h4 className="text-xs font-semibold text-white truncate">{tx(t.title)}</h4>
            </div>

            <button
              onClick={() => toggleTask(t.id)}
              className="min-h-[36px] min-w-[36px] p-2 bg-emerald-950/40 hover:bg-brand text-emerald-300 hover:text-white border border-emerald-800/40 rounded-lg text-xs transition-colors shrink-0 flex items-center justify-center"
              title={tl('Görevi Tamamla')}
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}

        {/* Today's Tasks */}
        {todayTasks.map((t) => (
          <div
            key={t.id}
            className="p-3 bg-surface/90 border border-amber-900/50 rounded-xl flex items-start justify-between gap-2.5"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-400 uppercase tracking-wider mb-1">
                <Calendar className="w-3 h-3" />
                <span>{tl('Bugünün Görevi')}</span>
              </div>
              <h4 className="text-xs font-semibold text-white truncate">{tx(t.title)}</h4>
            </div>

            <button
              onClick={() => toggleTask(t.id)}
              className="min-h-[36px] min-w-[36px] p-2 bg-emerald-950/40 hover:bg-brand text-emerald-300 hover:text-white border border-emerald-800/40 rounded-lg text-xs transition-colors shrink-0 flex items-center justify-center"
              title={tl('Görevi Tamamla')}
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}

        {/* Overdue / Due Today Releases */}
        {overdueEvents.map((ev) => (
          <div
            key={ev.id}
            className="p-3 bg-surface/90 border border-purple-900/50 rounded-xl flex items-start justify-between gap-2.5"
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-purple-400 uppercase tracking-wider mb-1">
                <Calendar className="w-3 h-3" />
                <span>{tl('Bekleyen Yayın (')}{tx(formatTurkishDate(ev.date))})</span>
              </div>
              <h4 className="text-xs font-semibold text-white truncate">{tx(ev.title)}</h4>
            </div>

            <button
              onClick={() => setActiveTab('calendar')}
              className="min-h-[36px] p-1.5 px-2.5 bg-purple-950/40 hover:bg-purple-900/60 text-purple-300 border border-purple-800/40 rounded-lg text-xs transition-colors shrink-0 flex items-center gap-1"
            >
              <span>{tl('Takvim')}</span>
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
