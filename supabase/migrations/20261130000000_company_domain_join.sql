-- Join with a company email.
-- Run after 20261129000000_hardening.sql. Safe to run twice.
--
-- An owner can let anyone with a verified email at their company's domain join
-- without an invite. The domain is always the owner's own verified email
-- domain, so nobody can open a workspace to someone else's company, and free
-- email providers are refused. People who left, were removed or were declined
-- still need an admin, exactly as before.
--
-- This relies on Supabase only marking an email as confirmed once its owner
-- has proved it: keep "Confirm email" on under Authentication > Sign In / Providers.

alter table public.workspaces add column if not exists join_domain text;
alter table public.workspaces add column if not exists join_domain_role text not null default 'member';

alter table public.workspaces drop constraint if exists workspaces_join_domain_valid;
alter table public.workspaces add constraint workspaces_join_domain_valid check (
  join_domain is null or (
    char_length(join_domain) <= 253
    and join_domain ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
  )
);
alter table public.workspaces drop constraint if exists workspaces_join_domain_role_valid;
alter table public.workspaces add constraint workspaces_join_domain_role_valid
  check (join_domain_role in ('member', 'viewer'));

create index if not exists workspaces_join_domain_idx on public.workspaces (join_domain) where join_domain is not null;

-- Helpers ------------------------------------------------------------------------------

-- The domain of the caller's email, only once Supabase has confirmed the address.
create or replace function private.my_verified_domain()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select x.domain
  from (
    select lower(substring(u.email from '@([^@]+)$')) as domain
    from auth.users u
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
  ) x
  where char_length(x.domain) <= 253
    and x.domain ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$';
$$;

