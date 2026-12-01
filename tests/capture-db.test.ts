import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readdir, readFile } from 'node:fs/promises';

test('capture sync is idempotent, rejects stale edits and isolates owners', async () => {
  const db = new PGlite();
  const owner = 'a0000000-0000-4000-8000-000000000001';
  const other = 'b0000000-0000-4000-8000-000000000001';
  const item = 'c0000000-0000-4000-8000-000000000001';
  const event = 'd0000000-0000-4000-8000-000000000001';
  try {
    await db.exec(
      `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create table auth.mfa_factors(id uuid primary key,user_id uuid,status text);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal','aal1') $$;grant usage on schema public,auth to anon,authenticated,service_role;insert into auth.users values('${owner}'),('${other}');`,
    );
    for (const file of (await readdir('supabase/migrations'))
      .filter((f) => f.endsWith('.sql'))
      .sort())
      await db.exec(await readFile('supabase/migrations/' + file, 'utf8'));
    await db.exec(
      `insert into private.app_owner values('${owner}');set role authenticated;select set_config('request.jwt.claim.sub','${owner}',false);`,
    );
    const fields = JSON.stringify({
      kind: 'note',
      original: 'Hello',
      title: 'Hello',
      status: 'inbox',
      source: 'app',
    });
    const apply = (eventId: string, id: string, op: string, version: number, payload: string) =>
      db.query<{ result: any }>(
        "select public.apply_capture_event($1,$2,$3,$4,$5,'2026-12-01T03:00:00Z') result",
        [eventId, id, op, version, payload],
      );
    const first = await apply(event, item, 'create', 0, fields);
    assert.equal(first.rows[0].result.status, 'applied');
    assert.equal(
      (await apply(event, item, 'create', 0, fields)).rows[0].result.status,
      'duplicate',
    );
    const changed = await apply(
      'f0000000-0000-4000-8000-000000000001',
      item,
      'update',
      1,
      JSON.stringify({ status: 'later' }),
    );
    assert.equal(changed.rows[0].result.item.version, 2);
    assert.equal(changed.rows[0].result.item.status, 'later');
    await assert.rejects(
      apply(
        'e0000000-0000-4000-8000-000000000001',
        item,
        'update',
        1,
        JSON.stringify({ title: 'bad' }),
      ),
      /version_conflict/,
    );
    await db.exec(`select set_config('request.jwt.claim.sub','${other}',false);`);
    assert.equal((await db.query('select * from public.capture_items')).rows.length, 0);
    await assert.rejects(
      apply(
        'e0000000-0000-4000-8000-000000000002',
        item,
        'update',
        1,
        JSON.stringify({ title: 'bad' }),
      ),
      /unauthorized/,
    );
  } finally {
    await db.close();
  }
});
