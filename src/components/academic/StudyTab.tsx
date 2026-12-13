'use client';

import { t, tx } from '@/lib/i18n';
import type { AcademicUpdate } from './useAcademicData';
import React, { useState } from 'react';
import { AlertTriangle, Bell, BellOff, Check, Clock, Minus, Plus, Trash2, X } from 'lucide-react';
import type { AcademicData, Course, StudyLog, StudySession, Term } from '@/lib/academic/types';
import { DAYS, DAYS_SHORT, hasCalendar, newId } from '@/lib/academic/grading';
import {
  STUDY_WARN_RATIO,
  courseStudyStats,
  formatDuration,
  overlaps,
  pastOccurrences,
  slotMinutes,
  studySessionsOf,
  studyWarning,
  toMinutes,
} from '@/lib/academic/study';
import { formatTurkishDate, toLocalDateString } from '@/lib/utils';
import { Modal } from '@/components/ui/Modal';
import { confirmDelete } from '@/components/ui/ConfirmDialog';
import { Card, CardHeader, EmptyState, Progress, Stat, btnGhost, btnPrimary, btnSecondary, inputCls, labelCls } from './ui';
import { useNow } from './useNow';

interface Props {
  data: AcademicData;
  term: Term;
  courses: Course[];
  update: AcademicUpdate;
}

type Mark = 'done' | 'partial' | 'missed';

/**
 * Ders Takibi › Çalışma takvimi: the student picks weekly study slots for each course of the term
 * (the courses come from the ders programı). Each slot sends a notification when it starts and when
 * it ends; afterwards the student marks it. Study outside the plan can be added as extra study. At
 * least %60 of the term's plan must be studied: more than %40 of it missed → a warning with the hours
 * to add to later sessions.
 */
