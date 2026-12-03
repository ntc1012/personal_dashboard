import { notFound } from 'next/navigation';
import Dashboard from '@/components/dashboard';
import { demoSnapshot } from '@/lib/demo';
import { isDemoEnabled } from '@/lib/demo-access';
export const dynamic = 'force-dynamic';
export default function Demo() {
  if (!isDemoEnabled()) notFound();
  return <Dashboard initial={demoSnapshot()} mode="demo" />;
}
