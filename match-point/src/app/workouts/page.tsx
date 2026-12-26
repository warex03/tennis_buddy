import type { Metadata } from 'next';
import { WorkoutsPage } from '@/components/workouts/page';

export const metadata: Metadata = {
  title: 'Workouts · Tennis Buddy',
  description: 'Strength and conditioning for tennis: ready-made workouts you can make your own, every exercise in 3D, and an interval timer at match pace.',
};

export default function Page() {
  return <WorkoutsPage />;
}
