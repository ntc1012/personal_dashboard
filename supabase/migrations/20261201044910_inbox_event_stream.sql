begin;
-- Captures are a projection; the immutable event record is the synchronization source.
create table public.capture_items (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  kind text not null check (kind in ('video','music','book','article','note')),
  original text not null check (length(original) between 1 and 10000),
  url text check (url is null or (length(url) <= 4000 and url ~ '^https?://')),
  normalized_url text check (normalized_url is null or (length(normalized_url) <= 4000 and normalized_url ~ '^https?://')),
  title text not null check (length(title) <= 10000),
  author text not null default '' check(length(author) <= 500),
  cover_url text check(cover_url is null or (length(cover_url) <= 4000 and cover_url ~ '^https?://')),
  notes text not null default '' check(length(notes) <= 5000),
  tags text[] not null default '{}' check(cardinality(tags) <= 30),
  project_id uuid,
  status text not null check (status in ('inbox','later','done','archived')),
  source text not null check (source in ('app','share','bookmarklet','telegram','assistant')),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status_changed_at timestamptz not null default now(),
  unique(id,user_id),
  foreign key(project_id,user_id) references public.projects(id,user_id)
);
create index capture_items_owner_updated on public.capture_items(user_id, updated_at desc);
create table public.capture_events (
  event_id uuid primary key,
  user_id uuid not null references auth.users(id),
  capture_id uuid not null,
  operation text not null check(operation in ('create','update')),
  base_version integer not null check(base_version >= 0),
  fields jsonb not null check(jsonb_typeof(fields) = 'object'),
  occurred_at timestamptz not null default now(),
  foreign key(capture_id,user_id) references public.capture_items(id,user_id)
);
create index capture_events_owner_time on public.capture_events(user_id, occurred_at, event_id);
alter table public.capture_items enable row level security;
alter table public.capture_events enable row level security;
revoke all on public.capture_items, public.capture_events from public, anon, authenticated;
grant select on public.capture_items, public.capture_events to authenticated;
create policy capture_items_read on public.capture_items for select to authenticated using ((select public.is_app_owner()) and user_id = (select auth.uid()));
create policy capture_events_read on public.capture_events for select to authenticated using ((select public.is_app_owner()) and user_id = (select auth.uid()));

-- Exactly-once per event ID and optimistic locking; caller must resolve conflicts.
create function public.apply_capture_event(p_event uuid, p_id uuid, p_operation text, p_base integer, p_fields jsonb, p_created timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); current_row public.capture_items; prior public.capture_events;
begin
  if not public.is_app_owner() or uid is null then raise exception 'unauthorized'; end if;
  if p_event is null or p_id is null or p_created is null or p_base is null or p_base < 0 or p_operation not in ('create','update') or jsonb_typeof(p_fields) is distinct from 'object' then raise exception 'invalid_capture'; end if;
  if exists (select 1 from jsonb_object_keys(p_fields) k where k not in ('kind','original','url','normalized_url','title','author','cover_url','notes','tags','project_id','status','source')) then raise exception 'invalid_fields'; end if;
  if p_fields ? 'tags' and (jsonb_typeof(p_fields->'tags') <> 'array' or jsonb_array_length(p_fields->'tags') > 30 or exists(select 1 from jsonb_array_elements(p_fields->'tags') tag where jsonb_typeof(tag) <> 'string' or length(trim(both '"' from tag::text)) > 60)) then raise exception 'invalid_tags'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text, 0));
  select * into prior from public.capture_events where event_id=p_event;
  if found then
    if prior.user_id <> uid or prior.capture_id <> p_id or prior.operation <> p_operation or prior.base_version <> p_base or prior.fields <> p_fields or prior.occurred_at <> p_created then raise exception 'event_id_conflict'; end if;
    select * into current_row from public.capture_items where id=p_id and user_id=uid;
    return jsonb_build_object('status','duplicate','item',to_jsonb(current_row));
  end if;
  select * into current_row from public.capture_items where id=p_id and user_id=uid for update;
  if p_operation='create' then
    if found or p_base <> 0 then raise exception 'version_conflict'; end if;
    insert into public.capture_items(id,user_id,kind,original,url,normalized_url,title,author,cover_url,notes,tags,project_id,status,source,created_at,status_changed_at)
    values(p_id,uid,p_fields->>'kind',p_fields->>'original',p_fields->>'url',p_fields->>'normalized_url',p_fields->>'title',coalesce(p_fields->>'author',''),p_fields->>'cover_url',coalesce(p_fields->>'notes',''),case when p_fields ? 'tags' then array(select jsonb_array_elements_text(p_fields->'tags')) else '{}' end,(p_fields->>'project_id')::uuid,coalesce(p_fields->>'status','inbox'),coalesce(p_fields->>'source','app'),p_created,p_created) returning * into current_row;
  else
    if not found or current_row.version <> p_base then raise exception 'version_conflict'; end if;
    update public.capture_items set
      kind=case when p_fields ? 'kind' then p_fields->>'kind' else kind end,
      original=case when p_fields ? 'original' then p_fields->>'original' else original end,
      url=case when p_fields ? 'url' then p_fields->>'url' else url end,
      normalized_url=case when p_fields ? 'normalized_url' then p_fields->>'normalized_url' else normalized_url end,
      title=case when p_fields ? 'title' then p_fields->>'title' else title end,
      author=case when p_fields ? 'author' then p_fields->>'author' else author end,
      cover_url=case when p_fields ? 'cover_url' then p_fields->>'cover_url' else cover_url end,
      notes=case when p_fields ? 'notes' then p_fields->>'notes' else notes end,
      tags=case when p_fields ? 'tags' then array(select jsonb_array_elements_text(p_fields->'tags')) else tags end,
      project_id=case when p_fields ? 'project_id' then (p_fields->>'project_id')::uuid else project_id end,
      status=case when p_fields ? 'status' then p_fields->>'status' else status end,
      status_changed_at=case when p_fields ? 'status' and p_fields->>'status' is distinct from status then p_created else status_changed_at end,
      source=case when p_fields ? 'source' then p_fields->>'source' else source end,
      version=version+1, updated_at=now()
    where id=p_id and user_id=uid returning * into current_row;
  end if;
  insert into public.capture_events(event_id,user_id,capture_id,operation,base_version,fields,occurred_at) values(p_event,uid,p_id,p_operation,p_base,p_fields,p_created);
  return jsonb_build_object('status','applied','item',to_jsonb(current_row));
end $$;
revoke all on function public.apply_capture_event(uuid,uuid,text,integer,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.apply_capture_event(uuid,uuid,text,integer,jsonb,timestamptz) to authenticated;
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') and
     not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='capture_items') then
    alter publication supabase_realtime add table public.capture_items;
  end if;
end $$;
commit;
