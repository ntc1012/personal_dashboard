import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { githubSource } from '../integration-model';
import { providerApi } from './connected-providers';

type Project = {
  id: string;
  repo_url: string;
  vercel_project_id: string | null;
  archived_at: string | null;
};
type Candidate = { name: string; repo: string; vercel: string };
function stableId(user: string, key: string) {
  const hash = createHash('sha256').update(`${user}:${key}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
export async function discoverProjects(db: SupabaseClient, user: string) {
  // Serialize discovery for each 30-minute window, including manual syncs.
  const claim = await db.rpc('claim_job', {
    p_user: user,
    p_name: 'project_discovery',
    p_key: String(Math.floor(Date.now() / 1800000)),
  });
  if (claim.error) throw new Error('Không kiểm tra được lịch tìm dự án.');
  if (!claim.data) return '';
  let detail = '';
  try {
    const candidates: Candidate[] = [];
    const reposById = new Map<string, string>();
    let errors = 0;
    if (process.env.GITHUB_TOKEN) {
      try {
        for (let page = 1; page <= 10; page++) {
          const list = await providerApi(
            `https://api.github.com/user/repos?affiliation=owner&per_page=100&page=${page}`,
            process.env.GITHUB_TOKEN,
          );
          if (!Array.isArray(list)) throw new Error('invalid');
          for (const repo of list) {
            const key = githubSource(repo.html_url || '');
            if (!key || repo.archived || repo.fork) continue;
            reposById.set(String(repo.id), key);
            candidates.push({
              name: String(repo.name || key).slice(0, 120),
              repo: `https://github.com/${key}`,
              vercel: '',
            });
          }
          if (list.length < 100) break;
          if (page === 10) throw new Error('too many');
        }
      } catch {
        errors++;
      }
    }
    if (process.env.VERCEL_TOKEN) {
      try {
        let until = '';
        for (let page = 0; page < 10; page++) {
          const params = new URLSearchParams({ limit: '100' });
          if (process.env.VERCEL_TEAM_ID) params.set('teamId', process.env.VERCEL_TEAM_ID);
          if (until) params.set('until', until);
          const result = await providerApi(
            `https://api.vercel.com/v9/projects?${params}`,
            process.env.VERCEL_TOKEN,
          );
          if (!Array.isArray(result.projects)) throw new Error('invalid');
          for (const project of result.projects) {
            if (typeof project.id !== 'string' || !/^prj_[a-zA-Z0-9]+$/.test(project.id)) continue;
            const linked = project.link || {};
            const repo =
              reposById.get(String(linked.repoId || '')) ||
              githubSource(`https://github.com/${linked.org || ''}/${linked.repo || ''}`);
            const existing =
              repo && candidates.find((c) => githubSource(c.repo) === repo && !c.vercel);
            if (existing) existing.vercel = project.id;
            else
              candidates.push({
                name: String(project.name || 'Vercel').slice(0, 120),
                repo: repo ? `https://github.com/${repo}` : '',
                vercel: project.id,
              });
          }
          if (!result.pagination?.next) break;
          until = String(result.pagination.next);
          if (page === 9) throw new Error('too many');
        }
      } catch {
        errors++;
      }
    }
    const existing = await db
      .from('projects')
      .select('id,repo_url,vercel_project_id,archived_at')
      .eq('user_id', user)
      .limit(1001);
    if (existing.error || !existing.data || existing.data.length > 1000)
      throw new Error('Không đọc được danh sách dự án.');
    const projects = existing.data as Project[];
    let added = 0;
    for (const c of candidates) {
      const repo = githubSource(c.repo);
      const matches = projects.filter(
        (p) =>
          (repo && githubSource(p.repo_url) === repo) ||
          (c.vercel && p.vercel_project_id === c.vercel),
      );
      if (matches.length > 1) continue;
      const match = matches[0];
      if (match) {
        if (match.archived_at) continue;
        const patch: { repo_url?: string; vercel_project_id?: string } = {};
        if (!match.repo_url && c.repo) patch.repo_url = c.repo;
        if (!match.vercel_project_id && c.vercel) patch.vercel_project_id = c.vercel;
        if (Object.keys(patch).length) {
          const updated = await db
            .from('projects')
            .update(patch)
            .eq('id', match.id)
            .eq('user_id', user)
            .is('archived_at', null);
          if (updated.error) throw new Error('Không cập nhật được liên kết dự án.');
          Object.assign(match, patch);
        }
        continue;
      }
      if (projects.filter((p) => !p.archived_at).length >= 100) {
        errors++;
        break;
      }
      const id = stableId(user, repo ? `github:${repo}` : `vercel:${c.vercel}`);
      const inserted = await db
        .from('projects')
        .upsert(
          {
            id,
            user_id: user,
            name: c.name,
            category: 'personal',
            status: 'active',
            repo_url: c.repo,
            vercel_project_id: c.vercel || null,
          },
          { onConflict: 'id', ignoreDuplicates: true },
        );
      if (inserted.error) throw new Error('Không thêm được dự án đã phát hiện.');
      projects.push({
        id,
        repo_url: c.repo,
        vercel_project_id: c.vercel || null,
        archived_at: null,
      });
      added++;
    }
    detail = `Phát hiện ${added} dự án mới${errors ? `; ${errors} nguồn hoặc giới hạn cần kiểm tra` : ''}.`;
    await db
      .from('job_runs')
      .update({ status: 'done', detail, finished_at: new Date().toISOString() })
      .eq('id', claim.data);
    return detail;
  } catch {
    await db
      .from('job_runs')
      .update({
        status: 'failed',
        detail: 'Không hoàn tất tìm dự án.',
        finished_at: new Date().toISOString(),
      })
      .eq('id', claim.data);
    return 'Chưa hoàn tất tìm dự án; các nguồn đã có vẫn được đồng bộ.';
  }
}
