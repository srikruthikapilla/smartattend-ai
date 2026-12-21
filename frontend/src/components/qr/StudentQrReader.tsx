import { useEffect, useRef, useState } from 'react';
import type { Html5Qrcode } from 'html5-qrcode';

export function StudentQrReader({ onToken }: { onToken: (token: string) => void }) {
  const [message, setMessage] = useState('Starting camera…');
  const callback = useRef(onToken);
  callback.current = onToken;
  useEffect(() => {
    let active = true;
    let reader: Html5Qrcode | undefined;
    let accepted = false;
    async function start() {
      const { Html5Qrcode } = await import('html5-qrcode');
      if (!active) return;
      reader = new Html5Qrcode('student-qr-camera');
      await reader.start({ facingMode: 'environment' }, { fps: 8 }, async value => {
        if (!active || accepted) return;
        let url: URL;
        try { url = new URL(value, window.location.origin); }
        catch { setMessage('Scan the live SmartAttend QR shown by your faculty.'); return; }
        const token = url.searchParams.get('token');
        if (url.origin !== window.location.origin || url.pathname !== '/checkin' || !token) {
          setMessage('This QR is not a SmartAttend check-in link.');
          return;
        }
        accepted = true;
        try {
          await reader!.stop();
          if (active) callback.current(token);
        } catch {
          if (active) setMessage('Could not switch cameras. Close the scanner and try again.');
        }
      }, () => {});
      if (!active && reader.isScanning) await reader.stop();
      else if (active) setMessage('Point your camera at the live classroom QR.');
    }
    void start().catch(() => {
      if (active) setMessage('Camera unavailable. Allow camera access, then close and reopen the scanner.');
    });
    return () => {
      active = false;
      if (reader?.isScanning && !accepted) void reader.stop().catch(() => {});
    };
  }, []);
  return <div className="min-w-0 space-y-2">
    <div id="student-qr-camera" className="w-full overflow-hidden rounded-xl [&_video]:max-w-full" />
    <p role="status" className="text-sm">{message}</p>
  </div>;
}
