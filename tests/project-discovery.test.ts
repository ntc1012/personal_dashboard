import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverProjects } from '../src/lib/server/project-discovery';

test('discovery matches Vercel by repository ID and respects archived projects', async () => {
  const originalFetch = global.fetch;
  const github = process.env.GITHUB_TOKEN,
    vercel = process.env.VERCEL_TOKEN;
  process.env.GITHUB_TOKEN = 'test';
  process.env.VERCEL_TOKEN = 'test';
  const projects: any[] = [
    {
      id: 'old',
      repo_url: 'https://github.com/owner/archived',
      vercel_project_id: null,
      archived_at: '2026-01-01',
    },
  ];
  const db: any = {
    rpc: async () => ({ data: 'claim', error: null }),
    from: (table: string) => ({
      select: () => ({ eq: () => ({ limit: async () => ({ data: [...projects], error: null }) }) }),
      update: () => ({ eq: () => ({ eq: () => ({ is: async () => ({ error: null }) }) }) }),
      upsert: async (value: any) => {
        projects.push({ ...value, archived_at: null });
        return { error: null };
      },
    }),
  };
  // job status updates end at eq(), unlike project updates.
  const from = db.from;
  db.from = (table: string) =>
    table === 'job_runs' ? { update: () => ({ eq: async () => ({ error: null }) }) } : from(table);
  global.fetch = async (input) =>
    new Response(
      JSON.stringify(
        String(input).includes('github.com')
          ? [
              { id: 42, name: 'new', html_url: 'https://github.com/owner/new' },
              { id: 43, name: 'archived', html_url: 'https://github.com/owner/archived' },
            ]
          : { projects: [{ id: 'prj_ABC', name: 'new', link: { repoId: 42 } }], pagination: {} },
      ),
    );
  try {
    const result = await discoverProjects(db, 'a0000000-0000-4000-8000-000000000001');
    assert.match(result, /1 dự án mới/);
    assert.equal(projects.length, 2);
    assert.equal(projects[1].repo_url, 'https://github.com/owner/new');
    assert.equal(projects[1].vercel_project_id, 'prj_ABC');
  } finally {
    global.fetch = originalFetch;
    if (github === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = github;
    if (vercel === undefined) delete process.env.VERCEL_TOKEN;
    else process.env.VERCEL_TOKEN = vercel;
  }
});
