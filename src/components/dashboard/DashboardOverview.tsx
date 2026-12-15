'use client';

import { t as tl, tx } from '@/lib/i18n';
import React, { useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { PlatformBadge } from '@/components/ui/Badge';
import { useSortable } from './useSortable';
import { canStep, drop, segments, step, toCol, withCols, type Col } from './layout';
import { AlertBanner } from './AlertBanner';
import { VerificationBanner } from './VerificationBanner';
import { AcademicSummaryWidget, ExchangeWidget, FinanceSummaryWidget, MonthCalendarWidget, PinnedNotesWidget } from './ExtraWidgets';
import { StudentDashboardCard } from '@/components/academic/StudentDashboardCard';
import { StudyDashboardCard } from '@/components/academic/StudyDashboardCard';
import { hasStudentAccess } from '@/lib/access';
import { canEdit, canView, isCorporate } from '@/lib/corporate';
import { customerSummary } from '@/lib/customers';
import { isTransactionActiveOnDate } from '@/lib/recurringFinance';
import { type UserPreferences } from '@/lib/preferences';
import {
  FileText,
  GraduationCap,
  CheckSquare,
  Calendar,
  Wallet,
  Plus,
  ArrowRight,
  Clock,
  Star,
  Building2,
  Pin,
  LayoutGrid,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  EyeOff,
  GripVertical,
  Check,
  RotateCcw,
} from 'lucide-react';
import { ActiveTab, FinanceTransaction } from '@/types';
import { formatTurkishDate, getRelativeTimeTurkish, formatCurrencyTRY, toLocalDateString } from '@/lib/utils';
import { isRoutine } from '@/lib/routines';

type WidgetSetting = UserPreferences['dashboardWidgets'][number];
type WidgetId = WidgetSetting['id'];

/** Genel bakış sections in their default order and visibility. */
const WIDGETS: { id: WidgetId; label: string; hint: string; wide?: boolean; visible: boolean }[] = [
  { id: 'student', label: 'Ders Takibi', hint: 'Bugünkü dersler, devamsızlık ve sınavlar', wide: true, visible: true },
  { id: 'study', label: 'Çalışma takvimi', hint: 'Bugünkü ders çalışma saatleri ve hızlı işaretleme', visible: true },
  { id: 'stats', label: 'Özet kartları', hint: 'Not, görev, takvim ve bakiye sayıları', wide: true, visible: true },
  { id: 'notes', label: 'Son notlar', hint: 'En son düzenlenen notlar', visible: true },
  { id: 'events', label: 'Yaklaşan etkinlikler', hint: 'Takvimdeki sıradaki etkinlikler', visible: true },
  { id: 'tasks', label: 'Yaklaşan görevler', hint: 'Son tarihi yaklaşan veya geçen görevler', visible: false },
  { id: 'payments', label: 'Yaklaşan ödemeler', hint: '30 gün içindeki ödeme ve tahsilatlar', visible: false },
  { id: 'month', label: 'Aylık takvim', hint: 'Ayın etkinlik, görev, ödeme ve sınav günleri', visible: false },
  { id: 'financeSummary', label: 'Finans analizi', hint: 'Bu ayın gelir, gider, birikim oranı ve kategorileri', visible: false },
  { id: 'exchange', label: 'Döviz kurları', hint: 'Canlı dolar / euro kuru ve hızlı çevirici', visible: false },
  { id: 'academic', label: 'Akademik durum', hint: 'Ortalama, devamsızlık uyarıları, sıradaki sınav', visible: false },
  { id: 'pinned', label: 'Sabitlenmiş notlar', hint: 'İğnelediğiniz notlara hızlı erişim', visible: false },
];

/** Saved layout, completed with widgets it does not mention yet (in their default visibility). */
function resolveLayout(saved: WidgetSetting[]): WidgetSetting[] {
  const seen = new Set<string>();
  const out: WidgetSetting[] = [];
  for (const w of saved) {
    if (seen.has(w.id) || !WIDGETS.some((d) => d.id === w.id)) continue;
    seen.add(w.id);
    out.push(w);
  }
  for (const d of WIDGETS) if (!seen.has(d.id)) out.push({ id: d.id, visible: d.visible });
  return out;
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return toLocalDateString(new Date(y, m - 1, d + n));
}

/** Date a transaction is next due within `horizon` days; unpaid past ones keep their (overdue) date. */
function nextDue(t: FinanceTransaction, today: string, horizon: number): string | null {
  const last = addDays(today, horizon);
  if (t.isDebt) return t.amount > 0 && t.date <= last ? t.date : null;
  if (!t.isRecurring) return !t.isConfirmed && t.date <= last ? t.date : null;
  if (t.recurringFrequency === 'gunluk') return null;
  for (let i = 0; i <= horizon; i++) {
    const d = addDays(today, i);
    if (isTransactionActiveOnDate(t, d)) return d;
  }
  return null;
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 6) return tl('İyi geceler');
  if (h < 12) return tl('Günaydın');
  if (h < 18) return tl('İyi günler');
  return tl('İyi akşamlar');
}

