'use client';
import { useParams } from 'next/navigation';
import { useEffect } from 'react';
import { JoinForm } from '@/components/app/home';
import { startAuth } from '@/data/auth';

/** Where the Scorer QR code leads. No account: the PIN signs this device in anonymously. */
export default function JoinPage() {
  const { slug } = useParams<{ slug: string }>();
  useEffect(() => { startAuth() }, []);
  return (
    <main className="wrap">
      <h1 className="mt-3 text-[clamp(23px,5vw,32px)] leading-[1.1]">Score matches</h1>
      <p className="hint mt-2 mb-5">Type the PIN the organizer gave you. You don’t need an account.</p>
      <JoinForm code={decodeURIComponent(slug)} onJoined={tid => location.replace(`/tournaments#/t/${tid}`)} />
    </main>
  );
}