export function StudyTab({ data, term, courses, update }: Props) {
  const now = useNow(30_000);
  const today = toLocalDateString(now);
  const nowInfo = { date: today, minutes: now.getHours() * 60 + now.getMinutes() };
  const sessions = studySessionsOf(data, term.id);
  const stats = courseStudyStats(data, term, courses, nowInfo);
  const reminders = data.study?.reminders !== false;
  const [adding, setAdding] = useState<string | null>(null);
  const [partial, setPartial] = useState<{ session: StudySession; date: string } | null>(null);
  const [makeup, setMakeup] = useState<Course | null>(null);

  const setStudy = (fn: (s: NonNullable<AcademicData['study']>) => NonNullable<AcademicData['study']>, undo?: { title: string; message?: string }) =>
    update((d) => ({ ...d, study: fn(d.study ?? { sessions: [], logs: [] }) }), undo);

  const mark = (session: StudySession, date: string, status: Mark, minutes?: number) =>
    setStudy((s) => ({
      ...s,
      logs: [
        ...s.logs.filter((l) => !(l.sessionId === session.id && l.date === date)),
        { sessionId: session.id, courseId: session.courseId, date, status, ...(status === 'partial' ? { minutes } : {}) },
      ],
    }));

  const removeSession = async (session: StudySession, course: Course) => {
    if (!(await confirmDelete(t('{v0} {v1} {start}–{end} çalışması', { v0: course.code || course.name, v1: DAYS[session.day], start: session.start, end: session.end }), t('Bu saatin geçmiş kayıtları da silinir.')))) return;
    setStudy((s) => ({ ...s, sessions: s.sessions.filter((x) => x.id !== session.id), logs: s.logs.filter((l) => l.sessionId !== session.id) }), {
      title: t('Çalışma saati silindi'),
      message: `${course.code || course.name} ${DAYS[session.day]} ${session.start}–${session.end}`,
    });
  };

  const totals = stats.reduce(
    (acc, s) => ({
      weekly: acc.weekly + s.weeklyMinutes,
      planned: acc.planned + s.plannedMinutes,
      studied: acc.studied + s.studiedMinutes,
      deficit: acc.deficit + s.deficitMinutes,
    }),
    { weekly: 0, planned: 0, studied: 0, deficit: 0 }
  );
  const warnings = stats.filter((s) => s.warn);
  const unmarked = stats.flatMap((s) => s.unmarked.map((u) => ({ ...u, course: s.course }))).sort((a, b) => b.date.localeCompare(a.date) || b.session.start.localeCompare(a.session.start));
  const courseOf = (id: string) => courses.find((c) => c.id === id);

  if (courses.length === 0) {
    return (
      <Card>
        <CardHeader title={t('Ders çalışma takvimi')} />
        <EmptyState title={t('Bu dönemde ders yok')} text={t('Önce Program sekmesinden derslerinizi ekleyin; dersler buraya kendiliğinden gelir, siz de her ders için çalışma gün ve saatlerini seçersiniz.')} />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <Stat label={t('Haftalık plan')} value={formatDuration(totals.weekly)} hint={t('{length} çalışma saati', { length: sessions.length })} />
        <Stat label={t('Bu dönem çalışılan')} value={formatDuration(totals.studied)} hint={totals.planned ? t('planlanan {duration}', { duration: formatDuration(totals.planned) }) : t('henüz çalışma geçmedi')} tone={totals.studied ? 'good' : undefined} />
        <Stat label={t('Eksik')} value={formatDuration(totals.deficit)} hint={t('ileriki çalışmalara eklenmeli')} tone={totals.deficit ? 'warn' : undefined} />
        <Stat label={t('Uyarı')} value={warnings.length} hint={t('dönemde en az %{v0} çalışılmalı', { v0: Math.round((1 - STUDY_WARN_RATIO) * 100) })} tone={warnings.length ? 'bad' : 'good'} />
      </div>

      {warnings.length > 0 && (
        <div className="rounded-xl border border-rose-800/60 bg-rose-950/40 p-3.5 space-y-2" role="alert">
          {warnings.map((w) => (
            <div key={w.course.id} className="flex flex-col sm:flex-row sm:items-center gap-2">
              <p className="text-xs text-rose-200 flex items-start gap-2 flex-1">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-px" />
                <span>{tx(studyWarning(w))}</span>
              </p>
              <button className={`${btnSecondary} self-start sm:self-auto`} onClick={() => setMakeup(w.course)}>
                <Plus className="w-3.5 h-3.5" />{' '}{t('Takvim dışı çalışma ekle')}
              </button>
            </div>
          ))}
        </div>
      )}

      {unmarked.length > 0 && (
        <Card>
          <CardHeader title={t('İşaretlenmeyen çalışmalar ({length})', { length: unmarked.length })} icon={<Clock className="w-4 h-4 text-amber-400" />} />
          <p className="px-4 pt-3 text-[11px] text-muted">{t('İşaretlenmeyen çalışma “yapılmadı” sayılır. Çalıştıysanız işaretleyin.')}</p>
          <ul className="divide-y divide-line">
            {unmarked.slice(0, 12).map(({ session, date, course }) => (
              <li key={`${session.id}-${date}`} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: course.color }} />
                  <p className="text-sm text-fg truncate">
                    {tx(course.code || course.name)}
                    <span className="text-[11px] text-muted ml-2 tabular-nums">
                      {date === today ? t('Bugün') : formatTurkishDate(date)} · {tx(session.start)}–{tx(session.end)}
                    </span>
                  </p>
                </div>
                <MarkButtons onMark={(m) => (m === 'partial' ? setPartial({ session, date }) : mark(session, date, m))} />
              </li>
            ))}
          </ul>
          {unmarked.length > 12 && <p className="px-4 pb-3 text-[11px] text-muted">ve {unmarked.length - 12}{' '}{t('çalışma daha (ders listesinden işaretleyebilirsiniz).')}</p>}
        </Card>
      )}

      <Card>
        <CardHeader
          title={t('Haftalık çalışma programı')}
          action={
            <button
              className={btnGhost}
              onClick={() => setStudy((s) => ({ ...s, reminders: !reminders }))}
              aria-pressed={reminders}
              title={t('Çalışma başlarken ve biterken bildirim')}
            >
              {reminders ? <Bell className="w-4 h-4 text-emerald-400" /> : <BellOff className="w-4 h-4" />}
              <span className="hidden sm:inline">{reminders ? t('Bildirimler açık') : t('Bildirimler kapalı')}</span>
            </button>
          }
        />
        {sessions.length === 0 ? (
          <EmptyState title={t('Henüz çalışma saati yok')} text={t('Aşağıdaki derslerden “Çalışma saati ekle” ile her hafta aynı gün ve saatte tekrarlanan çalışmalarınızı belirleyin.')} />
        ) : (
          <StudyWeek sessions={sessions} courseOf={courseOf} today={today} nowMinutes={nowInfo.minutes} />
        )}
        <p className="px-4 py-2.5 border-t border-line text-[11px] text-muted">
          {reminders
            ? t('Çalışma vakti geldiğinde ve bittiğinde telefonunuza / bilgisayarınıza bildirim gelir (Ayarlar › Bildirimler’den bu cihazda bildirimleri açın).')
            : t('Çalışma bildirimleri kapalı.')}
          {hasCalendar(term) ? t(' Dönem: {v0} – {v1}.', { v0: formatTurkishDate(term.start), v1: formatTurkishDate(term.end) }) : ''}
        </p>
      </Card>

      <Card>
        <CardHeader title={t('Dersler ({length})', { length: courses.length })} />
        <ul className="divide-y divide-line">
          {stats.map((s) => (
            <li key={s.course.id} className="px-4 py-3 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.course.color }} />
                <p className="text-sm text-fg truncate flex-1 min-w-0">
                  {s.course.code && <span className="text-muted mr-1.5">{tx(s.course.code)}</span>}
                  {tx(s.course.name)}
                </p>
                <span className="text-[11px] text-muted whitespace-nowrap">haftada {tx(formatDuration(s.weeklyMinutes))}</span>
              </div>

              {(s.plannedMinutes > 0 || s.makeupMinutes > 0) && (
                <div className="space-y-1">
                  {s.plannedMinutes > 0 && <Progress value={Math.min(s.studiedMinutes, s.plannedMinutes)} max={s.plannedMinutes} state={s.warn ? 'over' : s.ratio > STUDY_WARN_RATIO / 2 ? 'warn' : 'ok'} />}
                  <p className={`text-[11px] ${s.warn ? 'text-rose-300' : 'text-muted'}`}>
                    {s.plannedMinutes > 0
                      ? t('{studied} / {planned} çalışıldı', { studied: formatDuration(s.studiedMinutes), planned: formatDuration(s.plannedMinutes) })
                      : t('{studied} çalışıldı', { studied: formatDuration(s.studiedMinutes) })}
                    {s.deficitMinutes > 0 ? t(' · {deficit} eksik (dönem planının %{ratio}’i)', { deficit: formatDuration(s.deficitMinutes), ratio: Math.round(s.ratio * 100) }) : ''}
                    {s.makeupMinutes > 0 ? t(' · {extra} takvim dışı', { extra: formatDuration(s.makeupMinutes) }) : ''}
                  </p>
                  {s.termMinutes > 0 && !s.warn && (
                    <p className="text-[11px] text-muted">
                      {t('Dönem planı {total} · en fazla {limit} eksik kalabilir · kalan {left}', {
                        total: formatDuration(s.termMinutes),
                        limit: formatDuration(Math.floor(s.termMinutes * STUDY_WARN_RATIO)),
                        left: formatDuration(s.allowanceMinutes),
                      })}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {s.sessions
                  .slice()
                  .sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))
                  .map((session) => (
                    <span key={session.id} className="inline-flex items-center gap-1 h-8 pl-2.5 pr-1 rounded-md bg-surface-2 border border-line text-xs text-body tabular-nums">
                      {tx(DAYS_SHORT[session.day])} {tx(session.start)}–{tx(session.end)}
                      <button onClick={() => removeSession(session, s.course)} className="w-6 h-6 rounded inline-flex items-center justify-center text-muted hover:text-rose-400" aria-label={t('{v0} {start} çalışmasını sil', { v0: DAYS[session.day], start: session.start })}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                {adding === s.course.id ? null : (
                  <button className={btnGhost} onClick={() => setAdding(s.course.id)}>
                    <Plus className="w-3.5 h-3.5" />{' '}{t('Çalışma saati ekle')}
                  </button>
                )}
                <button className={btnGhost} onClick={() => setMakeup(s.course)} title={t('Çalışma takvimi dışında çalıştığınız süreyi ekleyin')}>
                  <Plus className="w-3.5 h-3.5" />{' '}{t('Takvim dışı çalışma ekle')}
                </button>
              </div>

              {adding === s.course.id && (
                <AddSlot
                  course={s.course}
                  existing={sessions}
                  courses={courses}
                  onCancel={() => setAdding(null)}
                  onAdd={(slot) => {
                    setStudy((st) => ({ ...st, sessions: [...st.sessions, { ...slot, id: newId(), termId: term.id, courseId: s.course.id, since: today }] }));
                    setAdding(null);
                  }}
                />
              )}

              <History
                stats={s}
                term={term}
                now={nowInfo}
                logs={data.study?.logs ?? []}
                onMark={(session, date, m) => (m === 'partial' ? setPartial({ session, date }) : mark(session, date, m))}
                onRemoveExtra={(log) =>
                  setStudy((st) => ({ ...st, logs: st.logs.filter((l) => !(l.status === 'makeup' && l.courseId === log.courseId && l.date === log.date && l.minutes === log.minutes)) }), {
                    title: t('Takvim dışı çalışma silindi'),
                    message: `${s.course.code || s.course.name} · ${formatTurkishDate(log.date)} · ${formatDuration(log.minutes ?? 0)}`,
                  })
                }
              />
            </li>
          ))}
        </ul>
      </Card>

      <PartialModal
        target={partial}
        onClose={() => setPartial(null)}
        onSave={(minutes) => {
          if (partial) mark(partial.session, partial.date, minutes >= slotMinutes(partial.session) ? 'done' : 'partial', minutes);
          setPartial(null);
        }}
      />
      <MakeupModal
        course={makeup}
        deficit={stats.find((s) => s.course.id === makeup?.id)?.deficitMinutes ?? 0}
        today={today}
        onClose={() => setMakeup(null)}
        onSave={(log) => {
          setStudy((st) => ({ ...st, logs: [...st.logs, log] }));
          setMakeup(null);
        }}
      />
    </div>
  );
}

function MarkButtons({ onMark, current }: { onMark: (m: Mark) => void; current?: StudyLog['status'] }) {
  const cls = (on: boolean, tone: string) => `h-8 px-2.5 rounded-md text-xs inline-flex items-center gap-1 border transition-colors ${on ? tone : 'border-line bg-surface-2 text-body hover:bg-surface-3'}`;
  return (
    <div className="flex items-center gap-1 shrink-0">
      <button className={cls(current === 'done', 'border-emerald-600 bg-emerald-500/15 text-emerald-300')} onClick={() => onMark('done')}>
        <Check className="w-3.5 h-3.5" />{' '}{t('Çalıştım')}
      </button>
      <button className={cls(current === 'partial', 'border-amber-600 bg-amber-500/15 text-amber-300')} onClick={() => onMark('partial')}>
        <Minus className="w-3.5 h-3.5" />{' '}{t('Kısmen')}
      </button>
      <button className={cls(current === 'missed', 'border-rose-700 bg-rose-500/15 text-rose-300')} onClick={() => onMark('missed')}>
        <X className="w-3.5 h-3.5" />{' '}{t('Çalışmadım')}
      </button>
    </div>
  );
}

/** Weekly view of the study slots (like the ders programı). */
export function StudyWeek({ sessions, courseOf, today, nowMinutes }: { sessions: StudySession[]; courseOf: (id: string) => Course | undefined; today: string; nowMinutes: number }) {
  const used = new Set(sessions.map((s) => s.day));
  const days = [0, 1, 2, 3, 4, ...(used.has(5) ? [5] : []), ...(used.has(6) ? [6] : [])];
  const todayIndex = (new Date(`${today}T12:00:00`).getDay() + 6) % 7;
  const byDay = (day: number) => sessions.filter((s) => s.day === day).sort((a, b) => a.start.localeCompare(b.start));
  return (
    <div className="grid grid-cols-1 md:gap-px md:bg-line md:[grid-template-columns:repeat(var(--days),minmax(0,1fr))]" style={{ ['--days' as string]: days.length }}>
      {days.map((day) => (
        <div key={day} className={`bg-surface min-w-0 ${byDay(day).length === 0 ? 'hidden md:block' : ''}`}>
          <div className={`px-3 py-2 text-xs font-semibold border-b border-line md:text-center ${day === todayIndex ? 'text-emerald-400' : 'text-subtle'}`}>
            <span className="md:hidden">{tx(DAYS[day])}</span>
            <span className="hidden md:inline">{tx(DAYS_SHORT[day])}</span>
          </div>
          <div className="p-2 space-y-1.5 md:min-h-[100px]">
            {byDay(day).length === 0 ? (
              <p className="text-[11px] text-muted px-1 py-1 md:text-center">—</p>
            ) : (
              byDay(day).map((s) => {
                const course = courseOf(s.courseId);
                const live = day === todayIndex && nowMinutes >= toMinutes(s.start) && nowMinutes < toMinutes(s.end);
                return (
                  <div key={s.id} className={`rounded-lg bg-surface-2 border-l-[3px] px-2.5 py-1.5 ${live ? 'ring-1 ring-emerald-500/60' : ''}`} style={{ borderLeftColor: course?.color }}>
                    <p className="text-[11px] text-muted tabular-nums">
                      {tx(s.start)}–{tx(s.end)} {live && <span className="text-emerald-400 font-medium">{t('· şimdi')}</span>}
                    </p>
                    <p className="text-xs font-medium text-fg truncate">{course ? course.code || course.name : t('Silinmiş ders')}</p>
                    <p className="text-[11px] text-muted">{tx(formatDuration(slotMinutes(s)))}</p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function AddSlot({
  course,
  existing,
  courses,
  onAdd,
  onCancel,
}: {
  course: Course;
  existing: StudySession[];
  courses: Course[];
  onAdd: (slot: { day: number; start: string; end: string }) => void;
  onCancel: () => void;
}) {
  const [day, setDay] = useState(() => (new Date().getDay() + 6) % 7);
  const [start, setStart] = useState('19:00');
  const [end, setEnd] = useState('20:30');
  const slot = { day, start, end };
  const clash = existing.find((s) => overlaps(s, slot));
  const classClash = courses.flatMap((c) => c.sessions.map((s) => ({ c, s }))).find(({ s }) => overlaps(s, slot));
  const error = !start || !end ? t('Saatleri girin.') : end <= start ? t('Bitiş saati başlangıçtan sonra olmalı.') : clash ? t('Bu saat başka bir çalışmayla çakışıyor.') : null;
  return (
    <form
      className="rounded-lg border border-line bg-surface-2/50 p-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!error) onAdd(slot);
      }}
    >
      <p className="text-xs text-subtle">
        <span className="text-fg font-medium">{tx(course.code || course.name)}</span>{' '}{t('için her hafta tekrarlanan çalışma saati')}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr_1fr_auto] gap-2 items-end">
        <label>
          <span className={labelCls}>{t('Gün')}</span>
          <select className={inputCls} value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {DAYS.map((d, i) => (
              <option key={d} value={i}>{tx(d)}</option>
            ))}
          </select>
        </label>
        <label>
          <span className={labelCls}>{t('Başlangıç')}</span>
          <input type="time" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} required />
        </label>
        <label>
          <span className={labelCls}>{t('Bitiş')}</span>
          <input type="time" className={inputCls} value={end} onChange={(e) => setEnd(e.target.value)} required />
        </label>
        <div className="flex gap-1.5">
          <button type="submit" className={btnPrimary} disabled={!!error}>{t('Ekle')}</button>
          <button type="button" className={btnSecondary} onClick={onCancel}>{t('Vazgeç')}</button>
        </div>
      </div>
      {error ? (
        <p className="text-[11px] text-rose-300">{tx(error)}</p>
      ) : classClash ? (
        <p className="text-[11px] text-amber-300">
          {t('Not:')}{' '}{tx(DAYS[day])} {tx(classClash.s.start)}–{tx(classClash.s.end)} saatinde {tx(classClash.c.code || classClash.c.name)} dersiniz var.
        </p>
      ) : (
        <p className="text-[11px] text-muted">{t('Süre:')}{' '}{tx(formatDuration(toMinutes(end) - toMinutes(start)))}</p>
      )}
    </form>
  );
}

/** Last occurrences of a course's slots with their marks (changeable). */
function History({
  stats,
  term,
  now,
  logs,
  onMark,
  onRemoveExtra,
}: {
  stats: ReturnType<typeof courseStudyStats>[number];
  term: Term;
  now: { date: string; minutes: number };
  logs: StudyLog[];
  onMark: (session: StudySession, date: string, m: Mark) => void;
  onRemoveExtra: (log: StudyLog) => void;
}) {
  const [open, setOpen] = useState(false);
  // Slots that took place, plus the study added outside the plan.
  const slots = stats.sessions.flatMap((session) => pastOccurrences(session, term, now).map((date) => ({ date, session, extra: null })));
  const extras = logs
    .filter((l) => l.status === 'makeup' && l.courseId === stats.course.id && (!hasCalendar(term) || (l.date >= term.start && l.date <= term.end)))
    .map((l) => ({ date: l.date, session: null, extra: l }));
  const items: { date: string; session: StudySession | null; extra: StudyLog | null }[] = [...slots, ...extras].sort(
    (a, b) => b.date.localeCompare(a.date) || (b.session?.start ?? '').localeCompare(a.session?.start ?? '')
  );
  if (!items.length) return null;
  const logOf = (sessionId: string, date: string) => logs.find((l) => l.sessionId === sessionId && l.date === date);
  return (
    <div>
      <button className="text-[11px] text-subtle hover:text-fg" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? t('Geçmişi gizle') : t('Geçmiş ({length})', { length: items.length })}
      </button>
      {open && (
        <ul className="mt-1.5 space-y-1">
          {items.slice(0, 20).map(({ session, date, extra }, i) => {
            if (!session) {
              return (
                <li key={`extra-${date}-${i}`} className="flex items-center gap-1.5 text-xs">
                  <span className="text-muted tabular-nums flex-1">
                    {tx(formatTurkishDate(date))} · <span className="text-emerald-300">{t('Takvim dışı çalışma')}</span> · {tx(formatDuration(extra?.minutes ?? 0))}
                  </span>
                  <button onClick={() => extra && onRemoveExtra(extra)} className="w-8 h-8 rounded inline-flex items-center justify-center text-muted hover:text-rose-400" aria-label={t('Takvim dışı çalışmayı sil')}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              );
            }
            const log = logOf(session.id, date);
            return (
              <li key={`${session.id}-${date}`} className="flex flex-col sm:flex-row sm:items-center gap-1.5 text-xs">
                <span className="text-muted tabular-nums flex-1">
                  {tx(formatTurkishDate(date))} · {tx(session.start)}–{tx(session.end)}
                  {log?.status === 'partial' && log.minutes !== undefined ? ` · ${formatDuration(log.minutes)}` : ''}
                  {!log && <span className="text-amber-300">{' '}{t('· işaretlenmedi')}</span>}
                </span>
                <MarkButtons current={log?.status} onMark={(m) => onMark(session, date, m)} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PartialModal({ target, onClose, onSave }: { target: { session: StudySession; date: string } | null; onClose: () => void; onSave: (minutes: number) => void }) {
  const length = target ? slotMinutes(target.session) : 0;
  const [minutes, setMinutes] = useState('');
  const value = Number(minutes);
  const valid = minutes !== '' && Number.isFinite(value) && value >= 0 && value <= length;
  return (
    <Modal isOpen={!!target} onClose={onClose} title={t('Kısmen çalıştım')} subtitle={target ? `${formatTurkishDate(target.date)} · ${target.session.start}–${target.session.end} (${formatDuration(length)})` : ''} maxWidth="max-w-sm">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) {
            onSave(Math.round(value));
            setMinutes('');
          }
        }}
      >
        <label className="block">
          <span className={labelCls}>{t('Kaç dakika çalıştınız?')}</span>
          <input type="number" inputMode="numeric" min={0} max={length} className={inputCls} value={minutes} onChange={(e) => setMinutes(e.target.value)} autoFocus />
        </label>
        <div className="modal-actions flex justify-end gap-2">
          <button type="button" className={btnSecondary} onClick={onClose}>{t('Vazgeç')}</button>
          <button type="submit" className={btnPrimary} disabled={!valid}>{t('Kaydet')}</button>
        </div>
      </form>
    </Modal>
  );
}

function MakeupModal({ course, deficit, today, onClose, onSave }: { course: Course | null; deficit: number; today: string; onClose: () => void; onSave: (log: StudyLog) => void }) {
  const [minutes, setMinutes] = useState('');
  const [date, setDate] = useState(today);
  const value = Number(minutes);
  const valid = minutes !== '' && Number.isFinite(value) && value > 0 && value <= 24 * 60 && !!date && date <= today;
  return (
    <Modal isOpen={!!course} onClose={onClose} title={t('Takvim dışı çalışma')} subtitle={course ? `${course.code || course.name}${deficit ? ` · ${formatDuration(deficit)} eksik` : ''}` : ''} maxWidth="max-w-sm">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid || !course) return;
          onSave({ sessionId: null, courseId: course.id, date, status: 'makeup', minutes: Math.round(value) });
          setMinutes('');
        }}
      >
        <p className="text-xs text-muted">{t('Çalışma takviminiz dışında bu derse çalıştıysanız ekleyin; çalışılan süreye eklenir, eksik süre varsa ondan düşülür.')}</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className={labelCls}>{t('Süre (dakika)')}</span>
            <input type="number" inputMode="numeric" min={1} max={1440} className={inputCls} value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder={deficit ? String(deficit) : '60'} />
          </label>
          <label className="block">
            <span className={labelCls}>{t('Tarih')}</span>
            <input type="date" className={inputCls} value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        <div className="modal-actions flex justify-end gap-2">
          <button type="button" className={btnSecondary} onClick={onClose}>{t('Vazgeç')}</button>
          <button type="submit" className={btnPrimary} disabled={!valid}>{t('Ekle')}</button>
        </div>
      </form>
    </Modal>
  );
}
