import { useEffect, useState } from 'react';
import { PublicCheckin } from '../PublicCheckin';
import { StudentQrReader } from '../../components/qr/StudentQrReader';
import { CalendarDays, KeyRound, LogOut, QrCode } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface StudentReport {
  attendancePercentage: number;
  totalSessionsAttended: number;
  totalSessionsConducted: number;
  records: { id: string; marked_at: string | null; status: string }[];
}

export function StudentDashboard() {
  const { currentUser, logout } = useAuth();
  const ticket = currentUser?.hallTicketNo;
  const [scanning, setScanning] = useState(false);
  const [scanToken, setScanToken] = useState('');
  const [report, setReport] = useState<StudentReport | null>(null);
  const [reportError, setReportError] = useState('');
  const [reportAttempt, setReportAttempt] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    if (!ticket) return;
    const controller = new AbortController();
    setReport(null);
    setReportError('');
    async function load() {
      const response = await fetch(`/api/student/records/${encodeURIComponent(ticket!)}`, { signal: controller.signal });
      if (!response.ok) throw new Error('Could not load your attendance.');
      const data = await response.json();
      if (!controller.signal.aborted) setReport(data);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setReportError('Could not load your attendance. Try again.');
    });
    return () => controller.abort();
  }, [ticket, reportAttempt]);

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
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Could not change your password.');
      setPassword('');
      setNewPassword('');
      setConfirmation('');
      setShowPassword(false);
      setPasswordMessage('Password updated.');
    } catch (failure) {
      setPasswordError(failure instanceof Error ? failure.message : 'Could not change your password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-[100dvh] bg-surface px-3 py-4 text-slate-900 dark:bg-surface-dark dark:text-white sm:px-6 sm:py-8">
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="card-elevation flex flex-wrap items-center justify-between gap-3 p-4 sm:p-6">
          <div className="min-w-0">
            <p className="text-sm text-accent">Student portal</p>
            <h1 className="break-words text-2xl font-bold tracking-tight">{currentUser?.name}</h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">{ticket}</p>
          </div>
          <button type="button" className="btn-outline min-h-11" onClick={logout}><LogOut className="size-4" /> Sign out</button>
        </header>

        <section className="card-elevation space-y-3 p-4 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold"><QrCode className="size-5 text-accent" /> Check in</h2>
          {!scanning && !scanToken ? (
            <button type="button" disabled={!ticket} className="btn-primary min-h-12 w-full" onClick={() => setScanning(true)}>
              <QrCode className="size-5" /> Scan QR to mark attendance
            </button>
          ) : (
            <>
              {scanToken && ticket ? <PublicCheckin sessionToken={scanToken} studentTicket={ticket}
                onMarked={() => setReportAttempt(value => value + 1)} />
                : <StudentQrReader onToken={token => { setScanToken(token); setScanning(false); }} />}
              <button type="button" className="btn-outline min-h-11 w-full" onClick={() => {
                setScanToken(''); setScanning(false);
              }}>Close check-in</button>
            </>
          )}
        </section>

        <section className="card-elevation space-y-4 p-4 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold"><CalendarDays className="size-5 text-accent" /> My attendance</h2>
          {reportError ? (
            <div className="space-y-2"><p role="alert">{reportError}</p><button type="button" className="btn-outline min-h-11" onClick={() => setReportAttempt(n => n + 1)}>Retry</button></div>
          ) : !report ? <p role="status">Loading attendance…</p> : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-accent-muted p-3"><p className="text-sm">Attendance</p><strong className="text-2xl tabular-nums">{report.attendancePercentage}%</strong></div>
                <div className="rounded-xl bg-slate-100 p-3 dark:bg-slate-800"><p className="text-sm">Sessions attended</p><strong className="text-2xl tabular-nums">{report.totalSessionsAttended}/{report.totalSessionsConducted}</strong></div>
              </div>
              {report.records.length ? (
                <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                  {report.records.map(record => (
                    <li key={record.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                      <span>{record.marked_at ? new Date(record.marked_at).toLocaleString() : 'Date unavailable'}</span>
                      <span className="font-semibold capitalize">{record.status}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm">No attendance records yet.</p>}
            </>
          )}
        </section>

        <section className="card-elevation space-y-3 p-4 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold"><KeyRound className="size-5 text-accent" /> Account</h2>
          <p className="break-all text-sm">{currentUser?.email}</p>
          {passwordMessage && <p role="status" className="text-sm">{passwordMessage}</p>}
          {showPassword ? (
            <form className="max-w-md space-y-3" onSubmit={e => { e.preventDefault(); void changePassword(); }}>
              <label className="block text-sm">Current password<input required type="password" autoComplete="current-password" className="input-premium mt-1 min-h-12" value={password} onChange={e => setPassword(e.target.value)} disabled={busy} /></label>
              <label className="block text-sm">New password<input required minLength={8} type="password" autoComplete="new-password" className="input-premium mt-1 min-h-12" value={newPassword} onChange={e => setNewPassword(e.target.value)} disabled={busy} /></label>
              <label className="block text-sm">Confirm new password<input required type="password" autoComplete="new-password" className="input-premium mt-1 min-h-12" value={confirmation} onChange={e => setConfirmation(e.target.value)} disabled={busy} /></label>
              {passwordError && <p role="alert" className="text-sm text-rose-600">{passwordError}</p>}
              <button className="btn-primary min-h-11 w-full sm:w-auto" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
            </form>
          ) : <button type="button" className="btn-outline min-h-11" onClick={() => setShowPassword(true)}>Change password</button>}
        </section>
      </div>
    </main>
  );
}

export default StudentDashboard;

