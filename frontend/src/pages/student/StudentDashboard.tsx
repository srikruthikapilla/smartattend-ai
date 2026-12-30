import { useEffect, useMemo, useState } from 'react';
import { PublicCheckin } from '../PublicCheckin';
import { StudentQrReader } from '../../components/qr/StudentQrReader';
import {
  AttendanceCalendar,
  StudentDayStatus,
  formatReadableDate,
  toDateKey,
} from '../../components/common/AttendanceCalendar';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  QrCode,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface StudentRecordItem {
  id: string;
  marked_at: string | null;
  status: string;
  verification_method?: string;
}

interface StudentReport {
  attendancePercentage: number;
  totalSessionsAttended: number;
  totalSessionsConducted: number;
  totalSessionsMissed?: number;
  conductedDates?: string[];
  records: StudentRecordItem[];
}

export function StudentDashboard() {
  const { currentUser, logout } = useAuth();
  const ticket = currentUser?.hallTicketNo;
  const [scanning, setScanning] = useState(false);
  const [scanToken, setScanToken] = useState('');
  const [report, setReport] = useState<StudentReport | null>(null);
  const [holidays, setHolidays] = useState<Record<string, string>>({});
  const [reportError, setReportError] = useState('');
  const [reportAttempt, setReportAttempt] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string | null>(() => toDateKey(new Date()));

  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/attendance/holidays', { credentials: 'include', signal: controller.signal })
      .then(async res => {
        if (!res.ok) return;
        const data = await res.json();
        if (!controller.signal.aborted && data?.holidays && typeof data.holidays === 'object') {
          setHolidays(data.holidays);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!ticket) return;
    const controller = new AbortController();
    setReport(null);
    setReportError('');
    async function load() {
      const response = await fetch(`/api/student/records/${encodeURIComponent(ticket!)}`, {
        signal: controller.signal,
        credentials: 'include',
      });
      if (!response.ok) throw new Error('Could not load your attendance.');
      const data = await response.json();
      if (!controller.signal.aborted) setReport(data);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) {
        setReportError('Could not load your attendance. Try again.');
      }
    });
    return () => controller.abort();
  }, [ticket, reportAttempt]);

  // Build map of YYYY-MM-DD -> 'present' | 'late' | 'absent'
  const studentDayStatus = useMemo<Record<string, StudentDayStatus>>(() => {
    const map: Record<string, StudentDayStatus> = {};
    if (!report) return map;

    // First mark all conducted session dates (except declared holidays) as absent by default
    (report.conductedDates || []).forEach((d) => {
      if (d && !holidays[d]) map[d] = 'absent';
    });

    // Override with actual student records (priority: present > late > absent)
    (report.records || []).forEach((rec) => {
      if (!rec.marked_at) return;
      const dateKey = toDateKey(new Date(rec.marked_at));
      const st = (rec.status || 'present').toLowerCase();
      if (st === 'present') {
        map[dateKey] = 'present';
      } else if (st === 'late' && map[dateKey] !== 'present') {
        map[dateKey] = 'late';
      } else if (st === 'absent' && !map[dateKey]) {
        map[dateKey] = 'absent';
      }
    });

    return map;
  }, [report, holidays]);

  const filteredRecords = useMemo(() => {
    if (!report) return [];
    if (!selectedDate) return report.records;
    return report.records.filter((rec) => {
      if (!rec.marked_at) return false;
      return toDateKey(new Date(rec.marked_at)) === selectedDate;
    });
  }, [report, selectedDate]);

  const selectedDayStatus = selectedDate ? studentDayStatus[selectedDate] : undefined;

  async function changePassword() {
    if (busy) return;
    setPasswordError('');
    setPasswordMessage(null);
    if (newPassword !== confirmation) {
      setPasswordError('Enter the same new password in both fields.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/auth/student/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, new_password: newPassword }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          typeof data.detail === 'string' ? data.detail : 'Could not change your password.'
        );
      }
      setPassword('');
      setNewPassword('');
      setConfirmation('');
      setShowPassword(false);
      setPasswordMessage('Password updated successfully.');
    } catch (failure) {
      setPasswordError(
        failure instanceof Error ? failure.message : 'Could not change your password.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-[100dvh] bg-surface px-3 py-4 text-slate-900 dark:bg-surface-dark dark:text-white sm:px-6 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-4 sm:space-y-5">
        {/* Header */}
        <header className="card-premium">
          <div className="card-premium-inner flex flex-wrap items-center justify-between gap-3 !p-4 sm:!p-6">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/assets/logos/logo.png"
                alt="Smart Attend"
                className="h-10 w-10 object-contain flex-shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-accent font-mono">
                  Student Portal
                </p>
                <h1 className="truncate text-lg sm:text-2xl font-bold tracking-tight font-heading">
                  {currentUser?.name}
                </h1>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{ticket}</p>
              </div>
            </div>
            <button
              type="button"
              className="btn-outline min-h-[44px] justify-center"
              onClick={logout}
            >
              <LogOut className="size-4" />
              <span>Sign out</span>
            </button>
          </div>
        </header>

        {/* Stats Summary */}
        {report && (
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
            <div className="card-elevation p-3.5 sm:p-5 text-center sm:text-left">
              <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Attendance
              </p>
              <p className="text-xl sm:text-3xl font-bold text-accent mt-1 tabular-nums font-heading">
                {report.attendancePercentage}%
              </p>
            </div>
            <div className="card-elevation p-3.5 sm:p-5 text-center sm:text-left">
              <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Present
              </p>
              <p className="text-xl sm:text-3xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums font-heading">
                {report.totalSessionsAttended}
              </p>
            </div>
            <div className="card-elevation p-3.5 sm:p-5 text-center sm:text-left">
              <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Missed
              </p>
              <p className="text-xl sm:text-3xl font-bold text-rose-600 dark:text-rose-400 mt-1 tabular-nums font-heading">
                {report.totalSessionsMissed ??
                  Math.max(0, report.totalSessionsConducted - report.totalSessionsAttended)}
              </p>
            </div>
          </div>
        )}

        {/* Check-in Card */}
        <section className="card-premium">
          <div className="card-premium-inner space-y-3 !p-4 sm:!p-6">
            <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold font-heading">
              <QrCode className="size-5 text-accent" />
              <span>Quick Check-In</span>
            </h2>
            {!scanning && !scanToken ? (
              <button
                type="button"
                disabled={!ticket}
                className="btn-primary min-h-[48px] w-full justify-center text-sm font-semibold"
                onClick={() => setScanning(true)}
              >
                <QrCode className="size-5" />
                <span>Scan QR to mark attendance</span>
              </button>
            ) : (
              <>
                {scanToken && ticket ? (
                  <PublicCheckin
                    sessionToken={scanToken}
                    studentTicket={ticket}
                    onMarked={() => setReportAttempt((value) => value + 1)}
                  />
                ) : (
                  <StudentQrReader
                    onToken={(token) => {
                      setScanToken(token);
                      setScanning(false);
                    }}
                  />
                )}
                <button
                  type="button"
                  className="btn-outline min-h-[44px] w-full justify-center"
                  onClick={() => {
                    setScanToken('');
                    setScanning(false);
                  }}
                >
                  Close check-in
                </button>
              </>
            )}
          </div>
        </section>

        {/* Interactive Attendance Calendar (Present / Absent on each date) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          <div className="lg:col-span-7">
            <AttendanceCalendar
              mode="student"
              title="My Attendance Calendar"
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              studentDayStatus={studentDayStatus}
              holidays={holidays}
            />
          </div>

          <section className="lg:col-span-5 card-premium">
            <div className="card-premium-inner !p-4 sm:!p-5 space-y-4 h-full flex flex-col">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-white/[0.06] pb-3">
                <h2 className="flex items-center gap-2 text-sm sm:text-base font-bold font-heading">
                  <CalendarDays className="size-4 text-accent" />
                  <span>{selectedDate ? formatReadableDate(selectedDate) : 'All Records'}</span>
                </h2>
                {selectedDate && selectedDayStatus && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      selectedDayStatus === 'present'
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                        : selectedDayStatus === 'late'
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20'
                          : 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20'
                    }`}
                  >
                    {selectedDayStatus === 'present' ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : selectedDayStatus === 'late' ? (
                      <Clock className="w-3 h-3" />
                    ) : (
                      <XCircle className="w-3 h-3" />
                    )}
                    {selectedDayStatus}
                  </span>
                )}
              </div>

              {reportError ? (
                <div className="space-y-3 py-4 text-center">
                  <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
                    {reportError}
                  </p>
                  <button
                    type="button"
                    className="btn-outline min-h-[44px]"
                    onClick={() => setReportAttempt((n) => n + 1)}
                  >
                    Retry
                  </button>
                </div>
              ) : !report ? (
                <p role="status" className="py-8 text-center text-sm text-slate-400">
                  Loading attendance…
                </p>
              ) : filteredRecords.length ? (
                <ul className="divide-y divide-slate-100 dark:divide-white/[0.06] overflow-y-auto max-h-[340px]">
                  {filteredRecords.map((record) => {
                    const st = (record.status || 'present').toLowerCase();
                    return (
                      <li
                        key={record.id}
                        className="flex items-center justify-between gap-2 py-3 text-xs sm:text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 dark:text-slate-100 truncate">
                            {record.marked_at
                              ? new Date(record.marked_at).toLocaleDateString(undefined, {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                })
                              : 'Date unavailable'}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400">
                            {record.marked_at
                              ? new Date(record.marked_at).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase ${
                            st === 'present'
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                              : st === 'late'
                                ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20'
                                : 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20'
                          }`}
                        >
                          {st}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="py-10 text-center space-y-1">
                  <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                    {selectedDate
                      ? selectedDayStatus === 'absent'
                        ? 'Marked absent on this date'
                        : 'No attendance record on this date'
                      : 'No attendance records yet.'}
                  </p>
                  <p className="text-xs text-slate-400">
                    {selectedDate
                      ? 'Tap another date on the calendar or click "All Dates".'
                      : 'Scan a session QR code to record your attendance.'}
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Account & Password Card */}
        <section className="card-premium">
          <div className="card-premium-inner space-y-3 !p-4 sm:!p-6">
            <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold font-heading">
              <KeyRound className="size-5 text-accent" />
              <span>Account</span>
            </h2>
            <p className="break-all text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Verified Gmail: <span className="font-semibold text-slate-900 dark:text-white">{currentUser?.email}</span>
            </p>
            {passwordMessage && (
              <p role="status" className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {passwordMessage}
              </p>
            )}
            {showPassword ? (
              <form
                className="max-w-md space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void changePassword();
                }}
              >
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Current password
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    className="input-premium mt-1 min-h-[44px]"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={busy}
                  />
                </label>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  New password
                  <input
                    required
                    minLength={8}
                    type="password"
                    autoComplete="new-password"
                    className="input-premium mt-1 min-h-[44px]"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    disabled={busy}
                  />
                </label>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Confirm new password
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    className="input-premium mt-1 min-h-[44px]"
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                    disabled={busy}
                  />
                </label>
                {passwordError && (
                  <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                    {passwordError}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    className="btn-primary min-h-[44px] flex-1 sm:flex-none justify-center"
                    type="submit"
                    disabled={busy}
                  >
                    {busy ? 'Saving…' : 'Save password'}
                  </button>
                  <button
                    type="button"
                    className="btn-outline min-h-[44px]"
                    disabled={busy}
                    onClick={() => {
                      setShowPassword(false);
                      setPasswordError('');
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="btn-outline min-h-[44px]"
                onClick={() => setShowPassword(true)}
              >
                Change password
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

export default StudentDashboard;