-- Domains anyone can get an address at. Keep in step with PUBLIC_EMAIL_DOMAINS
-- in lib/constants.js (that copy only decides what the settings page shows).
create or replace function private.is_public_email_domain(p_domain text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_domain = any (array[
    'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
    'yahoo.com', 'ymail.com', 'rocketmail.com', 'aol.com', 'aim.com', 'icloud.com', 'me.com', 'mac.com',
    'proton.me', 'protonmail.com', 'protonmail.ch', 'pm.me', 'tutanota.com', 'tutanota.de', 'tuta.io',
    'tuta.com', 'gmx.com', 'gmx.net', 'gmx.de', 'web.de', 'mail.com', 'email.com', 'zoho.com',
    'zohomail.com', 'zohomail.in', 'yandex.com', 'yandex.ru', 'ya.ru', 'mail.ru', 'inbox.ru', 'list.ru',
    'bk.ru', 'qq.com', '163.com', '126.com', 'yeah.net', 'sina.com', 'rediffmail.com', 'hey.com',
    'fastmail.com', 'fastmail.fm', 'hushmail.com', 'mailfence.com', 'duck.com', 'mozmail.com',
    'simplelogin.com', 'passmail.net', 'privaterelay.appleid.com', 'comcast.net', 'verizon.net', 'att.net',
    'sbcglobal.net', 'btinternet.com', 'orange.fr', 'free.fr', 'laposte.net', 'libero.it', 't-online.de',
    'naver.com', 'daum.net', 'hanmail.net'
  ])
  -- Country versions such as yahoo.co.in, hotmail.fr or outlook.com.au.
  or p_domain ~ '^(yahoo|hotmail|outlook|live|aol|gmx|yandex|rediffmail|windowslive)\.(com?\.)?[a-z]{2,3}$';
$$;

-- Why the caller can't join this workspace by email domain, or null if they can.
-- Being a member already is reported as 'member'.
create or replace function private.domain_join_block(p_workspace uuid, p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.workspace_members m
                 where m.workspace_id = p_workspace and m.user_id = p_user) then 'member'
    when exists (select 1 from private.workspace_departures d
                 where d.workspace_id = p_workspace and d.user_id = p_user) then
      (select d.reason from private.workspace_departures d
       where d.workspace_id = p_workspace and d.user_id = p_user)
    -- An admin's latest decision about this person was no.
    when (select r.status from public.join_requests r
          where r.workspace_id = p_workspace and r.user_id = p_user and r.status in ('approved', 'rejected')
          order by r.decided_at desc nulls last
          limit 1) = 'rejected' then 'declined'
    else null
  end;
$$;

revoke all on all functions in schema private from public;
grant execute on function private.role_rank(text), private.my_workspaces(text) to authenticated;

-- Settings ---------------------------------------------------------------------------------

-- Turns joining by company email on or off. Turning it on always uses the
-- caller's own verified domain. Returns the domain now in use, or null.
create or replace function public.set_join_domain(p_workspace uuid, p_enabled boolean, p_role text default 'member')
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_domain text;
  v_old text;
  v_old_role text;
begin
  perform private.require_user();
  perform private.lock_workspace(p_workspace);
  if private.my_role(p_workspace) is distinct from 'owner' then
    perform private.fail('Only the owner can change who can join with a company email.');
  end if;
  select join_domain, join_domain_role into v_old, v_old_role from public.workspaces where id = p_workspace;

  if not coalesce(p_enabled, false) then
    if v_old is not null then
      update public.workspaces set join_domain = null where id = p_workspace;
      perform private.log(p_workspace, 'domain_join.disabled', p_workspace, v_old);
    end if;
    return null;
  end if;

  if p_role is null or p_role not in ('member', 'viewer') then
    perform private.fail('People who join this way can be members or viewers.');
  end if;
  v_domain := private.my_verified_domain();
  if v_domain is null then
    perform private.fail('Confirm your email address first.');
  end if;
  if private.is_public_email_domain(v_domain) then
    perform private.fail(format(
      'Anyone can get a %s address. Sign in with your company email to turn this on.', v_domain));
  end if;
  if v_old is not distinct from v_domain and v_old_role = p_role then
    return v_domain;
  end if;
  update public.workspaces set join_domain = v_domain, join_domain_role = p_role where id = p_workspace;
  perform private.log(p_workspace, 'domain_join.enabled', p_workspace, v_domain,
    jsonb_build_object('role', p_role, 'previous', v_old));
  return v_domain;
end;
$$;

-- Joining ----------------------------------------------------------------------------------

-- Workspaces open to the caller's verified email domain that they can join now.
create or replace function public.domain_workspaces()
returns table (workspace_id uuid, workspace_name text, role text, owner_email text, member_count integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_domain text := private.my_verified_domain();
begin
  if v_domain is null then
    return;
  end if;
  return query
    select w.id, w.name, w.join_domain_role,
      (select o.email from public.workspace_members o where o.workspace_id = w.id and o.role = 'owner'),
      (select count(*)::integer from public.workspace_members c where c.workspace_id = w.id)
    from public.workspaces w
    where w.join_domain = v_domain
      and private.domain_join_block(w.id, v_user) is null
    order by w.created_at
    limit 20;
end;
$$;

-- Returns 'joined' or 'member'.
create or replace function public.join_by_domain(p_workspace uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_domain text := private.my_verified_domain();
  v_email text := private.current_email();
  v_workspace public.workspaces;
  v_block text;
begin
  -- Same answer for a workspace that doesn't exist and one that isn't open to
  -- this domain, so the call can't be used to probe.
  if v_domain is null or not exists (
    select 1 from public.workspaces where id = p_workspace and join_domain = v_domain
  ) then
    perform private.fail('You can''t join this workspace with your email. Ask an admin for an invite.');
  end if;
  -- Same lock as removals and settings changes; check again once it's held.
  perform private.lock_workspace(p_workspace);
  select * into v_workspace from public.workspaces where id = p_workspace;
  if v_workspace.join_domain is distinct from v_domain then
    perform private.fail('You can''t join this workspace with your email. Ask an admin for an invite.');
  end if;

  v_block := private.domain_join_block(p_workspace, v_user);
  if v_block = 'member' then
    return 'member';
  elsif v_block = 'left' then
    perform private.fail('You left this workspace. Ask to rejoin from your Workspaces page.');
  elsif v_block = 'removed' then
    perform private.fail('An admin removed you from this workspace. Ask them for a new invite.');
  elsif v_block = 'declined' then
    perform private.fail('An admin declined your request to join. Ask them for an invite.');
  end if;

  -- Joining directly settles any request still waiting.
  update public.join_requests set status = 'cancelled', decided_at = now()
  where workspace_id = p_workspace and user_id = v_user and status = 'pending';
  perform private.add_member(p_workspace, v_user, v_workspace.join_domain_role, v_email);
  perform private.log(p_workspace, 'member.joined', v_user, v_email,
    jsonb_build_object('role', v_workspace.join_domain_role, 'domain', v_domain));
  return 'joined';
end;
$$;

revoke execute on function
  public.set_join_domain(uuid, boolean, text),
  public.domain_workspaces(),
  public.join_by_domain(uuid)
from public, anon;

grant execute on function
  public.set_join_domain(uuid, boolean, text),
  public.domain_workspaces(),
  public.join_by_domain(uuid)
to authenticated;