function WidgetHeader({ icon: Icon, title, action, onAction }: { icon: React.ElementType; title: string; action: string; onAction: () => void }) {
  return (
    <header className="flex items-center justify-between px-4 h-11 border-b border-line">
      <h2 className="text-sm font-semibold text-fg flex items-center gap-2">
        <Icon className="w-4 h-4 text-subtle" />
        {tx(title)}
      </h2>
      <button onClick={onAction} className="text-xs text-subtle hover:text-fg flex items-center gap-1 h-8">
        {tx(action)} <ArrowRight className="w-3 h-3" />
      </button>
    </header>
  );
}

export const DashboardOverview: React.FC = () => {
  const {
    currentUser,
    notes,
    tasks,
    events,
    transactions,
    customers,
    preferences,
    setActiveTab,
    setPreference,
    setActiveNoteId,
    addNote,
  } = useAppStore();
  const [editing, setEditing] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const todayStr = toLocalDateString();
  const pendingTasks = tasks.filter((t) => !t.completed && !isRoutine(t)).length;
  const futureEvents = events.filter((e) => e.date >= todayStr && e.status !== 'iptal');

  const totalIncome = transactions.filter((t) => t.type === 'gelir').reduce((sum, t) => sum + t.amount, 0);
  // Debt balances (Kredi / borç) are not spending; their payments are recorded as expenses.
  const totalExpense = transactions.filter((t) => t.type === 'gider' && !t.isDebt).reduce((sum, t) => sum + t.amount, 0);
  const netBalance = totalIncome - totalExpense;

  const recentNotes = [...notes]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 4);
  const upcomingEvents = [...futureEvents]
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))
    .slice(0, 4);
  const upcomingTasks = tasks
    .filter((t) => !t.completed && t.dueDate)
    .sort((a, b) => `${a.dueDate} ${a.dueTime ?? '99'}`.localeCompare(`${b.dueDate} ${b.dueTime ?? '99'}`))
    .slice(0, 5);
  const upcomingPayments = transactions
    .map((t) => ({ t, due: nextDue(t, todayStr, 30) }))
    .filter((x): x is { t: FinanceTransaction; due: string } => !!x.due)
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, 5);

  const startNote = () => {
    const id = addNote();
    setActiveNoteId(id);
    setActiveTab('notes');
  };

  const corporate = isCorporate(currentUser);
  const overdueCustomers = customers.filter((c) => customerSummary(c, todayStr).overdueMonths > 0).length;

  const allStats: { key: string; tab: ActiveTab; label: string; value: React.ReactNode; hint: string; icon: React.ElementType }[] = [
    { key: 'notes', tab: 'notes', label: corporate ? tl('Ortak notlar') : tl('Notlar'), value: notes.length, hint: 'toplam', icon: FileText },
    {
      key: 'customers',
      tab: 'customers',
      label: tl('Müşteriler'),
      value: customers.length,
      hint: overdueCustomers ? tl('{overdueCustomers} ödeme gecikti', { overdueCustomers }) : tl('ödemeler güncel'),
      icon: Building2,
    },
    { key: 'tasks', tab: 'tasks', label: tl('Görevler'), value: pendingTasks, hint: 'bekliyor', icon: CheckSquare },
    { key: 'calendar', tab: 'calendar', label: tl('Takvim'), value: futureEvents.length, hint: tl('yaklaşan'), icon: Calendar },
    {
      key: 'finance',
      tab: 'finance',
      label: tl('Net bakiye'),
      value: <span className={netBalance < 0 ? 'text-rose-400' : 'text-emerald-400'}>{tx(formatCurrencyTRY(netBalance))}</span>,
      hint: tl('gelir − gider'),
      icon: Wallet,
    },
  ];
  // Kurumsal: only the modules this person may see.
  const MODULE_OF: Record<string, Parameters<typeof canView>[1]> = {
    notes: 'notes',
    customers: 'customers',
    tasks: 'work',
    calendar: 'calendar',
    finance: 'finance',
  };
  const stats = allStats.filter((s) => canView(currentUser, MODULE_OF[s.key]));

  const firstName = currentUser?.name?.split(' ')[0];
  const studentAccess = hasStudentAccess(currentUser);

  // Widgets this person can have (account type, kurumsal permissions), in the saved order.
  const available: Record<WidgetId, boolean> = {
    student: studentAccess,
    study: studentAccess,
    stats: stats.length > 0,
    notes: canView(currentUser, 'notes'),
    events: canView(currentUser, 'calendar'),
    tasks: canView(currentUser, 'work'),
    payments: canView(currentUser, 'finance'),
    month: true,
    financeSummary: canView(currentUser, 'finance'),
    exchange: true,
    academic: studentAccess,
    pinned: canView(currentUser, 'notes'),
  };
  const fullLayout = resolveLayout(preferences.dashboardWidgets);
  const layout = fullLayout.filter((w) => available[w.id]);
  const saveLayout = (next: WidgetSetting[]) => {
    // Widgets not available now keep their entry, so a later permission change does not lose their place.
    setPreference('dashboardWidgets', [...next, ...fullLayout.filter((w) => !available[w.id])]);
  };
  // A new order of the shown widgets; hidden ones keep their order after them.
  const saveShownOrder = (list: WidgetSetting[]) => {
    if (list !== shown) saveLayout([...list, ...layout.filter((w) => !w.visible)]);
  };
  const toggleWidget = (id: WidgetId) => saveLayout(layout.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w)));
  const dueLabel = (date: string) => (date === todayStr ? tl('Bugün') : date < todayStr ? tl('Gecikti · {v0}', { v0: formatTurkishDate(date) }) : formatTurkishDate(date));
  const dueCls = (date: string) => (date < todayStr ? 'text-rose-400' : date === todayStr ? 'text-amber-300' : 'text-muted');

  const statsWidget = (
    <div className={`grid grid-cols-2 gap-2 ${stats.length >= 5 ? 'sm:grid-cols-3 xl:grid-cols-5' : stats.length === 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
      {stats.map(({ key, tab, label, value, hint, icon: Icon }) => (
        <button
          key={key}
          onClick={() => {
            if (tab === 'tasks') setPreference('tasksView', 'liste');
            setActiveTab(tab);
          }}
          className="text-left bg-surface hover:bg-surface-2 border border-line hover:border-line-strong rounded-lg px-3 py-2.5 transition-colors group"
        >
          <div className="flex items-center justify-between text-muted">
            <span className="text-[11px] font-medium">{tx(label)}</span>
            <Icon className="w-3.5 h-3.5 group-hover:text-subtle transition-colors" />
          </div>
          <div className="mt-1 text-lg font-semibold text-fg tabular-nums truncate">{value}</div>
          <div className="text-[11px] text-muted">{tx(hint)}</div>
        </button>
      ))}
    </div>
  );

  const notesWidget = (
    <section className="bg-surface border border-line rounded-xl h-full">
      <WidgetHeader icon={FileText} title={corporate ? tl('Son ortak notlar') : tl('Son notlar')} action="Tümü" onAction={() => setActiveTab('notes')} />
      {recentNotes.length === 0 ? (
        <div className="px-4 py-8 text-center text-xs text-muted space-y-2">
          <p>{tl('Henüz not yok.')}</p>
          {canEdit(currentUser, 'notes') && (
            <button onClick={startNote} className="text-emerald-400 hover:underline font-medium inline-flex items-center gap-1">
              <Plus className="w-3 h-3" />{' '}{tl('İlk notunu oluştur')}
            </button>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {recentNotes.map((note) => (
            <li key={note.id}>
              <button
                onClick={() => {
                  setActiveNoteId(note.id);
                  setActiveTab('notes');
                }}
                className="w-full text-left px-4 py-2.5 hover:bg-surface-2 transition-colors flex items-center gap-3"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm text-fg truncate">{note.title || tl('Başlıksız not')}</span>
                    {note.isPinned && <Pin className="w-3 h-3 text-amber-400 shrink-0" />}
                    {note.isFavorite && <Star className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-muted">{tx(getRelativeTimeTurkish(note.updatedAt))}</p>
                </div>
                {note.tags[0] && (
                  <span className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded bg-surface-3 text-subtle shrink-0">#{tx(note.tags[0])}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const eventsWidget = (
    <section className="bg-surface border border-line rounded-xl h-full">
      <WidgetHeader icon={Calendar} title={tl('Yaklaşan etkinlikler')} action="Takvim" onAction={() => setActiveTab('calendar')} />
      {upcomingEvents.length === 0 ? (
        <div className="px-4 py-8 text-center text-xs text-muted space-y-2">
          <p>{tl('Yaklaşan etkinlik yok.')}</p>
          <button onClick={() => setActiveTab('calendar')} className="text-emerald-400 hover:underline font-medium inline-flex items-center gap-1">
            <Plus className="w-3 h-3" />{' '}{tl('Etkinlik planla')}
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {upcomingEvents.map((ev) => (
            <li key={ev.id}>
              <button onClick={() => setActiveTab('calendar')} className="w-full text-left px-4 py-2.5 hover:bg-surface-2 transition-colors flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {ev.platform && <PlatformBadge platform={ev.platform} size="sm" />}
                    <span className="text-sm text-fg truncate">{tx(ev.title)}</span>
                  </div>
                  <p className="text-[11px] text-muted flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {ev.date === todayStr ? tl('Bugün') : formatTurkishDate(ev.date)}
                    {ev.time ? ` • ${ev.time}` : ''}
                  </p>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-3 text-subtle shrink-0">
                  {ev.eventType === 'yayin' ? tl('Yayın') : ev.eventType === 'gorev' ? tl('Görev') : tl('Özel gün')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const tasksWidget = (
    <section className="bg-surface border border-line rounded-xl h-full">
      <WidgetHeader
        icon={CheckSquare}
        title={tl('Yaklaşan görevler')}
        action="Görevler"
        onAction={() => {
          setPreference('tasksView', 'liste');
          setActiveTab('tasks');
        }}
      />
      {upcomingTasks.length === 0 ? (
        <p className="px-4 py-8 text-center text-xs text-muted">{tl('Son tarihi olan bekleyen görev yok.')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {upcomingTasks.map((t) => (
            <li key={t.id}>
              <button onClick={() => setActiveTab('tasks')} className="w-full text-left px-4 py-2.5 hover:bg-surface-2 transition-colors">
                <span className="block text-sm text-fg truncate">{t.title || tl('Başlıksız görev')}</span>
                <span className={`text-[11px] flex items-center gap-1 ${dueCls(t.dueDate!)}`}>
                  <Clock className="w-3 h-3" /> {tx(dueLabel(t.dueDate!))}
                  {t.dueTime ? ` · ${t.dueTime}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const paymentsWidget = (
    <section className="bg-surface border border-line rounded-xl h-full">
      <WidgetHeader icon={Wallet} title={tl('Yaklaşan ödemeler')} action="Finans" onAction={() => setActiveTab('finance')} />
      {upcomingPayments.length === 0 ? (
        <p className="px-4 py-8 text-center text-xs text-muted">{tl('30 gün içinde bekleyen ödeme veya tahsilat yok.')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {upcomingPayments.map(({ t, due }) => (
            <li key={t.id}>
              <button onClick={() => setActiveTab('finance')} className="w-full text-left px-4 py-2.5 hover:bg-surface-2 transition-colors flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <span className="block text-sm text-fg truncate">{tx(t.title)}</span>
                  <span className={`text-[11px] flex items-center gap-1 ${dueCls(due)}`}>
                    <Clock className="w-3 h-3" /> {tx(dueLabel(due))}
                    {t.isDebt ? tl(' · kredi / borç') : t.isRecurring ? ' · tekrarlayan' : ''}
                  </span>
                </div>
                <span className={`text-xs tabular-nums shrink-0 ${t.type === 'gelir' ? 'text-emerald-400' : 'text-rose-300'}`}>
                  {t.type === 'gelir' ? '+' : '−'}
                  {tx(formatCurrencyTRY(t.amount))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const widgetContent: Record<WidgetId, React.ReactNode> = {
    student: <StudentDashboardCard />,
    study: <StudyDashboardCard />,
    stats: statsWidget,
    notes: notesWidget,
    events: eventsWidget,
    tasks: tasksWidget,
    payments: paymentsWidget,
    month: <MonthCalendarWidget />,
    financeSummary: <FinanceSummaryWidget />,
    exchange: <ExchangeWidget />,
    academic: <AcademicSummaryWidget />,
    pinned: <PinnedNotesWidget />,
  };
  const shown = layout.filter((w) => w.visible);
  const hiddenWidgets = layout.filter((w) => !w.visible);
  const isWide = (id: string) => !!WIDGETS.find((d) => d.id === id)?.wide;
  const moveShown = (id: WidgetId, dir: -1 | 1) => saveShownOrder(step(shown, id, dir, isWide));
  const moveToCol = (id: WidgetId, col: Col) => saveShownOrder(toCol(shown, id, col, isWide));
  const sortable = useSortable(shown, saveShownOrder, scrollRef, (list, id, hit) => drop(list, id, hit, isWide));
  const ordered = editing ? sortable.order : shown;
  const placed = withCols(ordered, isWide);
  const listIndex = new Map(placed.map((w, i) => [w.id, i]));
  const def = (id: WidgetId) => WIDGETS.find((d) => d.id === id)!;

  const renderItem = (w: WidgetSetting) => {
    const label = tx(def(w.id).label);
    const dragging = sortable.draggingId === w.id;
    return (
      <div
        key={w.id}
        ref={editing ? sortable.itemRef(w.id) : undefined}
        // On a phone the columns are one list: `order` keeps the list order there.
        style={isWide(w.id) ? undefined : { order: listIndex.get(w.id) }}
        className={`min-w-0 ${
          editing ? `relative rounded-xl outline-1 outline-dashed outline-offset-4 ${dragging ? 'outline-brand shadow-2xl shadow-black/50' : 'outline-line-strong'}` : ''
        }`}
      >
        {editing && (
          <div className="flex items-center gap-1 mb-2">
            <button
              {...sortable.handleProps(w.id)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault();
                  moveToCol(w.id, e.key === 'ArrowLeft' ? 'left' : 'right');
                  return;
                }
                const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                if (!dir) return;
                e.preventDefault();
                moveShown(w.id, dir);
              }}
              aria-label={tl('{label}: sürükleyerek ya da ok tuşlarıyla taşıyın', { label })}
              className={`min-w-0 h-9 pl-1.5 pr-3 flex items-center gap-1.5 rounded-lg border text-xs font-medium select-none transition-colors ${
                dragging ? 'cursor-grabbing bg-surface-3 border-brand text-fg' : 'cursor-grab bg-surface-2 border-line-strong text-body hover:bg-surface-3'
              }`}
            >
              <GripVertical className="w-4 h-4 text-muted shrink-0" />
              <span className="truncate">{label}</span>
            </button>
            <span className="flex-1" />
            <button
              onClick={() => moveShown(w.id, -1)}
              disabled={!canStep(ordered, w.id, -1, isWide)}
              aria-label={tl('{label} yukarı taşı', { label })}
              className="w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-lg text-muted hover:text-fg hover:bg-surface-2 disabled:opacity-30"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              onClick={() => moveShown(w.id, 1)}
              disabled={!canStep(ordered, w.id, 1, isWide)}
              aria-label={tl('{label} aşağı taşı', { label })}
              className="w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-lg text-muted hover:text-fg hover:bg-surface-2 disabled:opacity-30"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
            {!isWide(w.id) && (
              <button
                onClick={() => moveToCol(w.id, w.col === 'right' ? 'left' : 'right')}
                aria-label={w.col === 'right' ? tl('{label} sola taşı', { label }) : tl('{label} sağa taşı', { label })}
                className="hidden lg:inline-flex w-9 h-9 shrink-0 items-center justify-center rounded-lg text-muted hover:text-fg hover:bg-surface-2"
              >
                {w.col === 'right' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
            )}
            <button
              onClick={() => toggleWidget(w.id)}
              aria-label={tl('{label}: gizle', { label })}
              title={tl('Gizle')}
              className="w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-lg border border-line text-subtle hover:text-rose-300 hover:border-rose-800 hover:bg-rose-950/30"
            >
              <EyeOff className="w-4 h-4" />
            </button>
          </div>
        )}
        {/* While arranging, the cards are a picture of themselves: nothing inside reacts. */}
        <div inert={editing} className={editing ? 'pointer-events-none select-none' : undefined}>
          {widgetContent[w.id]}
        </div>
      </div>
    );
  };

  return (
    <div ref={scrollRef} className="flex-1 overflow-y-auto bg-app p-4 sm:p-5 lg:p-6">
      <div className="max-w-6xl mx-auto space-y-4">
        <VerificationBanner />
        <AlertBanner />

        {/* Greeting + quick actions */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs text-muted">{tx(formatTurkishDate(todayStr))}</p>
            <h1 className="text-lg sm:text-xl font-semibold text-fg">
              {tx(greeting())}
              {firstName ? `, ${firstName}` : ''}
            </h1>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
            {canEdit(currentUser, 'notes') && (
              <button
                onClick={startNote}
                className="shrink-0 h-9 px-3.5 bg-brand hover:bg-brand-hover active:bg-brand-active text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" />
                {tl('Yeni not')}
              </button>
            )}
            {studentAccess && (
              <button
                onClick={() => setActiveTab('academic')}
                className="shrink-0 h-9 px-3.5 bg-surface-2 hover:bg-surface-3 border border-line text-body text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <GraduationCap className="w-4 h-4 text-subtle" />
                {tl('Ders Takibi')}
              </button>
            )}
            {canView(currentUser, 'work') && (
              <button
                onClick={() => setActiveTab('tasks')}
                className="shrink-0 h-9 px-3.5 bg-surface-2 hover:bg-surface-3 border border-line text-body text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <CheckSquare className="w-4 h-4 text-subtle" />
                {tl('Görev')}
              </button>
            )}
            {canView(currentUser, 'finance') && (
              <button
                onClick={() => setActiveTab('finance')}
                className="shrink-0 h-9 px-3.5 bg-surface-2 hover:bg-surface-3 border border-line text-body text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <Wallet className="w-4 h-4 text-subtle" />
                {tl('İşlem')}
              </button>
            )}
            <button
              onClick={() => setEditing((v) => !v)}
              aria-pressed={editing}
              className={`shrink-0 h-9 px-3 border text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors ${
                editing ? 'bg-brand hover:bg-brand-hover border-brand text-white font-semibold' : 'bg-surface-2 hover:bg-surface-3 border-line text-body'
              }`}
              title={editing ? tl('Düzenlemeyi bitir') : tl('Genel bakıştaki bölümleri sürükleyerek sırala, gizle ya da ekle')}
            >
              {editing ? <Check className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4 text-subtle" />}
              {editing ? tl('Bitti') : tl('Düzenle')}
            </button>
          </div>
        </div>

        {editing && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-subtle" role="status">
            <span className="flex items-center gap-1.5">
              <GripVertical className="w-4 h-4 text-muted shrink-0" />
              {tl('Bölümleri tutamaçtan sürükleyip istediğiniz sütuna ve sıraya bırakın; göz düğmesiyle gizleyin.')}
            </span>
            <button
              onClick={() => setPreference('dashboardWidgets', [])}
              className="h-8 px-2.5 rounded-lg border border-line hover:bg-surface-2 text-subtle hover:text-fg flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {tl('Varsayılana dön')}
            </button>
          </div>
        )}

        <div className="flex flex-col gap-3 sm:gap-4">
          {segments(placed, isWide).map((seg, n) => {
            if ('wide' in seg) return renderItem(seg.wide);
            const all = [...seg.left, ...seg.right].sort((a, b) => listIndex.get(a.id)! - listIndex.get(b.id)!);
            const lastId = all[all.length - 1].id;
            return (
              // Two independent columns on a wide screen; on a phone `contents` makes them one list.
              <div key={`band-${n}`} className="flex flex-col gap-3 sm:gap-4 lg:grid lg:grid-cols-2 lg:gap-4">
                {(['left', 'right'] as const).map((col) => (
                  <div key={col} ref={editing ? sortable.zoneRef(col, lastId) : undefined} className="contents lg:flex lg:flex-col lg:gap-4 lg:min-w-0">
                    {seg[col].map(renderItem)}
                    {editing && seg[col].length === 0 && (
                      <div className="hidden lg:flex flex-1 min-h-32 items-center justify-center rounded-xl border border-dashed border-line text-xs text-muted">
                        {tl('Bölümü buraya sürükleyin')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
          {shown.length === 0 && !editing && (
            <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-xs text-muted">
              {tl('Tüm bölümler gizli.')}{' '}
              <button onClick={() => setEditing(true)} className="text-emerald-400 hover:underline font-medium">
                {tl('Bölüm ekle')}
              </button>
            </div>
          )}
        </div>

        {editing && hiddenWidgets.length > 0 && (
          <section className="rounded-xl border border-dashed border-line-strong p-3 sm:p-4" aria-label={tl('Gizli bölümler')}>
            <h2 className="text-xs font-semibold text-subtle mb-2">{tl('Gizli bölümler: eklemek için dokunun')}</h2>
            <div className="flex flex-wrap gap-2">
              {hiddenWidgets.map((w) => (
                <button
                  key={w.id}
                  onClick={() => toggleWidget(w.id)}
                  title={tx(def(w.id).hint)}
                  className="h-9 px-3 rounded-lg bg-surface-2 hover:bg-surface-3 active:scale-[0.97] border border-line text-xs text-body flex items-center gap-1.5 transition-[transform,background-color]"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-400" />
                  {tx(def(w.id).label)}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

    </div>
  );
};
