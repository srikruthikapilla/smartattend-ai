import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GoogleVerification } from '../../components/auth/GoogleVerification';

export function StudentLogin() {
  const [ticket, setTicket] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const validNewPassword = newPassword.length >= 8 && newPassword === confirmation &&
    new TextEncoder().encode(newPassword).length <= 72 && newPassword.trim().toUpperCase() !== ticket;

  async function signIn(credential?: string) {
    if (busy || (setup && (!credential || !validNewPassword))) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hall_ticket_no: ticket, password,
          ...(credential ? { credential, new_password: newPassword } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Check your hall ticket and password.');
      if (data.requires_setup) setSetup(true);
      else if (data.success) window.location.replace('/student/dashboard');
      else throw new Error('Could not sign in. Try again.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-[100dvh] bg-surface px-4 py-8 dark:bg-surface-dark sm:grid sm:place-items-center">
      <section className="card-elevation mx-auto w-full max-w-md space-y-5 p-5 sm:p-8">
        <img src="/assets/logos/logo.png" alt="SmartAttend" className="h-10 w-10 object-contain" />
        <h1 className="text-2xl font-bold tracking-tight">{setup ? 'Activate your account' : 'Student sign in'}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {setup ? 'Choose a new password and continue with the Gmail address on your student record.'
            : 'Signing in for the first time? Use your hall ticket as your initial password.'}
        </p>
        {setup ? (
          <div className="space-y-4">
            <p className="text-sm font-semibold">Hall ticket {ticket}</p>
            <label className="block text-sm">New password
              <input className="input-premium mt-1 min-h-12" type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} disabled={busy} />
            </label>
            <label className="block text-sm">Confirm new password
              <input className="input-premium mt-1 min-h-12" type="password" autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} disabled={busy} />
            </label>
            {validNewPassword && !busy ? <GoogleVerification onCredential={signIn} />
              : !busy && <p className="text-sm">Use matching passwords of at least 8 characters, different from your hall ticket.</p>}
            <button type="button" className="btn-outline min-h-11" disabled={busy} onClick={() => {
              setSetup(false); setPassword(''); setNewPassword(''); setConfirmation(''); setError('');
            }}>Back to sign in</button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={e => { e.preventDefault(); void signIn(); }}>
            <label className="block text-sm">Hall ticket
              <input className="input-premium mt-1 min-h-12" required minLength={9} maxLength={10} autoComplete="username" autoCapitalize="characters" value={ticket} onChange={e => setTicket(e.target.value.trim().toUpperCase())} disabled={busy} />
            </label>
            <label className="block text-sm">Password
              <input className="input-premium mt-1 min-h-12" required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} disabled={busy} />
            </label>
            <button type="submit" className="btn-primary min-h-12 w-full" disabled={busy}>Sign in</button>
          </form>
        )}
        {busy && <p role="status" className="text-sm">Signing in…</p>}
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        <Link to="/login" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">Staff sign in</Link>
      </section>
    </main>
  );
}
