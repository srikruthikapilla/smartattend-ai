import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';

export type StudentDayStatus = 'present' | 'late' | 'absent';

export interface StaffDayCount {
  present: number;
  late?: number;
  absent?: number;
  total?: number;
}

interface AttendanceCalendarProps {
  mode: 'student' | 'staff';
  title?: string;
  selectedDate: string | null; // YYYY-MM-DD or null for "All Dates"
  onSelectDate: (date: string | null) => void;
  studentDayStatus?: Record<string, StudentDayStatus>;
  staffDayCounts?: Record<string, StaffDayCount>;
  holidays?: Record<string, string>;
  canManageHolidays?: boolean;
  onDeclareHoliday?: (dateKey: string, reason: string) => Promise<void> | void;
  onRemoveHoliday?: (dateKey: string) => Promise<void> | void;
  onMonthChange?: (yearMonth: string) => void;
  className?: string;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatReadableDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const AttendanceCalendar: React.FC<AttendanceCalendarProps> = ({
  mode,
  title = mode === 'student' ? 'Attendance Calendar' : 'Daily Attendance Calendar',
  selectedDate,
  onSelectDate,
  studentDayStatus = {},
  staffDayCounts = {},
  holidays = {},
  canManageHolidays = false,
  onDeclareHoliday,
  onRemoveHoliday,
  onMonthChange,
  className = '',
}) => {
  const [holidayBusy, setHolidayBusy] = useState(false);
  const todayKey = useMemo(() => toDateKey(new Date()), []);

  const [viewYear, setViewYear] = useState<number>(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => new Date().getMonth()); // 0-indexed

  const notifyMonth = (y: number, m: number) => {
    if (onMonthChange) {
      onMonthChange(`${y}-${String(m + 1).padStart(2, '0')}`);
    }
  };

  const handlePrevMonth = () => {
    const nextMonth = viewMonth === 0 ? 11 : viewMonth - 1;
    const nextYear = viewMonth === 0 ? viewYear - 1 : viewYear;
    setViewYear(nextYear);
    setViewMonth(nextMonth);
    notifyMonth(nextYear, nextMonth);
  };

  const handleNextMonth = () => {
    const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
    const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
    setViewYear(nextYear);
    setViewMonth(nextMonth);
    notifyMonth(nextYear, nextMonth);
  };

  const handleJumpToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    notifyMonth(now.getFullYear(), now.getMonth());
    onSelectDate(todayKey);
  };

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ dateKey: string; day: number } | null> = [];

    for (let i = 0; i < firstDayWeekday; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const key = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ dateKey: key, day });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthSummary = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    if (mode === 'student') {
      let present = 0;
      let late = 0;
      let absent = 0;
      Object.entries(studentDayStatus).forEach(([k, status]) => {
        if (!k.startsWith(prefix)) return;
        if (status === 'present') present++;
        else if (status === 'late') late++;
        else if (status === 'absent') absent++;
      });
      return { present, late, absent, total: present + late + absent };
    } else {
      let totalPresent = 0;
      let activeDays = 0;
      Object.entries(staffDayCounts).forEach(([k, counts]) => {
        if (!k.startsWith(prefix)) return;
        const p = (counts.present || 0) + (counts.late || 0);
        if (p > 0 || (counts.total || 0) > 0) activeDays++;
        totalPresent += p;
      });
      return { totalPresent, activeDays };
    }
  }, [mode, viewYear, viewMonth, studentDayStatus, staffDayCounts]);

  return (
    <section className={`card-premium ${className}`}>
      <div className="card-premium-inner !p-4 sm:!p-5 space-y-4">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-accent-muted text-accent flex items-center justify-center flex-shrink-0">
              <CalendarDays className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white font-heading truncate">
                {title}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {selectedDate
                  ? `Showing attendance for ${formatReadableDate(selectedDate)}`
                  : mode === 'student'
                    ? 'Tap any date to inspect Present / Absent status'
                    : 'Tap any date to refresh attendance for that day'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={handleJumpToday}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition border ${
                selectedDate === todayKey
                  ? 'bg-accent text-white border-accent'
                  : 'bg-slate-50 dark:bg-surface-dim text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.08] hover:border-accent/40'
              }`}
            >
              Today
            </button>
            {selectedDate && (
              <button
                type="button"
                onClick={() => onSelectDate(null)}
                className="min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-surface-card-dark flex items-center gap-1 transition"
                title="Show all dates"
              >
                <RotateCcw className="w-3 h-3" />
                <span>All Dates</span>
              </button>
            )}
          </div>
        </div>

        {/* Month Navigation + Summary Pills */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-white/[0.06]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="w-9 h-9 rounded-lg flex items-center justify-center border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-surface-dim text-slate-600 dark:text-slate-300 hover:border-accent/50 hover:text-accent transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="min-w-[130px] sm:min-w-[155px] text-center text-sm font-bold text-slate-900 dark:text-white font-heading">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </div>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="w-9 h-9 rounded-lg flex items-center justify-center border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-surface-dim text-slate-600 dark:text-slate-300 hover:border-accent/50 hover:text-accent transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-[11px] font-semibold font-mono">
            {mode === 'student' ? (
              <>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                  {monthSummary.present}P
                </span>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-400">
                  {monthSummary.late}L
                </span>
                <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-700 dark:text-rose-400">
                  {monthSummary.absent}A
                </span>
              </>
            ) : (
              <>
                <span className="px-2 py-0.5 rounded-md bg-accent-muted text-accent-dark dark:text-accent-light">
                  {monthSummary.activeDays} active days
                </span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-surface-dim text-slate-600 dark:text-slate-300">
                  {monthSummary.totalPresent} check-ins
                </span>
              </>
            )}
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 py-1 font-heading"
            >
              <span className="sm:hidden">{day.slice(0, 1)}</span>
              <span className="hidden sm:inline">{day}</span>
            </div>
          ))}
        </div>

        {/* Calendar Grid */}
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {calendarCells.map((cell, idx) => {
            if (!cell) {
              return <div key={`empty-${idx}`} className="min-h-[48px] sm:min-h-[58px]" />;
            }

            const { dateKey, day } = cell;
            const isSelected = selectedDate === dateKey;
            const isToday = todayKey === dateKey;
            const holidayReason = holidays[dateKey];

            if (holidayReason) {
              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => onSelectDate(isSelected ? null : dateKey)}
                  title={`${formatReadableDate(dateKey)} — Holiday: ${holidayReason}`}
                  className={`min-h-[48px] sm:min-h-[58px] rounded-xl border p-1 sm:p-1.5 flex flex-col items-center justify-between transition-all active:scale-95 bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-300 ${
                    isSelected
                      ? 'ring-2 ring-amber-500 ring-offset-1 ring-offset-white dark:ring-offset-surface-card-dark font-bold'
                      : 'hover:border-amber-500/60'
                  }`}
                >
                  <span className={`text-xs sm:text-[13px] font-semibold leading-none ${isToday ? 'underline decoration-amber-500 decoration-2 underline-offset-2' : ''}`}>
                    {day}
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-tight leading-none px-1 py-0.5 rounded bg-amber-500 text-white">
                    <span className="sm:hidden">H</span>
                    <span className="hidden sm:inline">Holiday</span>
                  </span>
                </button>
              );
            }

            if (mode === 'student') {
              const status = studentDayStatus[dateKey];
              const statusTone =
                status === 'present'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                  : status === 'late'
                    ? 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300'
                    : status === 'absent'
                      ? 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
                      : 'bg-slate-50/70 dark:bg-surface-dim/50 border-slate-100 dark:border-white/[0.04] text-slate-700 dark:text-slate-300';

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => onSelectDate(isSelected ? null : dateKey)}
                  title={`${formatReadableDate(dateKey)}${status ? ` — ${status.toUpperCase()}` : ' — No session'}`}
                  className={`min-h-[48px] sm:min-h-[58px] rounded-xl border p-1 sm:p-1.5 flex flex-col items-center justify-between transition-all active:scale-95 ${statusTone} ${
                    isSelected
                      ? 'ring-2 ring-accent ring-offset-1 ring-offset-white dark:ring-offset-surface-card-dark font-bold'
                      : 'hover:border-accent/50'
                  }`}
                >
                  <span className={`text-xs sm:text-[13px] font-semibold leading-none ${isToday ? 'underline decoration-accent decoration-2 underline-offset-2' : ''}`}>
                    {day}
                  </span>
                  {status ? (
                    <span
                      className={`text-[9px] sm:text-[10px] font-bold uppercase tracking-tight leading-none px-1 py-0.5 rounded ${
                        status === 'present'
                          ? 'bg-emerald-500 text-white'
                          : status === 'late'
                            ? 'bg-amber-500 text-white'
                            : 'bg-rose-500 text-white'
                      }`}
                    >
                      <span className="sm:hidden">{status === 'present' ? 'P' : status === 'late' ? 'L' : 'A'}</span>
                      <span className="hidden sm:inline">{status === 'present' ? 'Present' : status === 'late' ? 'Late' : 'Absent'}</span>
                    </span>
                  ) : (
                    <span className="h-3" />
                  )}
                </button>
              );
            }

            // Staff (Admin & Faculty) Mode: show count of people present
            const dayData = staffDayCounts[dateKey];
            const presentPeople = dayData ? (dayData.present || 0) + (dayData.late || 0) : 0;
            const hasRecords = Boolean(dayData && ((dayData.total || 0) > 0 || presentPeople > 0));

            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => onSelectDate(isSelected ? null : dateKey)}
                title={`${formatReadableDate(dateKey)}${hasRecords ? ` — ${presentPeople} present` : ' — No attendance recorded'}`}
                className={`min-h-[48px] sm:min-h-[58px] rounded-xl border p-1 sm:p-1.5 flex flex-col items-center justify-between transition-all active:scale-95 ${
                  hasRecords
                    ? 'bg-accent-muted/70 border-accent/25 text-slate-900 dark:text-white'
                    : 'bg-slate-50/70 dark:bg-surface-dim/50 border-slate-100 dark:border-white/[0.04] text-slate-600 dark:text-slate-400'
                } ${
                  isSelected
                    ? 'ring-2 ring-accent ring-offset-1 ring-offset-white dark:ring-offset-surface-card-dark !border-accent'
                    : 'hover:border-accent/50'
                }`}
              >
                <span className={`text-xs sm:text-[13px] font-semibold leading-none ${isToday ? 'underline decoration-accent decoration-2 underline-offset-2' : ''}`}>
                  {day}
                </span>
                {hasRecords ? (
                  <span className="text-[9px] sm:text-[10px] font-bold font-mono leading-none px-1.5 py-0.5 rounded bg-accent text-white tabular-nums">
                    {presentPeople}
                    <span className="hidden sm:inline"> pres</span>
                  </span>
                ) : (
                  <span className="h-3" />
                )}
              </button>
            );
          })}
        </div>

        {/* Admin Holiday Toggle for Selected Date */}
        {canManageHolidays && selectedDate && (onDeclareHoliday || onRemoveHoliday) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5">
            <div className="text-xs text-slate-700 dark:text-slate-200 min-w-0">
              {holidays[selectedDate] ? (
                <span>
                  <strong className="text-amber-600 dark:text-amber-400">Holiday:</strong> {holidays[selectedDate]} ({formatReadableDate(selectedDate)})
                </span>
              ) : (
                <span>
                  Manage <strong>{formatReadableDate(selectedDate)}</strong>
                </span>
              )}
            </div>
            {holidays[selectedDate] ? (
              <button
                type="button"
                disabled={holidayBusy}
                onClick={async () => {
                  if (!onRemoveHoliday) return;
                  setHolidayBusy(true);
                  try { await onRemoveHoliday(selectedDate); } finally { setHolidayBusy(false); }
                }}
                className="min-h-[36px] px-3 rounded-lg text-xs font-semibold border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition disabled:opacity-50"
              >
                {holidayBusy ? 'Removing…' : 'Remove Holiday'}
              </button>
            ) : (
              <button
                type="button"
                disabled={holidayBusy}
                onClick={async () => {
                  if (!onDeclareHoliday) return;
                  const reason = window.prompt(`Declare ${formatReadableDate(selectedDate)} as a holiday.\n\nReason (optional):`, 'Holiday');
                  if (reason === null) return;
                  setHolidayBusy(true);
                  try { await onDeclareHoliday(selectedDate, reason.trim() || 'Holiday'); } finally { setHolidayBusy(false); }
                }}
                className="min-h-[36px] px-3 rounded-lg text-xs font-semibold bg-amber-500 text-white hover:bg-amber-600 transition disabled:opacity-50"
              >
                {holidayBusy ? 'Saving…' : 'Declare Holiday'}
              </button>
            )}
          </div>
        )}

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-100 dark:border-white/[0.06] text-[11px] text-slate-500 dark:text-slate-400">
          {mode === 'student' ? (
            <>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />Present</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />Holiday / Late</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />Absent</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-slate-200 dark:bg-slate-700" />No session</span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-accent" />Count of people present</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />Holiday</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-slate-200 dark:bg-slate-700" />No records</span>
              <span className="ml-auto text-[10px] font-mono text-slate-400">Tap date to filter</span>
            </>
          )}
        </div>
      </div>
    </section>
  );
};

export default AttendanceCalendar;
