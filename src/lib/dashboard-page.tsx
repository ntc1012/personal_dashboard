import 'server-only';
import { redirect } from 'next/navigation';
import { isConfigured, ownerSession } from './supabase/server';
import { loadSnapshot } from '@/app/actions';
import Dashboard from '@/components/dashboard';
import Setup from '@/components/setup';
import type { Section } from './types';
import { isDemoEnabled } from './demo-access';
export async function dashboardPage(section: Section) {
  if (!isConfigured())
    return <Setup demoEnabled={isDemoEnabled()} />;
  let needsMfa = false;
  let ownerId = '';
  try {
    const session = await ownerSession();
    needsMfa = session.needsMfa;
    ownerId = session.userId;
  } catch {
    redirect('/login');
  }
  if (needsMfa) redirect('/verify');
  const result = await loadSnapshot();
  if (!result.ok)
    return (
      <main className="setup-page">
        <h1>Chưa tải được không gian của bạn</h1>
        <p>{result.error}</p>
        <a href="/">Thử lại</a>
      </main>
    );
  return (
    <Dashboard initial={result.value} mode="cloud" ownerId={ownerId} initialSection={section} />
  );
}
export const dashboardSections = [
  'market',
  'home',
  'projects',
  'tasks',
  'configs',
  'chat',
  'settings',
  'gym',
  'ai-usage',
  'vault',
  'monitor',
  'news',
  'review',
] as const;
