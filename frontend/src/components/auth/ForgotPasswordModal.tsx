import { useState } from 'react';
import { Modal } from '../common/Modal';
import { GoogleVerification } from './GoogleVerification';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialEmail?: string;
  onSuccess?: (email: string) => void;
}

export function GooglePasswordReset({ initialEmail = '', onSuccess }: {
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
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Password reset failed.');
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

  if (done) return <p role="status">Password updated. Sign in with your new password.</p>;

  return (
    <div className="space-y-4">
      <p className="text-sm">Enter your registered Gmail address and a new password, then confirm your identity with Google.</p>
      <label className="block text-sm">Registered Gmail
        <input className="input-premium mt-1 w-full" type="email" autoComplete="email" value={email} disabled={busy} onChange={e => setEmail(e.target.value)} />
      </label>
      <label className="block text-sm">New password
        <input className="input-premium mt-1 w-full" type="password" autoComplete="new-password" value={password} disabled={busy} onChange={e => setPassword(e.target.value)} />
      </label>
      <label className="block text-sm">Confirm new password
        <input className="input-premium mt-1 w-full" type="password" autoComplete="new-password" value={confirmation} disabled={busy} onChange={e => setConfirmation(e.target.value)} />
      </label>
      {validationMessage && <p className="text-sm" aria-live="polite">{validationMessage}</p>}
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      {busy ? <p role="status">Verifying and updating password…</p>
        : !validationMessage && <GoogleVerification onCredential={reset} />}
    </div>
  );
}

export function ForgotPasswordModal({ isOpen, onClose, initialEmail, onSuccess }: ForgotPasswordModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Reset password">
      {isOpen && <GooglePasswordReset initialEmail={initialEmail} onSuccess={onSuccess} />}
    </Modal>
  );
}

export default ForgotPasswordModal;
