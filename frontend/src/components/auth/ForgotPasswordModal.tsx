import { useState } from 'react';
import { CreditCard, Eye, EyeOff, LockKeyhole, CheckCircle2, AlertCircle } from 'lucide-react';
import { Modal } from '../common/Modal';
import { GoogleVerification } from './GoogleVerification';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialEmail?: string;
  initialHallTicket?: string;
  mode?: 'staff' | 'student';
  onSuccess?: (identifier: string) => void;
}

export function GooglePasswordReset({
  initialEmail = '',
  onSuccess,
}: {
  initialEmail?: string;
  onSuccess?: (email: string) => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const account = email.trim().toLowerCase();
  const validationMessage = !/^[^\s@]+@gmail\.com$/.test(account)
    ? 'Enter your registered Gmail address.'
    : password.length < 8
      ? 'Use at least 8 characters for your new password.'
      : new TextEncoder().encode(password).length > 72
        ? 'Your password is too long. Use a shorter password.'
        : password !== confirmation
          ? 'Enter the same password in both fields.'
          : '';

  async function reset(credential: string) {
    if (validationMessage || busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: account, credential, new_password: password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof data.detail === 'string' ? data.detail : 'Password reset failed.');
      }
      setPassword('');
      setConfirmation('');
      setDone(true);
      onSuccess?.(account);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="flex items-center gap-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4 text-sm text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
        <span>Password updated. Sign in with your new password.</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Enter your registered Gmail address and a new password, then confirm your identity with Google.
      </p>
      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
        Registered Gmail
        <input
          className="input-premium mt-1.5 w-full min-h-[44px]"
          type="email"
          autoComplete="email"
          value={email}
          disabled={busy}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
        New password
        <input
          className="input-premium mt-1.5 w-full min-h-[44px]"
          type="password"
          autoComplete="new-password"
          value={password}
          disabled={busy}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
        Confirm new password
        <input
          className="input-premium mt-1.5 w-full min-h-[44px]"
          type="password"
          autoComplete="new-password"
          value={confirmation}
          disabled={busy}
          onChange={(e) => setConfirmation(e.target.value)}
        />
      </label>
      {validationMessage && (
        <p className="text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
          {validationMessage}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
      {busy ? (
        <p role="status" className="text-xs text-slate-500">
          Verifying and updating password…
        </p>
      ) : (
        !validationMessage && <GoogleVerification onCredential={reset} />
      )}
    </div>
  );
}

/**
 * Two-step Student Password Reset:
 * Step 1: Enter Hall Ticket & confirm identity with Google Sign-In.
 * Step 2: ONLY after confirmation, reveal New Password & Confirm Password inputs.
 */
export function StudentGooglePasswordReset({
  initialHallTicket = '',
  onSuccess,
}: {
  initialHallTicket?: string;
  onSuccess?: (hallTicket: string) => void;
}) {
  const [ticket, setTicket] = useState(initialHallTicket.trim().toUpperCase());
  const [resetToken, setResetToken] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const validTicket = /^2[0-9A-Z]{8,9}$/.test(ticket.trim().toUpperCase());
  const passwordError =
    newPassword.length < 8
      ? 'Use at least 8 characters for your new password.'
      : new TextEncoder().encode(newPassword).length > 72
        ? 'Your password is too long.'
        : newPassword.trim().toUpperCase() === ticket.trim().toUpperCase()
          ? 'Choose a password different from your hall ticket.'
          : newPassword !== confirmation
            ? 'Passwords do not match.'
            : '';

  async function confirmWithGoogle(credential: string) {
    if (!validTicket || busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/student/verify-google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hall_ticket_no: ticket.trim().toUpperCase(),
          credential,
          purpose: 'password_reset',
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.reset_token) {
        throw new Error(
          typeof data.detail === 'string'
            ? data.detail
            : 'Could not verify your Gmail for this hall ticket.'
        );
      }
      setResetToken(data.reset_token);
      setVerifiedEmail(data.email || '');
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Google verification failed.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitNewPassword(e: React.FormEvent) {
    e.preventDefault();
    if (passwordError || !resetToken || busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/student/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reset_token: resetToken,
          new_password: newPassword,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data.detail === 'string' ? data.detail : 'Password reset failed.'
        );
      }
      setNewPassword('');
      setConfirmation('');
      setResetToken('');
      setDone(true);
      onSuccess?.(ticket.trim().toUpperCase());
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Password reset failed.'
      );
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div
        role="status"
        className="flex items-center gap-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4 text-sm text-emerald-700 dark:text-emerald-300"
      >
        <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
        <span>Password updated! Sign in with your hall ticket and new password.</span>
      </div>
    );
  }

  // Step 1: Confirm Hall Ticket + Google first (password fields stay hidden)
  if (!resetToken) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Enter your hall ticket number and confirm with your linked Google Gmail first. Once verified, you can set a new password.
        </p>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Hall ticket number
          </span>
          <div className="relative">
            <CreditCard className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              autoComplete="username"
              autoCapitalize="characters"
              maxLength={10}
              placeholder="24M61A6601"
              value={ticket}
              disabled={busy}
              onChange={(e) => setTicket(e.target.value.trim().toUpperCase())}
              className="input-premium pl-10 pr-4 min-h-[44px] font-mono uppercase"
            />
          </div>
        </label>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-800/50 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-600 dark:text-rose-400"
          >
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {busy ? (
          <p role="status" className="text-xs text-center text-slate-500 dark:text-slate-400">
            Confirming your hall ticket with Google…
          </p>
        ) : validTicket ? (
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-surface-dim p-3 space-y-2">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 text-center">
              Confirm Google Gmail linked to{' '}
              <span className="font-mono font-bold text-accent">{ticket}</span>
            </p>
            <GoogleVerification onCredential={confirmWithGoogle} />
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Enter a valid 9–10 character hall ticket starting with 2 to continue.
          </p>
        )}
      </div>
    );
  }

  // Step 2: Verified! Reveal New Password & Confirm Password sections
  return (
    <form onSubmit={submitNewPassword} className="space-y-4">
      <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
        <span>
          Confirmed <span className="font-mono font-bold">{ticket}</span>
          {verifiedEmail ? ` (${verifiedEmail})` : ''}
        </span>
      </div>

      <label className="block space-y-1.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          New password
        </span>
        <div className="relative">
          <LockKeyhole className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Minimum 8 characters"
            value={newPassword}
            disabled={busy}
            onChange={(e) => setNewPassword(e.target.value)}
            className="input-premium pl-10 pr-11 min-h-[44px]"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </label>

      <label className="block space-y-1.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          Confirm new password
        </span>
        <div className="relative">
          <LockKeyhole className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            value={confirmation}
            disabled={busy}
            onChange={(e) => setConfirmation(e.target.value)}
            className="input-premium pl-10 pr-4 min-h-[44px]"
          />
        </div>
      </label>

      {passwordError && newPassword.length > 0 && (
        <p className="text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
          {passwordError}
        </p>
      )}

      {error && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || Boolean(passwordError)}
        className="btn-primary w-full justify-center min-h-[46px] text-sm font-semibold disabled:opacity-50"
      >
        {busy ? 'Updating password…' : 'Update password'}
      </button>
    </form>
  );
}

export function ForgotPasswordModal({
  isOpen,
  onClose,
  initialEmail,
  initialHallTicket,
  mode = 'staff',
  onSuccess,
}: ForgotPasswordModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Reset password">
      {isOpen &&
        (mode === 'student' ? (
          <StudentGooglePasswordReset
            initialHallTicket={initialHallTicket}
            onSuccess={onSuccess}
          />
        ) : (
          <GooglePasswordReset initialEmail={initialEmail} onSuccess={onSuccess} />
        ))}
    </Modal>
  );
}

export default ForgotPasswordModal;
