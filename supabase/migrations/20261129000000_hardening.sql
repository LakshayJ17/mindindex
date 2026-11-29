-- Hardening from the November 29 security audit.
-- Run after 20261128000000_rejoin_and_owner_leave.sql. Safe to run twice.

-- Storage limits ---------------------------------------------------------------------
-- Passages are at most 1,000 characters when the app splits a file; 1,200 leaves
-- room without letting direct API calls store 4,000-character rows.

alter table public.chunks drop constraint if exists chunks_content_length;
alter table public.chunks add constraint chunks_content_length check (char_length(content) between 1 and 1200);

alter table public.messages add column if not exists signature text;
alter table public.messages drop constraint if exists messages_signature_length;
alter table public.messages add constraint messages_signature_length check (signature is null or char_length(signature) <= 128);
alter table public.messages drop constraint if exists messages_sources_shape;
alter table public.messages add constraint messages_sources_shape
  check (jsonb_typeof(sources) = 'array' and octet_length(sources::text) <= 16000);
grant insert (signature) on table public.messages to authenticated;

-- Invisible and direction-changing characters can make names look like others.
alter table public.workspaces drop constraint if exists workspaces_name_plain;
alter table public.workspaces add constraint workspaces_name_plain
  check (name !~ E'[\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2069\\uFEFF]') not valid;
alter table public.documents drop constraint if exists documents_filename_plain;
alter table public.documents add constraint documents_filename_plain
  check (filename !~ E'[\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2069\\uFEFF]') not valid;

create index if not exists documents_user_status_idx on public.documents (user_id, status);

create or replace function private.enforce_quotas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'documents' then
    -- One upload at a time per workspace, so concurrent inserts can't overshoot.
    perform 1 from public.workspaces where id = new.workspace_id for no key update;
    -- Uploads that never finished (a crash mid-indexing) are cleared after 15 minutes.
    delete from public.documents
    where user_id = new.user_id and status = 'processing' and created_at < now() - interval '15 minutes';
    if (select count(*) from public.documents where user_id = new.user_id and status = 'processing') >= 3 then
      perform private.fail('You already have 3 uploads in progress. Wait for them to finish.');
    end if;
    if (select count(*) from public.documents where workspace_id = new.workspace_id) >= 300 then
      perform private.fail('This workspace has reached its limit of 300 documents. Delete some to upload more.');
    end if;
    if (select coalesce(sum(chunk_count), 0) from public.documents where workspace_id = new.workspace_id)
       + new.chunk_count > 30000 then
      perform private.fail('This workspace is full. Delete some documents to upload more.');
    end if;
    if (select coalesce(sum(chunk_count), 0) from public.documents where user_id = new.user_id)
       + new.chunk_count > 30000 then
      perform private.fail('You''ve added 30,000 passages across your workspaces. Delete some documents to add more.');
    end if;
  elsif tg_table_name = 'messages' then
    if (select count(*) from public.messages
        where workspace_id = new.workspace_id and user_id = new.user_id) >= 1000 then
      perform private.fail('Your chat history in this workspace is full. Clear a conversation to keep going.');
    end if;
    if (select count(*) from public.messages where workspace_id = new.workspace_id) >= 10000 then
      perform private.fail('This workspace''s chat history is full. Ask people to clear old conversations.');
    end if;
  end if;
  return new;
end;
$$;

-- Daily AI budget --------------------------------------------------------------------
-- The server records an estimate before every AI call. Over the limit, the call
-- is refused and nothing is recorded (the error rolls the increment back).

create table if not exists private.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  tokens bigint not null default 0,
  primary key (user_id, day)
);
revoke all on table private.ai_usage from public, anon, authenticated;

