import type { Metadata } from 'next';
import { DashboardPage } from '@/components/dashboard/page';

export const metadata: Metadata = { title: 'Dashboard · Tennis Buddy', description: 'Your tournaments, today’s workout and your profile.' };

export default function Page() {
  return <DashboardPage />;
}
