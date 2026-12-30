import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  LockKeyhole,
  Mail,
  CreditCard,
  ShieldCheck,
  Fingerprint,
  MapPin,
  QrCode,
} from 'lucide-react';
import PortalFieldCollection from '@/components/ui/portal-field';
import { GoogleVerification } from '../../components/auth/GoogleVerification';
import { ForgotPasswordModal } from '../../components/auth/ForgotPasswordModal';

const TYPING_WORDS = ['verified.', 'automated.', 'intelligent.', 'anti-proxy.', 'streamlined.'];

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
  const [isForgotOpen, setIsForgotOpen] = useState(false);

  // Animated typing text effect (matches Staff Login)
  const [wordIndex, setWordIndex] = useState(0);
  const [typedText, setTypedText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const currentWord = TYPING_WORDS[wordIndex];
    const typingSpeed = isDeleting ? 45 : 90;

    if (!isDeleting && typedText === currentWord) {
      const pauseTimeout = setTimeout(() => setIsDeleting(true), 2000);
      return () => clearTimeout(pauseTimeout);
    }

    if (isDeleting && typedText === '') {
      setIsDeleting(false);
      setWordIndex((prev) => (prev + 1) % TYPING_WORDS.length);
      return;
    }

    const timer = setTimeout(() => {
      setTypedText((prev) =>
        isDeleting
          ? currentWord.slice(0, prev.length - 1)
          : currentWord.slice(0, prev.length + 1)
      );
    }, typingSpeed);

    return () => clearTimeout(timer);
  }, [typedText, isDeleting, wordIndex]);

  const cleanEmail = email.trim().toLowerCase();
  const validGmail =
    cleanEmail.endsWith('@gmail.com') && cleanEmail.length > 10 && !cleanEmail.includes(' ');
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
        throw new Error(
          typeof data.detail === 'string'
            ? data.detail
            : 'Check your hall ticket and password.'
        );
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
    <div className="min-h-screen w-full bg-white dark:bg-surface-dark text-slate-900 dark:text-white flex">
      {/* Left: Brand Visual with Moving Portal Field Background & Animated Typography */}
      <div className="hidden lg:flex flex-col justify-between w-[45%] bg-[#020202] text-white p-12 relative overflow-hidden border-r border-slate-200/10">
        {/* Moving Dynamic Shader Portal Background */}
        <div className="absolute inset-0 z-0 pointer-events-none opacity-100">
          <PortalFieldCollection speed={1.0} opacity={1.0} />
        </div>

        {/* Ambient radial depth overlays */}
        <div className="absolute inset-0 z-0 pointer-events-none bg-[radial-gradient(ellipse_at_70%_20%,rgba(13,148,136,0.25),transparent_65%),radial-gradient(ellipse_at_20%_80%,rgba(13,148,136,0.15),transparent_60%)]" />
        <div className="absolute inset-0 z-0 pointer-events-none bg-gradient-to-b from-black/20 via-transparent to-black/60" />

        {/* Dot-matrix grid with radial vignette */}
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.18]"
          style={{
            backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.22) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
            maskImage: 'radial-gradient(ellipse 70% 60% at 50% 45%, black 25%, transparent 75%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 70% 60% at 50% 45%, black 25%, transparent 75%)',
          }}
        />

        {/* Subtle noise texture */}
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.02]"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E\")",
            backgroundRepeat: 'repeat',
            mixBlendMode: 'overlay',
          }}
        />

        {/* Logo */}
        <div className="relative z-10 flex items-center gap-3">
          <img
            src="/assets/logos/logo.png"
            alt="Smart Attend Logo"
            className="w-10 h-10 object-contain drop-shadow-sm"
          />
          <div>
            <p className="font-bold text-sm tracking-tight font-heading">Smart Attend</p>
            <p className="text-[10px] text-slate-400 font-mono uppercase tracking-wider">
              SBIT Khammam
            </p>
          </div>
        </div>

        {/* Hero copy with Animated Typing Text */}
        <div className="relative z-10 max-w-md space-y-8">
          <div>
            <h1 className="text-4xl font-bold tracking-tighter leading-[1.15] font-heading min-h-[5.5rem]">
              Attendance,
              <br />
              <span className="text-accent-light inline-block">{typedText}</span>
              <span className="inline-block w-[3px] h-[0.85em] bg-accent-light ml-1.5 translate-y-[2px] animate-pulse" />
            </h1>
            <p className="text-slate-400 text-sm leading-relaxed mt-4 max-w-[45ch]">
              One sign-in for students, faculty, and administrators. Secure, fast, and built for
              campus-wide deployment.
            </p>
          </div>

          <div className="space-y-3">
            {[
              { icon: Fingerprint, text: 'Face and biometric verification' },
              { icon: QrCode, text: 'Real-time QR session sync' },
              { icon: MapPin, text: 'Campus GPS geofencing' },
            ].map(({ icon: ItemIcon, text }) => (
              <div key={text} className="flex items-center gap-3 text-sm text-slate-300">
                <div className="w-6 h-6 rounded-md bg-white/[0.06] flex items-center justify-center flex-shrink-0">
                  <ItemIcon className="w-3.5 h-3.5 text-accent-light" />
                </div>
                {text}
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="relative z-10 text-[10px] text-slate-600">
          © {new Date().getFullYear()} Smart Attend — Swarna Bharathi Institute of Science and
          Technology
        </div>
      </div>

      {/* Right: Student Sign-in Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm space-y-8 animate-fade-up">
          <div>
            <div className="lg:hidden flex items-center gap-3 mb-8">
              <img
                src="/assets/logos/logo.png"
                alt="Smart Attend Logo"
                className="w-9 h-9 object-contain"
              />
              <span className="font-bold text-sm font-heading tracking-tight">Smart Attend</span>
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold tracking-tighter font-heading text-slate-900 dark:text-white">
              {setup ? 'Verify your Gmail' : 'Welcome back'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
              {setup
                ? 'Enter your Gmail, set a new password, and verify with Google to activate your account'
                : 'Sign in with your hall ticket number (use it as password on first login)'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/40 text-red-600 dark:text-red-400 text-xs flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {setup ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between rounded-xl border border-accent/20 bg-accent-muted px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-accent-dark dark:text-accent-light">
                  <ShieldCheck className="w-4 h-4 flex-shrink-0" />
                  <span>
                    Hall Ticket: <span className="font-mono font-bold">{ticket}</span>
                  </span>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-accent">
                  First Login
                </span>
              </div>

              <div>
                <label
                  htmlFor="student-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2"
                >
                  Gmail address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    id="student-email"
                    type="email"
                    autoComplete="email"
                    placeholder="yourname@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={busy}
                    className="input-premium pl-10 pr-4 min-h-[44px]"
                  />
                </div>
                {email.length > 0 && !validGmail && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5">
                    Enter a valid @gmail.com email address.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="new-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2"
                >
                  New password
                </label>
                <div className="relative">
                  <LockKeyhole className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    id="new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    disabled={busy}
                    className="input-premium pl-10 pr-11 min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors duration-200"
                    title={showNewPassword ? 'Hide password' : 'Show password'}
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2"
                >
                  Confirm password
                </label>
                <div className="relative">
                  <LockKeyhole className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    id="confirm-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    value={confirmation}
                    onChange={(e) => setConfirmation(e.target.value)}
                    disabled={busy}
                    className="input-premium pl-10 pr-4 min-h-[44px]"
                  />
                </div>
              </div>

              {readyForGoogle && !busy ? (
                <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-surface-dim p-3 space-y-2">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300 text-center">
                    Click below to verify{' '}
                    <span className="font-semibold text-accent">{cleanEmail}</span>
                  </p>
                  <GoogleVerification onCredential={signIn} />
                </div>
              ) : (
                !busy && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl bg-slate-50 dark:bg-surface-dim p-3 border border-slate-200/70 dark:border-white/[0.06]">
                    Enter a valid Gmail and matching passwords (8+ chars, different from your hall
                    ticket) to continue with Google verification.
                  </p>
                )
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setSetup(false);
                  setPassword('');
                  setNewPassword('');
                  setConfirmation('');
                  setError('');
                }}
                className="btn-outline w-full justify-center py-2.5 min-h-[44px] text-xs font-semibold rounded-xl"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to sign in</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void signIn();
              }}
              className="space-y-5"
            >
              <div>
                <label
                  htmlFor="hall-ticket"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2"
                >
                  Hall ticket number
                </label>
                <div className="relative">
                  <CreditCard className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    id="hall-ticket"
                    type="text"
                    required
                    minLength={9}
                    maxLength={10}
                    autoComplete="username"
                    autoCapitalize="characters"
                    value={ticket}
                    onChange={(e) => setTicket(e.target.value.trim().toUpperCase())}
                    placeholder="24M61A6601"
                    disabled={busy}
                    className="input-premium pl-10 pr-4 min-h-[44px] font-mono uppercase"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label
                    htmlFor="student-password"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsForgotOpen(true)}
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <LockKeyhole className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    id="student-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    disabled={busy}
                    className="input-premium pl-10 pr-11 min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors duration-200"
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="btn-primary w-full justify-center py-3 min-h-[48px] text-sm font-semibold rounded-xl shadow-sm hover:shadow-md transition-all"
              >
                {busy ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Sign in</span>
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

          <Link
            to="/login"
            className="mt-4 flex min-h-[44px] items-center justify-center text-sm font-semibold text-accent hover:underline"
          >
            Faculty &amp; Admin sign in
          </Link>
        </div>
      </div>

      <ForgotPasswordModal
        isOpen={isForgotOpen}
        onClose={() => setIsForgotOpen(false)}
        mode="student"
        initialHallTicket={ticket}
        onSuccess={(updatedTicket) => {
          setTicket(updatedTicket);
          setError('');
        }}
      />
    </div>
  );
}

export default StudentLogin;