create or replace function public.use_ai_budget(p_tokens integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_used bigint;
begin
  if p_tokens is null or p_tokens < 1 or p_tokens > 2000000 then
    perform private.fail('That request is too large.');
  end if;
  insert into private.ai_usage (user_id, day, tokens)
  values (v_user, (now() at time zone 'utc')::date, p_tokens)
  on conflict (user_id, day) do update set tokens = private.ai_usage.tokens + excluded.tokens
  returning tokens into v_used;
  if v_used > 1500000 then
    perform private.fail('You''ve reached today''s AI limit. It resets at midnight UTC.');
  end if;
end;
$$;

-- Departures keep the name the workspace had when you left ----------------------------

alter table private.workspace_departures add column if not exists workspace_name text;
update private.workspace_departures d
set workspace_name = w.name
from public.workspaces w
where w.id = d.workspace_id and d.workspace_name is null;

-- Caps on owned and joined workspaces can't be raced -----------------------------------

create or replace function private.add_member(p_workspace uuid, p_user uuid, p_role text, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.lock_workspace(p_workspace);
  perform pg_advisory_xact_lock(hashtextextended('workspaces:' || p_user::text, 0));
  if (select count(*) from public.workspace_members where workspace_id = p_workspace) >= 50 then
    perform private.fail('This workspace already has 50 members.');
  end if;
  if (select count(*) from public.workspace_members where user_id = p_user) >= 50 then
    perform private.fail('You can be in up to 50 workspaces.');
  end if;
  insert into public.workspace_members (workspace_id, user_id, role, email)
  values (p_workspace, p_user, p_role, coalesce(p_email, ''));
end;
$$;

create or replace function public.transfer_ownership(p_workspace uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_target public.workspace_members;
begin
  perform private.lock_workspace(p_workspace);
  if private.my_role(p_workspace) is distinct from 'owner' then
    perform private.fail('Only the owner can transfer ownership.');
  end if;
  if p_user = v_me then
    perform private.fail('Choose someone else.');
  end if;
  select * into v_target from public.workspace_members
  where workspace_id = p_workspace and user_id = p_user;
  if v_target.user_id is null then
    perform private.fail('That person isn''t in this workspace.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('workspaces:' || p_user::text, 0));
  if (select count(*) from public.workspace_members where user_id = p_user and role = 'owner') >= 3 then
    perform private.fail('That person already owns 3 workspaces.');
  end if;
  update public.workspace_members set role = 'admin' where workspace_id = p_workspace and user_id = v_me;
  update public.workspace_members set role = 'owner' where workspace_id = p_workspace and user_id = p_user;
  perform private.log(p_workspace, 'ownership.transferred', p_user, v_target.email,
    jsonb_build_object('previous_role', v_target.role));
end;
$$;

create or replace function public.remove_member(p_workspace uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_my_role text;
  v_target public.workspace_members;
begin
  perform private.lock_workspace(p_workspace);
  v_my_role := private.my_role(p_workspace);
  if private.role_rank(v_my_role) < 3 then
    perform private.fail('Only admins can remove people.');
  end if;
  if p_user = v_me then
    perform private.fail('Use Leave workspace to remove yourself.');
  end if;
  select * into v_target from public.workspace_members
  where workspace_id = p_workspace and user_id = p_user;
  if v_target.user_id is null then
    perform private.fail('That person isn''t in this workspace.');
  end if;
  if v_target.role = 'owner' or (v_my_role <> 'owner' and v_target.role = 'admin') then
    perform private.fail('Only the owner can remove admins, and nobody can remove the owner.');
  end if;
  delete from public.workspace_members where workspace_id = p_workspace and user_id = p_user;
  delete from public.messages where workspace_id = p_workspace and user_id = p_user;
  update public.join_requests set status = 'cancelled', decided_at = now()
  where workspace_id = p_workspace and user_id = p_user and status = 'pending';
  perform private.revoke_invites(p_workspace, p_creator => p_user);
  insert into private.workspace_departures (workspace_id, user_id, reason, role, workspace_name)
  values (p_workspace, p_user, 'removed', v_target.role,
          (select name from public.workspaces where id = p_workspace))
  on conflict (workspace_id, user_id)
  do update set reason = 'removed', role = excluded.role, workspace_name = excluded.workspace_name, created_at = now();
  perform private.log(p_workspace, 'member.removed', p_user, v_target.email,
    jsonb_build_object('role', v_target.role));
end;
$$;

create or replace function public.leave_workspace(p_workspace uuid, p_new_owner uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_role text;
  v_next public.workspace_members;
begin
  perform private.lock_workspace(p_workspace);
  v_role := private.my_role(p_workspace);
  if v_role is null then
    perform private.fail('You aren''t in this workspace.');
  end if;

  if v_role = 'owner' then
    if p_new_owner is null then
      perform private.fail('Choose who takes over as owner, or delete the workspace instead.');
    end if;
    if p_new_owner = v_me then
      perform private.fail('Choose someone else to take over.');
    end if;
    select * into v_next from public.workspace_members
    where workspace_id = p_workspace and user_id = p_new_owner;
    if v_next.user_id is null then
      perform private.fail('That person isn''t in this workspace.');
    end if;
    perform pg_advisory_xact_lock(hashtextextended('workspaces:' || p_new_owner::text, 0));
    if (select count(*) from public.workspace_members where user_id = p_new_owner and role = 'owner') >= 3 then
      perform private.fail('That person already owns 3 workspaces. Choose someone else.');
    end if;
    -- Demote first: the database allows only one owner at a time.
    update public.workspace_members set role = 'admin' where workspace_id = p_workspace and user_id = v_me;
    update public.workspace_members set role = 'owner' where workspace_id = p_workspace and user_id = p_new_owner;
    perform private.log(p_workspace, 'ownership.transferred', p_new_owner, v_next.email,
      jsonb_build_object('previous_role', v_next.role, 'on_leave', true));
  end if;

  perform private.log(p_workspace, 'member.left', v_me, private.current_email(),
    jsonb_build_object('role', v_role));
  delete from public.workspace_members where workspace_id = p_workspace and user_id = v_me;
  delete from public.messages where workspace_id = p_workspace and user_id = v_me;
  perform private.revoke_invites(p_workspace, p_creator => v_me);
  insert into private.workspace_departures (workspace_id, user_id, reason, role, workspace_name)
  values (p_workspace, v_me, 'left', v_role, (select name from public.workspaces where id = p_workspace))
  on conflict (workspace_id, user_id)
  do update set reason = 'left', role = excluded.role, workspace_name = excluded.workspace_name, created_at = now();
end;
$$;

create or replace function public.my_departures()
returns table (
  workspace_id uuid,
  workspace_name text,
  reason text,
  left_at timestamptz,
  request_id uuid,
  request_status text,
  request_updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.workspace_id, coalesce(d.workspace_name, w.name), d.reason, d.created_at,
         r.id, r.status, coalesce(r.decided_at, r.created_at)
  from private.workspace_departures d
  join public.workspaces w on w.id = d.workspace_id
  left join lateral (
    select jr.id, jr.status, jr.created_at, jr.decided_at
    from public.join_requests jr
    where jr.workspace_id = d.workspace_id
      and jr.user_id = d.user_id
      and jr.created_at >= d.created_at
    order by jr.created_at desc
    limit 1
  ) r on true
  where d.user_id = (select auth.uid())
    and not exists (
      select 1 from public.workspace_members m
      where m.workspace_id = d.workspace_id and m.user_id = d.user_id
    )
  order by d.created_at desc
  limit 50;
$$;

-- One rejoin request a day, whatever happened to the last one, so requests
-- can't flood admins or push other events out of the activity log.
create or replace function public.request_rejoin(p_workspace uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_reason text;
  v_role text;
  v_name text;
  v_email text := private.current_email();
begin
  select d.reason, d.role, d.workspace_name into v_reason, v_role, v_name
  from private.workspace_departures d
  where d.workspace_id = p_workspace and d.user_id = v_user;
  if not found or v_reason <> 'left' then
    perform private.fail('There''s nothing to rejoin here. Ask an admin for an invite.');
  end if;

  perform private.lock_workspace(p_workspace);
  if exists (select 1 from public.workspace_members
             where workspace_id = p_workspace and user_id = v_user) then
    return 'member';
  end if;
  if exists (select 1 from public.join_requests
             where workspace_id = p_workspace and user_id = v_user and status = 'pending') then
    return 'pending';
  end if;
  if exists (select 1 from public.join_requests
             where workspace_id = p_workspace and user_id = v_user and status = 'rejected'
               and decided_at > now() - interval '7 days') then
    perform private.fail('An admin declined your request in the last 7 days. Try again later.');
  end if;
  if exists (select 1 from public.join_requests
             where workspace_id = p_workspace and user_id = v_user and source = 'rejoin'
               and created_at > now() - interval '24 hours') then
    perform private.fail('You can ask to rejoin once a day. Try again tomorrow.');
  end if;
  if (select count(*) from public.join_requests
      where workspace_id = p_workspace and status = 'pending') >= 100 then
    perform private.fail('This workspace has too many pending requests. Try again later.');
  end if;

  v_name := coalesce(v_name, (select name from public.workspaces where id = p_workspace));
  v_role := case when v_role = 'viewer' then 'viewer' else 'member' end;
  insert into public.join_requests (workspace_id, workspace_name, user_id, email, invite_id, role, source)
  values (p_workspace, v_name, v_user, v_email, null, v_role, 'rejoin');
  perform private.log(p_workspace, 'request.created', v_user, v_email,
    jsonb_build_object('rejoin', true, 'role', v_role));
  return 'requested';
end;
$$;

-- The join page also says who created the invite ----------------------------------------

drop function if exists public.get_invite(text);
create or replace function public.get_invite(p_token text)
returns table (
  workspace_id uuid,
  workspace_name text,
  role text,
  requires_approval boolean,
  status text,
  invited_by text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_invite public.workspace_invites;
  v_status text;
begin
  v_invite := private.invite_by_token(p_token);
  if v_invite.id is null then
    return;
  end if;
  v_status := case
    when exists (select 1 from public.workspace_members m
                 where m.workspace_id = v_invite.workspace_id and m.user_id = v_user) then 'member'
    when exists (select 1 from public.join_requests r
                 where r.workspace_id = v_invite.workspace_id and r.user_id = v_user and r.status = 'pending') then 'pending'
    when exists (select 1 from private.invite_redemptions x
                 where x.invite_id = v_invite.id and x.user_id = v_user) then 'used'
    when v_invite.revoked_at is not null then 'revoked'
    when v_invite.expires_at <= now() then 'expired'
    when v_invite.use_count >= v_invite.max_uses then 'used_up'
    else 'valid'
  end;
  if v_status not in ('member', 'pending', 'valid') then
    return query select null::uuid, null::text, null::text, null::boolean, v_status, null::text;
    return;
  end if;
  return query
    select v_invite.workspace_id, w.name, v_invite.role,
      v_invite.requires_approval or exists (
        select 1 from private.workspace_departures d
        where d.workspace_id = v_invite.workspace_id and d.user_id = v_user),
      v_status,
      (select m.email from public.workspace_members m
       where m.workspace_id = v_invite.workspace_id and m.user_id = v_invite.created_by)
    from public.workspaces w where w.id = v_invite.workspace_id;
end;
$$;

-- When an admin's account is deleted, their invites stop working ------------------------

create or replace function private.revoke_orphaned_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.created_by is not null and new.created_by is null and old.revoked_at is null then
    update public.workspace_invites set revoked_at = now() where id = new.id;
    update public.join_requests set status = 'cancelled', decided_at = now()
    where invite_id = new.id and status = 'pending';
  end if;
  return null;
end;
$$;

drop trigger if exists workspace_invites_creator_deleted on public.workspace_invites;
create trigger workspace_invites_creator_deleted after update of created_by on public.workspace_invites
  for each row execute function private.revoke_orphaned_invite();

revoke all on all functions in schema private from public;
grant execute on function private.role_rank(text), private.my_workspaces(text) to authenticated;

revoke execute on function
  public.use_ai_budget(integer),
  public.transfer_ownership(uuid, uuid),
  public.remove_member(uuid, uuid),
  public.leave_workspace(uuid, uuid),
  public.my_departures(),
  public.request_rejoin(uuid),
  public.get_invite(text)
from public, anon;

grant execute on function
  public.use_ai_budget(integer),
  public.transfer_ownership(uuid, uuid),
  public.remove_member(uuid, uuid),
  public.leave_workspace(uuid, uuid),
  public.my_departures(),
  public.request_rejoin(uuid),
  public.get_invite(text)
to authenticated;
