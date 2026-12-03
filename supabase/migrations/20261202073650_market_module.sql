-- Additive market module. Does not modify existing application data.
begin;

create table public.market_accounts (
  user_id uuid primary key references auth.users(id),
  revision bigint not null default 0 check(revision>=0)
);
create table public.market_records (
  sequence bigint generated always as identity unique,
  user_id uuid not null references auth.users(id), id uuid not null,
  kind text not null check(kind in ('watchlist','ledger','journal','alert','notice','backtest','rules','note')),
  payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=2000000),
  archived boolean not null default false,
  version bigint not null default 1,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key(user_id,id)
);
create index market_records_kind on public.market_records(user_id,kind) where not archived;
create table public.market_mutations (
  user_id uuid not null references auth.users(id), request_id uuid not null,
  fingerprint text not null, revision bigint not null,
  created_at timestamptz not null default now(), primary key(user_id,request_id)
);
create table public.market_audit (
  id bigint generated always as identity primary key, user_id uuid not null references auth.users(id),
  request_id uuid not null, operations jsonb not null, created_at timestamptz not null default now()
);
create index market_audit_owner_date on public.market_audit(user_id,created_at desc);
create table public.market_data (
  id bigint generated always as identity primary key,
  sync_run uuid not null,
  kind text not null check(kind in ('symbol','bar','action','financial','news','calendar')),
  key text not null check(length(key) between 1 and 300),
  symbol text not null default '' check(symbol='' or symbol ~ '^[A-Z0-9]{2,12}$'),
  date date, source text not null check(length(source) between 1 and 200),
  version bigint not null check(version>0), fingerprint text not null,
  payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=100000),
  fetched_at timestamptz not null default now(),
  unique(kind,key,source,version)
);
create index market_data_lookup on public.market_data(kind,symbol,date desc);
create index market_data_versions on public.market_data(kind,key,source,version desc);
create table public.market_sync_runs (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'running' check(status in ('running','done','failed')),
  detail text not null default '', started_at timestamptz not null default now(),
  finished_at timestamptz, lease_until timestamptz not null default now()+interval '55 seconds'
);
create index market_sync_recent on public.market_sync_runs(started_at desc);
alter table public.market_data add foreign key(sync_run) references public.market_sync_runs(id);

alter table public.market_accounts enable row level security;
alter table public.market_records enable row level security;
alter table public.market_mutations enable row level security;
alter table public.market_audit enable row level security;
alter table public.market_data enable row level security;
alter table public.market_sync_runs enable row level security;
create policy owner_read on public.market_accounts for select to authenticated
  using(user_id=(select auth.uid()) and (select public.is_app_owner()));
create policy owner_read on public.market_records for select to authenticated
  using(user_id=(select auth.uid()) and (select public.is_app_owner()));
create policy owner_read on public.market_audit for select to authenticated
  using(user_id=(select auth.uid()) and (select public.is_app_owner()));
create policy market_read on public.market_data for select to authenticated using((select public.is_app_owner()));
create policy market_read on public.market_sync_runs for select to authenticated using((select public.is_app_owner()));

create view public.market_data_current with (security_invoker=true) as
  select distinct on (d.kind,d.key,d.source) d.id,d.kind,d.key,d.symbol,d.date,d.source,d.version,d.payload,d.fetched_at
  from public.market_data d join public.market_sync_runs r on r.id=d.sync_run
  where r.status='done' order by d.kind,d.key,d.source,d.version desc;
revoke all on public.market_accounts,public.market_records,public.market_mutations,public.market_audit,
  public.market_data,public.market_data_current,public.market_sync_runs from public,anon,authenticated;
grant select on public.market_accounts,public.market_records,public.market_audit,
  public.market_data,public.market_data_current,public.market_sync_runs to authenticated;
grant all on public.market_accounts,public.market_records,public.market_mutations,public.market_audit,
  public.market_data,public.market_data_current,public.market_sync_runs to service_role;
grant usage,select on sequence public.market_audit_id_seq,public.market_data_id_seq,public.market_records_sequence_seq to service_role;

-- Only the server may call these RPCs. It authenticates/MFA-checks and validates
-- domain rules first; the revision fence makes the checked snapshot atomic.
create function public.market_commit(p_user uuid,p_request uuid,p_expected bigint,p_operations jsonb,p_command jsonb default null,p_data_revision uuid default null)
returns bigint language plpgsql security definer set search_path='' as $$
declare v_revision bigint; v_prior public.market_mutations; v_op jsonb; v_kind text;
  v_id uuid; v_before public.market_records; v_hash text := md5(coalesce(p_command,p_operations)::text);
