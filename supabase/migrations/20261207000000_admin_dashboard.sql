-- Admin dashboard: app-wide analytics and support tools for the people who run MindIndex.
-- Run after 20261204000000_conversations.sql. Safe to run twice.
--
-- The app still never uses the service_role key. Admins are listed in a private
-- table, and every function below checks the caller is on it before reading
-- across workspaces. Admins see counts, emails and file names, never chat text
-- or document contents.
--
-- Make yourself an admin once, in the SQL editor:
--   insert into private.platform_admins (user_id)
--   select id from auth.users where email = 'you@example.com';

create table if not exists private.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Every admin action, so changes made on someone's behalf can be traced.
create table if not exists private.admin_log (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users (id) on delete set null,
  admin_email text not null default '',
  action text not null,
  target_id uuid,
  target_label text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_log_created_idx on private.admin_log (id desc);
create index if not exists messages_created_idx on public.messages (created_at) where role = 'user';
create index if not exists documents_created_idx on public.documents (created_at);

revoke all on table private.platform_admins, private.admin_log from public, anon, authenticated;

-- Helpers ------------------------------------------------------------------------------

create or replace function private.require_platform_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_signed_in bigint;
begin
  if not exists (select 1 from private.platform_admins where user_id = v_user) then
    perform private.fail('Not found.');
  end if;
  -- A stolen session is only useful for admin work within 12 hours of signing in.
  -- amr records when each sign-in method was used; refreshing a token keeps it.
  select max((a ->> 'timestamp')::bigint) into v_signed_in
  from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a;
  if v_signed_in is null or to_timestamp(v_signed_in) < now() - interval '12 hours' then
    perform private.fail('For safety, admin tools need a recent sign-in. Sign out and sign in again.');
  end if;
  return v_user;
end;
$$;

create or replace function private.admin_record(p_action text, p_target uuid, p_label text, p_details jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.admin_log (admin_id, admin_email, action, target_id, target_label, details)
  values ((select auth.uid()), private.current_email(), p_action, p_target, left(coalesce(p_label, ''), 200), coalesce(p_details, '{}'::jsonb));
$$;

-- Admins can't act on themselves or other admins, so one admin account can't lock out the rest.
create or replace function private.admin_target(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  select coalesce(u.email, '') into v_email from auth.users u where u.id = p_user;
  if not found then
    perform private.fail('User not found.');
  end if;
  if exists (select 1 from private.platform_admins where user_id = p_user) then
    perform private.fail('Admin accounts can''t be changed here. Do it in the Supabase dashboard.');
  end if;
  return v_email;
end;
$$;

-- Read --------------------------------------------------------------------------------

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.platform_admins where user_id = (select auth.uid()));
$$;

-- Everything the overview page shows, in one round trip. Days are UTC.
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_result jsonb;
begin
  perform private.require_platform_admin();

  select jsonb_build_object(
    'totals', jsonb_build_object(
      'users', (select count(*) from auth.users),
      'unconfirmed', (select count(*) from auth.users where email_confirmed_at is null),
      'newUsers7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
      'activeUsers1d', (select count(distinct user_id) from public.messages
                        where role = 'user' and created_at > now() - interval '1 day'),
      'activeUsers7d', (select count(distinct user_id) from public.messages
                        where role = 'user' and created_at > now() - interval '7 days'),
      'activeUsers30d', (select count(distinct user_id) from public.messages
                         where role = 'user' and created_at > now() - interval '30 days'),
      'workspaces', (select count(*) from public.workspaces),
      'documents', (select count(*) from public.documents where status = 'ready'),
      'passages', (select coalesce(sum(chunk_count), 0) from public.documents where status = 'ready'),
      'storageBytes', (select coalesce(sum(size_bytes), 0) from public.documents where status = 'ready'),
      'questions', (select count(*) from public.messages where role = 'user'),
      'questions7d', (select count(*) from public.messages where role = 'user' and created_at > now() - interval '7 days'),
      'stopped7d', (select count(*) from public.messages
                    where role = 'assistant' and stopped and created_at > now() - interval '7 days'),
      'conversations', (select count(*) from public.conversations),
      'tokensToday', (select coalesce(sum(tokens), 0) from private.ai_usage where day = v_today),
      'tokens7d', (select coalesce(sum(tokens), 0) from private.ai_usage where day > v_today - 7),
      'stuckUploads', (select count(*) from public.documents
                       where status = 'processing' and created_at < now() - interval '15 minutes'),
      'bannedUsers', (select count(*) from auth.users where banned_until > now())
    ),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'signups', (select count(*) from auth.users u
                    where (u.created_at at time zone 'utc')::date = d.day),
        'questions', (select count(*) from public.messages m
                      where m.role = 'user' and (m.created_at at time zone 'utc')::date = d.day),
        'activeUsers', (select count(distinct m.user_id) from public.messages m
                        where m.role = 'user' and (m.created_at at time zone 'utc')::date = d.day),
        'uploads', (select count(*) from public.documents doc
                    where (doc.created_at at time zone 'utc')::date = d.day),
        'tokens', (select coalesce(sum(a.tokens), 0) from private.ai_usage a where a.day = d.day)
      ) order by d.day)
      from (select generate_series(v_today - 29, v_today, interval '1 day')::date as day) d
    ),
    'fileTypes', (
      select coalesce(jsonb_agg(jsonb_build_object('extension', extension, 'count', n) order by n desc), '[]'::jsonb)
      from (select extension, count(*) as n from public.documents where status = 'ready' group by extension) t
    ),
    'signInMethods', (
      select coalesce(jsonb_agg(jsonb_build_object('provider', provider, 'count', n) order by n desc), '[]'::jsonb)
      from (select coalesce(raw_app_meta_data ->> 'provider', 'email') as provider, count(*) as n
            from auth.users group by 1) t
    ),
    'topWorkspaces', (
      select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t."questions30d" desc, t.documents desc), '[]'::jsonb)
      from (
        select w.id, w.name,
          (select count(*) from public.workspace_members m where m.workspace_id = w.id) as members,
          (select count(*) from public.documents doc where doc.workspace_id = w.id and doc.status = 'ready') as documents,
          (select count(*) from public.messages m
           where m.workspace_id = w.id and m.role = 'user' and m.created_at > now() - interval '30 days') as "questions30d"
        from public.workspaces w
        order by 5 desc, 4 desc
        limit 8
      ) t
    ),
    'topUsersToday', (
      select coalesce(jsonb_agg(jsonb_build_object('id', a.user_id, 'email', coalesce(u.email, ''), 'tokens', a.tokens)
                                order by a.tokens desc), '[]'::jsonb)
      from (select user_id, tokens from private.ai_usage where day = v_today order by tokens desc limit 8) a
      left join auth.users u on u.id = a.user_id
    ),
    'nearLimits', (
      select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
      from (
        select w.id, w.name,
          (select count(*) from public.documents doc where doc.workspace_id = w.id) as documents,
          (select coalesce(sum(doc.chunk_count), 0) from public.documents doc where doc.workspace_id = w.id) as passages,
          (select count(*) from public.messages m where m.workspace_id = w.id) as messages
        from public.workspaces w
      ) t
      where t.documents >= 240 or t.passages >= 24000 or t.messages >= 8000
    )
  ) into v_result;

  return v_result;
