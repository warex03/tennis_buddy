'use client';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { auth, onSession, startAuth } from '@/data/auth';
import { configured, sb } from '@/data/supabase';

/** Google only, for organizers and for people with their own workouts. Scorers just open the tournament's public link at /t/<slug>. */
export default function LoginPage() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    // Also runs when Google sends the person back here
    const off = onSession(() => { const me = auth.get().me; if (me && !me.anonymous) location.replace('/dashboard') });
    startAuth();
    const p = new URLSearchParams(location.search + location.hash.replace('#', '&')), failed = p.get('error_description') ?? p.get('error');
    const t = setTimeout(() => { if (failed) setError('Google sign-in didn’t finish. Try again.') }, 0);
    return () => { off(); clearTimeout(t) };
  }, []);

  const google = async () => {
    setBusy(true); setError('');
    try { const { error: e } = await sb().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/login` } }); if (e) setError('Google sign-in isn’t available right now.') }
    catch { setError('Can’t reach the server. Check the connection and try again.') } finally { setBusy(false) }
  };

  return (
    <main className="wrap max-w-sm!">
      <h1 className="mt-3 text-[clamp(23px,5vw,32px)] leading-[1.1]">Sign in</h1>
      <p className="hint mt-2 mb-5">For running tournaments and for your own workouts. To score at a court you only need the tournament’s link or QR code.</p>
      {!configured ? <p className="hint">The app isn’t connected to a server yet.</p> : (
        <div className="grid"><Button variant="primary" disabled={busy} onClick={() => void google()}>Continue with Google</Button></div>
      )}
      {error && <p role="alert" className="mt-3.5 text-[15px] text-destructive">{error}</p>}
      {/* A plain link on purpose: it opens the precached page in Flight Mode, while <Link> would ask the server */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <p className="mt-8"><a className="link" href="/">Back to Tennis Buddy</a></p>
    </main>
  );
}