begin
  if not exists(select 1 from private.app_owner where user_id=p_user) then raise exception 'unauthorized'; end if;
  if jsonb_typeof(p_operations)<>'array' or jsonb_array_length(p_operations)>2000
    or octet_length(p_operations::text)>4000000 then raise exception 'invalid_operation'; end if;
  perform pg_advisory_xact_lock(hashtext('jarvis-market-sync'));
  insert into public.market_accounts(user_id) values(p_user) on conflict do nothing;
  select revision into v_revision from public.market_accounts where user_id=p_user for update;
  select * into v_prior from public.market_mutations where user_id=p_user and request_id=p_request;
  if found then
    if v_prior.fingerprint<>v_hash then raise exception 'request_mismatch'; end if;
    return v_prior.revision;
  end if;
  if p_expected is distinct from v_revision then raise exception 'version_conflict'; end if;
  if p_data_revision is distinct from (select id from public.market_sync_runs where status='done' order by finished_at desc,id desc limit 1)
    then raise exception 'data_version_conflict'; end if;
  for v_op in select value from jsonb_array_elements(p_operations) loop
    v_kind := v_op->>'kind'; v_id := (v_op->>'id')::uuid;
    if v_id is null or v_kind not in ('watchlist','ledger','journal','alert','notice','backtest','rules','note')
      or jsonb_typeof(v_op->'payload') is distinct from 'object' then raise exception 'invalid_operation'; end if;
    select * into v_before from public.market_records where user_id=p_user and id=v_id;
    if found and (v_kind='ledger' or v_before.kind='ledger') then raise exception 'immutable_ledger'; end if;
    if found and v_before.kind<>v_kind then raise exception 'invalid_operation'; end if;
    if v_kind='ledger' and coalesce((v_op->>'archived')::boolean,false) then raise exception 'immutable_ledger'; end if;
    insert into public.market_records(user_id,id,kind,payload,archived)
      values(p_user,v_id,v_kind,v_op->'payload',coalesce((v_op->>'archived')::boolean,false))
      on conflict(user_id,id) do update set payload=excluded.payload,archived=excluded.archived,
        version=market_records.version+1,updated_at=now();
  end loop;
  v_revision:=v_revision+1;
  update public.market_accounts set revision=v_revision where user_id=p_user;
  insert into public.market_mutations values(p_user,p_request,v_hash,v_revision,now());
  insert into public.market_audit(user_id,request_id,operations) values(p_user,p_request,p_operations);
  return v_revision;
end;
$$;

create function public.market_replay(p_user uuid,p_request uuid,p_command jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare v_prior public.market_mutations;
begin
  if not exists(select 1 from private.app_owner where user_id=p_user) then raise exception 'unauthorized'; end if;
  select * into v_prior from public.market_mutations where user_id=p_user and request_id=p_request;
  if not found then return null; end if;
  if v_prior.fingerprint<>md5(p_command::text) then raise exception 'request_mismatch'; end if;
  return v_prior.revision;
end;
$$;

create function public.market_begin_sync(p_force boolean default false) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('jarvis-market-sync'));
  if exists(select 1 from public.market_sync_runs where status='running' and lease_until>now()) then return null; end if;
  if not p_force and exists(select 1 from public.market_sync_runs where started_at>now()-interval '15 minutes') then return null; end if;
  update public.market_sync_runs set status='failed',finished_at=now(),detail='Lượt chạy hết thời gian.'
    where status='running';
  insert into public.market_sync_runs default values returning id into v_id;
  return v_id;
end;
$$;

create function public.market_ingest(p_run uuid,p_kind text,p_rows jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare v_row jsonb; v_latest public.market_data; v_hash text; v_count integer:=0; v_next bigint;
begin
  perform 1 from public.market_sync_runs where id=p_run and status='running' and lease_until>now() for update;
  if not found then raise exception 'stale_sync'; end if;
  if p_kind not in ('symbol','bar','action','financial','news','calendar') or jsonb_typeof(p_rows)<>'array'
    or jsonb_array_length(p_rows)>2000 then raise exception 'invalid_dataset'; end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    select d.* into v_latest from public.market_data d join public.market_sync_runs r on r.id=d.sync_run
      where d.kind=p_kind and d.key=v_row->>'key' and d.source=v_row->>'source' and (r.status='done' or r.id=p_run)
      order by d.version desc limit 1;
    v_hash:=md5(((v_row->'payload')-'fetched_at'-'as_of'-'version')::text);
    if found and v_latest.fingerprint=v_hash then continue; end if;
    select coalesce(max(version),0)+1 into v_next from public.market_data
      where kind=p_kind and key=v_row->>'key' and source=v_row->>'source';
    insert into public.market_data(sync_run,kind,key,symbol,date,source,version,fingerprint,payload)
      values(p_run,p_kind,v_row->>'key',coalesce(v_row->>'symbol',''),(v_row->>'date')::date,
        v_row->>'source',v_next,v_hash,v_row->'payload');
    v_count:=v_count+1;
  end loop;
  return v_count;
end;
$$;
create function public.market_finish_sync(p_run uuid,p_status text,p_detail text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_status not in ('done','failed') then raise exception 'invalid_status'; end if;
  perform pg_advisory_xact_lock(hashtext('jarvis-market-sync'));
  update public.market_sync_runs set status=p_status,detail=left(p_detail,1000),finished_at=now()
    where id=p_run and status='running' and (p_status='failed' or lease_until>now());
  if not found then raise exception 'stale_sync'; end if;
end;
$$;
revoke all on function public.market_commit(uuid,uuid,bigint,jsonb,jsonb,uuid),public.market_replay(uuid,uuid,jsonb),public.market_begin_sync(boolean),
  public.market_ingest(uuid,text,jsonb),public.market_finish_sync(uuid,text,text) from public,anon,authenticated;
grant execute on function public.market_commit(uuid,uuid,bigint,jsonb,jsonb,uuid),public.market_replay(uuid,uuid,jsonb),public.market_begin_sync(boolean),
  public.market_ingest(uuid,text,jsonb),public.market_finish_sync(uuid,text,text) to service_role;

-- Invalidation signals only; clients re-read through their authenticated server actions.
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.market_accounts,public.market_sync_runs;
  end if;
end $$;
commit;
