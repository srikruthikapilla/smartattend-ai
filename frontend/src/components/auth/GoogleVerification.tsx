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
  callback.current = onCredential;

  useEffect(() => {
    let active = true;
    const element = container.current;
    async function render() {
      const response = await fetch('/api/auth/google-config');
      if (!response.ok) throw new Error('Google verification is temporarily unavailable.');
      const { client_id: clientId } = await response.json();
      if (!active) return;
      if (!clientId) throw new Error('Google verification has not been configured.');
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
  }, []);

  return (
    <div>
      <div ref={container} />
      {error ? <p role="alert" className="text-sm text-rose-600">{error}</p>
        : !ready && <p role="status" className="text-sm">Loading Google sign-in…</p>}
    </div>
  );
}
