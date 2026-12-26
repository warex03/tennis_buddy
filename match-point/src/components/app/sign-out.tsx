'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { auth, signOut } from '@/data/auth';
import { db } from '@/data/db';
import { toast, useSure } from '@/lib/ui';

/** Signs out and empties this device. Asks again when that would lose changes that aren't sent yet. */
export function SignOutButton({ onDone }: { onDone?: () => void }) {
  const me = auth.use().me, [armed, sure] = useSure(), [busy, setBusy] = useState(false); if (!me) return null;
  const leave = async () => { setBusy(true); await signOut(); onDone?.() };
  const out = async () => {
    if (await db.offline_copies.count()) { toast('A tournament is in Offline mode here. Turn that off first, so its changes are sent.'); return }
    if (await db.outbox.count()) sure('lose', () => void leave()); else await leave();
  };
  return <Button variant={armed ? 'destructive' : 'default'} disabled={busy} onClick={() => void out()}>{armed ? 'Some changes aren’t sent yet. Tap again to lose them' : me.anonymous ? 'Leave on this device' : 'Sign out'}</Button>;
}
