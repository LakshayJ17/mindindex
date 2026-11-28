-- Rejoin requests, and owners leaving by handing over.
-- Run after 20261123000000_init.sql.
--
-- People who leave keep seeing the workspace's name with the date they left,
-- and can ask to come back. An owner or admin must approve. People who were
-- removed see the date too but need a new invite. An owner can leave by
-- naming the next owner in the same step.

alter table private.workspace_departures add column if not exists role text;

alter table public.join_requests add column if not exists source text not null default 'invite';
do $$
begin
  alter table public.join_requests
    add constraint join_requests_source_valid check (source in ('invite', 'rejoin'));
exception when duplicate_object then null;
end;
$$;

-- Same as before, and also remembers the role the person had.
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
  insert into private.workspace_departures (workspace_id, user_id, reason, role)
  values (p_workspace, p_user, 'removed', v_target.role)
  on conflict (workspace_id, user_id)
  do update set reason = 'removed', role = excluded.role, created_at = now();
  perform private.log(p_workspace, 'member.removed', p_user, v_target.email,
    jsonb_build_object('role', v_target.role));
end;
$$;

-- An owner must name the next owner (an existing member) to leave; the
-- handover and the departure happen together. Otherwise they delete the
-- workspace instead.
drop function if exists public.leave_workspace(uuid);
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
  insert into private.workspace_departures (workspace_id, user_id, reason, role)
  values (p_workspace, v_me, 'left', v_role)
  on conflict (workspace_id, user_id)
  do update set reason = 'left', role = excluded.role, created_at = now();
end;
$$;

-- Workspaces the caller left or was removed from and isn't back in, with the
-- latest request to rejoin since then.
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
  select d.workspace_id, w.name, d.reason, d.created_at, r.id, r.status, coalesce(r.decided_at, r.created_at)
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

-- Asks to come back to a workspace the caller left. Returns 'requested',
-- 'pending' or 'member'. People who were removed need a new invite instead,
-- and a declined request can't be repeated for 7 days.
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
  select d.reason, d.role into v_reason, v_role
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
  if (select count(*) from public.join_requests
      where workspace_id = p_workspace and status = 'pending') >= 100 then
    perform private.fail('This workspace has too many pending requests. Try again later.');
  end if;

  select name into v_name from public.workspaces where id = p_workspace;
  v_role := case when v_role = 'viewer' then 'viewer' else 'member' end;
  insert into public.join_requests (workspace_id, workspace_name, user_id, email, invite_id, role, source)
  values (p_workspace, v_name, v_user, v_email, null, v_role, 'rejoin');
  perform private.log(p_workspace, 'request.created', v_user, v_email,
    jsonb_build_object('rejoin', true, 'role', v_role));
  return 'requested';
end;
$$;

revoke execute on function
  public.remove_member(uuid, uuid),
  public.leave_workspace(uuid, uuid),
  public.my_departures(),
  public.request_rejoin(uuid)
from public, anon;

grant execute on function
  public.remove_member(uuid, uuid),
  public.leave_workspace(uuid, uuid),
  public.my_departures(),
  public.request_rejoin(uuid)
to authenticated;