end;
$$;

-- Search by email (any part of it). Up to 20 people, newest first.
create or replace function public.admin_find_users(p_query text)
returns table (
  id uuid,
  email text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  confirmed boolean,
  banned boolean,
  is_admin boolean,
  workspaces bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := left(btrim(coalesce(p_query, '')), 200);
begin
  perform private.require_platform_admin();
  return query
  select u.id, coalesce(u.email, '')::text, u.created_at, u.last_sign_in_at,
    u.email_confirmed_at is not null,
    coalesce(u.banned_until > now(), false),
    exists (select 1 from private.platform_admins a where a.user_id = u.id),
    (select count(*) from public.workspace_members m where m.user_id = u.id)
  from auth.users u
  where v_query = ''
     or u.email ilike '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%'
     or u.id::text = v_query
  order by u.created_at desc
  limit 20;
end;
$$;

-- One person: account, workspaces and usage. No chat text.
create or replace function public.admin_user_detail(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_result jsonb;
begin
  perform private.require_platform_admin();
  select jsonb_build_object(
    'id', u.id,
    'email', coalesce(u.email, ''),
    'createdAt', u.created_at,
    'lastSignInAt', u.last_sign_in_at,
    'confirmed', u.email_confirmed_at is not null,
    'banned', coalesce(u.banned_until > now(), false),
    'isAdmin', exists (select 1 from private.platform_admins a where a.user_id = u.id),
    'provider', coalesce(u.raw_app_meta_data ->> 'provider', 'email'),
    'tokensToday', (select coalesce(sum(tokens), 0) from private.ai_usage where user_id = u.id and day = v_today),
    'tokens7d', (select coalesce(sum(tokens), 0) from private.ai_usage where user_id = u.id and day > v_today - 7),
    'documents', (select count(*) from public.documents where user_id = u.id and status = 'ready'),
    'questions', (select count(*) from public.messages where user_id = u.id and role = 'user'),
    'lastQuestionAt', (select max(created_at) from public.messages where user_id = u.id and role = 'user'),
    'workspaces', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', w.id, 'name', w.name, 'role', m.role, 'joinedAt', m.joined_at) order by m.joined_at), '[]'::jsonb)
      from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
      where m.user_id = u.id
    )
  ) into v_result
  from auth.users u
  where u.id = p_user;

  if v_result is null then
    perform private.fail('User not found.');
  end if;
  return v_result;
end;
$$;

-- Search by name or id. Up to 20 workspaces, newest first.
create or replace function public.admin_find_workspaces(p_query text)
returns table (
  id uuid,
  name text,
  owner_email text,
  members bigint,
  documents bigint,
  passages bigint,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := left(btrim(coalesce(p_query, '')), 200);
begin
  perform private.require_platform_admin();
  return query
  select w.id, w.name,
    coalesce((select m.email from public.workspace_members m where m.workspace_id = w.id and m.role = 'owner'), '')::text,
    (select count(*) from public.workspace_members m where m.workspace_id = w.id),
    (select count(*) from public.documents doc where doc.workspace_id = w.id and doc.status = 'ready'),
    (select coalesce(sum(doc.chunk_count), 0)::bigint from public.documents doc where doc.workspace_id = w.id),
    w.created_at
  from public.workspaces w
  where v_query = ''
     or w.name ilike '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%'
     or w.id::text = v_query
  order by w.created_at desc
  limit 20;
end;
$$;

create or replace function public.admin_recent_actions()
returns table (id bigint, admin_email text, action text, target_label text, details jsonb, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select l.id, l.admin_email, l.action, l.target_label, l.details, l.created_at
  from private.admin_log l
  order by l.id desc
  limit 30;
end;
$$;

-- Support actions ------------------------------------------------------------------------

-- "I never got the confirmation email."
create or replace function public.admin_confirm_email(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  perform private.require_platform_admin();
  v_email := private.admin_target(p_user);
  update auth.users set email_confirmed_at = now() where id = p_user and email_confirmed_at is null;
  if not found then
    perform private.fail('That email is already confirmed.');
  end if;
  perform private.admin_record('user.email_confirmed', p_user, v_email);
end;
$$;

-- "I hit the daily AI limit and need to finish something today."
create or replace function public.admin_reset_ai_limit(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_tokens bigint;
begin
  perform private.require_platform_admin();
  v_email := private.admin_target(p_user);
  delete from private.ai_usage
  where user_id = p_user and day = (now() at time zone 'utc')::date
  returning tokens into v_tokens;
  if v_tokens is null then
    perform private.fail('They haven''t used any AI today.');
  end if;
  perform private.admin_record('user.ai_limit_reset', p_user, v_email, jsonb_build_object('tokens', v_tokens));
end;
$$;

-- Supabase Auth refuses sign-in and session refresh for a banned account, so an
-- open session ends when its access token expires (an hour at most).
create or replace function public.admin_set_banned(p_user uuid, p_banned boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  perform private.require_platform_admin();
  v_email := private.admin_target(p_user);
  update auth.users
  set banned_until = case when p_banned then now() + interval '100 years' else null end
  where id = p_user;
  perform private.admin_record(case when p_banned then 'user.banned' else 'user.unbanned' end, p_user, v_email);
end;
$$;

-- "Please delete my account and data." Their documents stay with their
-- workspaces (as for any departed member); workspaces they own pass to the next
-- admin or member, or are deleted if nobody else could take them.
create or replace function public.admin_delete_user(p_user uuid, p_confirm_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  perform private.require_platform_admin();
  v_email := private.admin_target(p_user);
  if p_confirm_email is distinct from v_email then
    perform private.fail('Type their email exactly to confirm.');
  end if;
  perform private.admin_record('user.deleted', p_user, v_email);
  delete from auth.users where id = p_user;
end;
$$;

create or replace function public.admin_delete_workspace(p_workspace uuid, p_confirm_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  perform private.require_platform_admin();
  perform private.lock_workspace(p_workspace);
  select name into v_name from public.workspaces where id = p_workspace;
  if p_confirm_name is distinct from v_name then
    perform private.fail('Type the workspace name exactly to confirm.');
  end if;
  perform private.admin_record('workspace.deleted', p_workspace, v_name);
  delete from public.workspaces where id = p_workspace;
end;
$$;

-- Uploads that crashed mid-indexing. They're also cleared on that person's next upload.
create or replace function public.admin_clear_stuck_uploads()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.require_platform_admin();
  with gone as (
    delete from public.documents
    where status = 'processing' and created_at < now() - interval '15 minutes'
    returning id
  )
  select count(*) into v_count from gone;
  if v_count > 0 then
    perform private.admin_record('uploads.cleared', null, '', jsonb_build_object('count', v_count));
  end if;
  return v_count;
end;
$$;

revoke all on function
  private.require_platform_admin(),
  private.admin_record(text, uuid, text, jsonb),
  private.admin_target(uuid)
from public, anon, authenticated;

revoke execute on function
  public.is_platform_admin(),
  public.admin_overview(),
  public.admin_find_users(text),
  public.admin_user_detail(uuid),
  public.admin_find_workspaces(text),
  public.admin_recent_actions(),
  public.admin_confirm_email(uuid),
  public.admin_reset_ai_limit(uuid),
  public.admin_set_banned(uuid, boolean),
  public.admin_delete_user(uuid, text),
  public.admin_delete_workspace(uuid, text),
  public.admin_clear_stuck_uploads()
from public, anon;

grant execute on function
  public.is_platform_admin(),
  public.admin_overview(),
  public.admin_find_users(text),
  public.admin_user_detail(uuid),
  public.admin_find_workspaces(text),
  public.admin_recent_actions(),
  public.admin_confirm_email(uuid),
  public.admin_reset_ai_limit(uuid),
  public.admin_set_banned(uuid, boolean),
  public.admin_delete_user(uuid, text),
  public.admin_delete_workspace(uuid, text),
  public.admin_clear_stuck_uploads()
to authenticated;
