import { useEffect, useRef, useState } from 'react';

interface GoogleIdentity {
  initialize(config: {
    client_id: string;
    callback: (result: { credential: string }) => void;
  }): void;
  renderButton(element: HTMLElement, options: { text: 'continue_with'; size: 'large' }): void;
}

const identity = () => (window as Window & {
  google?: { accounts: { id: GoogleIdentity } };
}).google?.accounts.id;

let scriptLoad: Promise<void> | undefined;
function loadGoogle() {
  if (identity()) return Promise.resolve();
  return scriptLoad ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      scriptLoad = undefined;
      reject(new Error('Could not load Google sign-in. Reload the page and try again.'));
    };
    document.head.appendChild(script);
  });
}

export function GoogleVerification({ onCredential }: { onCredential: (credential: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  callback.current = onCredential;

  useEffect(() => {
    let active = true;
    const element = container.current;
    setError('');
    setReady(false);
    async function render() {
      let response: Response;
      try {
        response = await fetch('/api/auth/google-config');
      } catch {
        throw new Error('Could not reach the server to load Google sign-in. Make sure the backend is running on port 5000 and try again.');
      }
      if (!response.ok) throw new Error('Google verification is temporarily unavailable.');
      const { client_id: clientId } = await response.json();
      if (!active) return;
      if (!clientId) throw new Error('Google verification is not configured yet. Add GOOGLE_CLIENT_ID to backend/.env and restart the backend.');
      await loadGoogle();
      if (!active || !element) return;
      const google = identity();
      if (!google) throw new Error('Google sign-in is unavailable.');
      google.initialize({
        client_id: clientId,
        callback: ({ credential }) => {
          if (active && credential) callback.current(credential);
        },
      });
      google.renderButton(element, { text: 'continue_with', size: 'large' });
      setReady(true);
    }
    void render().catch(err => {
      if (active) setError(err instanceof Error ? err.message : 'Google sign-in is unavailable.');
    });
    return () => {
      active = false;
      element?.replaceChildren();
    };
  }, [attempt]);

  return (
    <div className="space-y-2.5 flex flex-col items-center">
      <div ref={container} className="w-full flex justify-center" />
      {error ? (
        <div role="alert" className="w-full space-y-2 text-center">
          <p className="text-xs text-rose-600 dark:text-rose-400 leading-relaxed">{error}</p>
          <button
            type="button"
            onClick={() => setAttempt(a => a + 1)}
            className="btn-outline min-h-[38px] text-xs px-3 py-1.5"
          >
            Retry
          </button>
        </div>
      ) : (
        !ready && <p role="status" className="text-xs text-slate-500 dark:text-slate-400">Loading Google sign-in…</p>
      )}
    </div>
  );
}
