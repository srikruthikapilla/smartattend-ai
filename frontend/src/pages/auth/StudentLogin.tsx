import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, Mail, LockKeyhole, CreditCard, ArrowRight, ArrowLeft, ShieldCheck, AlertCircle } from 'lucide-react';
import { GoogleVerification } from '../../components/auth/GoogleVerification';

export function StudentLogin() {
  const [ticket, setTicket] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const cleanEmail = email.trim().toLowerCase();
  const validGmail = cleanEmail.endsWith('@gmail.com') && cleanEmail.length > 10 && !cleanEmail.includes(' ');
  const validNewPassword =
    newPassword.length >= 8 &&
    newPassword === confirmation &&
    new TextEncoder().encode(newPassword).length <= 72 &&
    newPassword.trim().toUpperCase() !== ticket.trim().toUpperCase();
  const readyForGoogle = validGmail && validNewPassword;

  async function signIn(credential?: string) {
    if (busy || (setup && (!credential || !readyForGoogle))) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hall_ticket_no: ticket.trim().toUpperCase(),
          password,
          ...(credential ? { email: cleanEmail, credential, new_password: newPassword } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(typeof data.detail === 'string' ? data.detail : 'Check your hall ticket and password.');
      }
      if (data.requires_setup) {
        if (typeof data.email === 'string' && data.email.trim()) {
          setEmail(data.email.trim().toLowerCase());
        }
        setSetup(true);
      } else if (data.success) {
        window.location.replace('/student/dashboard');
      } else {
        throw new Error('Could not sign in. Try again.');
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-[100dvh] bg-surface px-4 py-8 text-slate-900 dark:bg-surface-dark dark:text-white flex items-center justify-center">
      <section className="card-premium mx-auto w-full max-w-md animate-fade-up">
        <div className="card-premium-inner !p-6 sm:!p-8 space-y-6">
          {/* Brand header */}
          <div className="flex items-center gap-3">
            <img src="/assets/logos/logo.png" alt="Smart Attend" className="h-10 w-10 object-contain flex-shrink-0" />
            <div>
              <p className="text-sm font-bold tracking-tight font-heading leading-tight">Smart Attend</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-accent font-mono">Student Portal</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight font-heading">
              {setup ? 'Verify Gmail & activate' : 'Student sign in'}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              {setup
                ? 'Enter your personal Gmail address, set a new password, and verify your Gmail with Google to activate your account.'
                : 'First time logging in? Enter your hall ticket number as both your Hall Ticket and Password.'}
            </p>
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700 dark:border-rose-800/50 dark:bg-rose-950/30 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {setup ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-accent/20 bg-accent-muted px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-accent-dark dark:text-accent-light">
                  <ShieldCheck className="w-4 h-4 flex-shrink-0" />
                  <span>Hall Ticket: <span className="font-mono font-bold">{ticket}</span></span>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-accent">First Login</span>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">Your Gmail Address</span>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    className="input-premium min-h-[48px] pl-10 pr-4"
                    type="email"
                    autoComplete="email"
                    placeholder="yourname@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={busy}
                  />
                </div>
                {email.length > 0 && !validGmail && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">Enter a valid @gmail.com email address.</p>
                )}
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">New Password</span>
                <div className="relative">
                  <LockKeyhole className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    className="input-premium min-h-[48px] pl-10 pr-11"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    disabled={busy}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">Confirm New Password</span>
                <div className="relative">
                  <LockKeyhole className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    className="input-premium min-h-[48px] pl-10 pr-4"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                    disabled={busy}
                  />
                </div>
              </label>

              <div className="pt-1 space-y-2.5">
                {readyForGoogle && !busy ? (
                  <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-surface-dim p-3 space-y-2">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300 text-center">
                      Click below to verify <span className="font-semibold text-accent">{cleanEmail}</span>
                    </p>
                    <GoogleVerification onCredential={signIn} />
                  </div>
                ) : (
                  !busy && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl bg-slate-50 dark:bg-surface-dim p-3 border border-slate-200/70 dark:border-white/[0.06]">
                      Enter a valid Gmail address and matching passwords (8+ characters, different from your hall ticket) to continue with Google verification.
                    </p>
                  )
                )}
              </div>

              <button
                type="button"
                className="btn-outline min-h-[44px] w-full justify-center"
                disabled={busy}
                onClick={() => {
                  setSetup(false);
                  setPassword('');
                  setNewPassword('');
                  setConfirmation('');
                  setError('');
                }}
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to sign in</span>
              </button>
            </div>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void signIn();
              }}
            >
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">Hall Ticket Number</span>
                <div className="relative">
                  <CreditCard className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    className="input-premium min-h-[48px] pl-10 pr-4 font-mono uppercase"
                    required
                    minLength={9}
                    maxLength={10}
                    placeholder="e.g. 22N31A6601"
                    autoComplete="username"
                    autoCapitalize="characters"
                    value={ticket}
                    onChange={(e) => setTicket(e.target.value.trim().toUpperCase())}
                    disabled={busy}
                  />
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">Password</span>
                <div className="relative">
                  <LockKeyhole className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    className="input-premium min-h-[48px] pl-10 pr-11"
                    required
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Same as Hall Ticket on first login"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={busy}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <button
                type="submit"
                className="btn-primary min-h-[48px] w-full justify-center text-sm font-semibold"
                disabled={busy}
              >
                {busy ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Checking…</span>
                  </>
                ) : (
                  <>
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {busy && (
            <p role="status" className="text-xs text-center text-slate-500 dark:text-slate-400">
              Verifying account…
            </p>
          )}

          <div className="pt-2 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-xs">
            <span className="text-slate-400">Faculty or Admin?</span>
            <Link to="/login" className="inline-flex min-h-[40px] items-center font-semibold text-accent hover:underline">
              Staff sign in →
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
