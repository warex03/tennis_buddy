import type { Metadata } from 'next';
import { Landing } from '@/components/landing';

// The rest of the app is Match Point, one of Tennis Buddy's tools; this page is about all of them.
export const metadata: Metadata = {
  title: 'Tennis Buddy',
  description: 'Your all-in-one tennis assistant: run tournaments, score matches live from any phone, and turn court videos into short reels.',
};

export default function Home() {
  return <Landing />;
}
