import { notFound, redirect } from 'next/navigation';
import Dashboard from '@/components/dashboard';
import { demoSnapshot } from '@/lib/demo';
import { isDemoEnabled } from '@/lib/demo-access';
import { dashboardSections } from '@/lib/dashboard-page';
import type { Section } from '@/lib/types';
export const dynamic = 'force-dynamic';
export default async function DemoSection({ params }: { params: Promise<{ section: string }> }) {
  if (!isDemoEnabled()) notFound();
  const { section } = await params;
  if (section === 'study') redirect('/demo');
  if (!(dashboardSections as readonly string[]).includes(section)) notFound();
  return <Dashboard initial={demoSnapshot()} mode="demo" initialSection={section as Section} />;
}
