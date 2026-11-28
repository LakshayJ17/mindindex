-- MindIndex schema
--
-- Teams work in workspaces. Documents belong to a workspace and every member
-- can search them; each member's chat history stays private to them.
--
-- Signed-in users can call the Supabase API directly with their own token, so
-- the database is the authority, not the app:
--   * every table has row level security;
--   * membership, roles, invites and join requests can only change through the
--     functions in this file, and each one checks the caller's role itself;
--   * the app's size and format limits are repeated as constraints.

create extension if not exists vector with schema extensions;

-- Helpers live in a schema the API doesn't expose.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Workspaces and membership ----------------------------------------------------

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint workspaces_name_valid
    check (char_length(name) between 1 and 60 and name = btrim(name) and name !~ '[[:cntrl:]]')
);

-- owner > admin > member > viewer. Exactly one owner per workspace.
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null,
  email text not null default '',
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id),
  constraint workspace_members_role_valid check (role in ('owner', 'admin', 'member', 'viewer'))
);

create unique index workspace_members_one_owner on public.workspace_members (workspace_id) where role = 'owner';
create index workspace_members_user_idx on public.workspace_members (user_id);

-- Invite links. Only a SHA-256 hash of each token is stored, so the link can't
-- be recovered from the database. Invites can only add members or viewers.
create table public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  token_hash bytea not null unique,
  role text not null,
  requires_approval boolean not null default true,
  max_uses integer not null,
  use_count integer not null default 0,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint workspace_invites_role_valid check (role in ('member', 'viewer')),
  constraint workspace_invites_uses_valid check (max_uses between 1 and 100 and use_count between 0 and max_uses)
);

create index workspace_invites_workspace_idx on public.workspace_invites (workspace_id, created_at desc);

create table public.join_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- Copied at request time: the requester can't read the workspace until approved.
  workspace_name text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null default '',
  invite_id uuid references public.workspace_invites (id) on delete set null,
  role text not null,
  status text not null default 'pending',
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint join_requests_role_valid check (role in ('member', 'viewer')),
  constraint join_requests_status_valid check (status in ('pending', 'approved', 'rejected', 'cancelled'))
);

create unique index join_requests_one_pending on public.join_requests (workspace_id, user_id) where status = 'pending';
create index join_requests_workspace_idx on public.join_requests (workspace_id, status, created_at desc);
create index join_requests_user_idx on public.join_requests (user_id, created_at desc);

-- Written only by the functions and triggers below; nobody can edit or delete entries.
create table public.audit_log (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  actor_email text not null default '',
  action text not null,
  target_id uuid,
  target_label text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_log_workspace_idx on public.audit_log (workspace_id, id desc);
create index audit_log_actor_idx on public.audit_log (actor_id, action, created_at);

-- Who has left or been removed. Coming back always needs an admin's approval,
-- even through an invite that normally skips it.
create table private.workspace_departures (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('removed', 'left')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

-- Each person can use a given invite once.
create table private.invite_redemptions (
  invite_id uuid not null references public.workspace_invites (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (invite_id, user_id)
);

revoke all on table private.workspace_departures, private.invite_redemptions from public, anon, authenticated;

-- Documents, passages and messages ---------------------------------------------

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- The uploader. Documents stay with the workspace if their account is deleted.
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  project text not null,
  filename text not null,
  extension text not null,
  size_bytes integer not null,
  chunk_count integer not null default 0,
  -- Vectors from different embedding models can't be compared, so search
  -- only looks at documents indexed with the model currently configured.
  embedding_model text not null,
  status text not null default 'processing',
  created_at timestamptz not null default now(),
  constraint documents_project_format
    check (project ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(project) <= 40),
  constraint documents_filename_valid check (char_length(filename) between 1 and 200 and filename !~ '[[:cntrl:]]'),
  constraint documents_extension_valid check (extension in ('pdf', 'docx', 'pptx', 'txt', 'md', 'mdx')),
  constraint documents_size_range check (size_bytes between 1 and 4194304),
  constraint documents_chunk_count_range check (chunk_count between 0 and 2000),
  constraint documents_model_length check (char_length(embedding_model) between 1 and 100),
  constraint documents_status_valid check (status in ('processing', 'ready'))
);

create index documents_workspace_created_idx on public.documents (workspace_id, created_at desc);
create index documents_workspace_project_idx on public.documents (workspace_id, project);

-- Searches are always filtered to one workspace project, so an exact scan over
-- those rows is both fast and fully accurate at this scale. Add an HNSW index
-- (with pgvector >= 0.8 iterative scans) only if a project grows past roughly
-- 100k passages.
create table public.chunks (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  page integer,
  slide integer,
  embedding extensions.vector(1536) not null,
  constraint chunks_document_index_unique unique (document_id, chunk_index),
  constraint chunks_index_range check (chunk_index between 0 and 1999),
  constraint chunks_content_length check (char_length(content) between 1 and 4000),
  constraint chunks_location_positive check (coalesce(page, 1) > 0 and coalesce(slide, 1) > 0)
);

create index chunks_workspace_idx on public.chunks (workspace_id);

create table public.messages (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project text not null,
  role text not null,
  content text not null,
  sources jsonb not null default '[]'::jsonb,
  stopped boolean not null default false,
  created_at timestamptz not null default now(),
  constraint messages_project_format
    check (project ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(project) <= 40),
  constraint messages_role_valid check (role in ('user', 'assistant')),
  constraint messages_content_length
    check (char_length(content) <= case when role = 'user' then 2000 else 12000 end),
  constraint messages_sources_shape
    check (jsonb_typeof(sources) = 'array' and octet_length(sources::text) <= 24000)
);

create index messages_owner_idx on public.messages (workspace_id, user_id, project, id desc);

-- Private helpers ----------------------------------------------------------------

create function private.role_rank(p_role text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_role when 'owner' then 4 when 'admin' then 3 when 'member' then 2 when 'viewer' then 1 else 0 end;
$$;

-- Workspaces where the caller holds at least p_min_role. Security definer so
-- policies can read workspace_members without recursing into its own policy.
create function private.my_workspaces(p_min_role text default 'viewer')
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.workspace_id
  from public.workspace_members m
  where m.user_id = (select auth.uid())
    and private.role_rank(m.role) >= private.role_rank(p_min_role);
$$;

create function private.my_role(p_workspace uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.workspace_members m
  where m.workspace_id = p_workspace and m.user_id = (select auth.uid());
$$;

create function private.current_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select u.email from auth.users u where u.id = (select auth.uid())), '');
$$;

create function private.fail(p_message text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- P0001 marks a message that is safe to show to the user.
  raise exception using errcode = 'P0001', message = p_message;
end;
$$;

-- The signed-in caller. Anonymous sign-ins (if ever enabled) can't use workspaces.
create function private.require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    perform private.fail('Please sign in again.');
  end if;
  return v_user;
end;
$$;

-- Serializes changes to one workspace's people, invites and documents, so
-- role checks never act on a role that changed a moment ago. Fails if the
-- workspace doesn't exist. NO KEY UPDATE doesn't block inserts that only
-- reference the workspace.
create function private.lock_workspace(p_workspace uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.workspaces where id = p_workspace for no key update;
  if not found then
    perform private.fail('Workspace not found.');
  end if;
end;
$$;

-- Revokes one invite, or every active invite a person created, and cancels the
-- join requests that came through them.
create function private.revoke_invites(p_workspace uuid, p_invite uuid default null, p_creator uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  with revoked as (
    update public.workspace_invites
    set revoked_at = now()
    where workspace_id = p_workspace
      and revoked_at is null
      and (id = p_invite or created_by = p_creator)
    returning id
  )
  select coalesce(array_agg(id), '{}') into v_ids from revoked;

  update public.join_requests
  set status = 'cancelled', decided_at = now()
  where workspace_id = p_workspace and status = 'pending' and invite_id = any (v_ids);

  return coalesce(array_length(v_ids, 1), 0);
end;
$$;

create function private.log(
  p_workspace uuid,
  p_action text,
  p_target uuid default null,
  p_target_label text default '',
  p_details jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_log (workspace_id, actor_id, actor_email, action, target_id, target_label, details)
  values (
    p_workspace,
    (select auth.uid()),
    private.current_email(),
    p_action,
    p_target,
    left(coalesce(p_target_label, ''), 200),
    coalesce(p_details, '{}'::jsonb)
  );
$$;

-- Adds a member under the workspace lock, so the size cap can't be raced.
create function private.add_member(p_workspace uuid, p_user uuid, p_role text, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.lock_workspace(p_workspace);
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

create function private.invite_by_token(p_token text)
returns public.workspace_invites
language sql
stable
security definer
set search_path = ''
as $$
  select i.*
  from public.workspace_invites i
  where p_token ~ '^[0-9a-f]{64}$'
    and i.token_hash = sha256(convert_to(p_token, 'UTF8'));
$$;

revoke all on all functions in schema private from public;
grant execute on function private.role_rank(text), private.my_workspaces(text) to authenticated;

-- Table access -------------------------------------------------------------------
-- Newer Supabase projects grant API roles nothing on new tables, and older ones
-- grant everything. Set it explicitly so both end up the same.

revoke all on table
  public.workspaces, public.workspace_members, public.workspace_invites, public.join_requests,
  public.audit_log, public.documents, public.chunks, public.messages
from anon, authenticated;

grant select on table public.workspaces, public.workspace_members, public.join_requests, public.audit_log to authenticated;
-- Everything except the token hash.
grant select (id, workspace_id, role, requires_approval, max_uses, use_count, expires_at, revoked_at, created_by, created_at)
  on table public.workspace_invites to authenticated;
-- Inserts name their columns, so ids, timestamps, uploader and status always
-- come from the database. Documents are finished through finish_document().
grant select, delete on table public.documents to authenticated;
grant insert (workspace_id, project, filename, extension, size_bytes, chunk_count, embedding_model)
  on table public.documents to authenticated;
grant select on table public.chunks to authenticated;
grant insert (document_id, workspace_id, chunk_index, content, page, slide, embedding)
  on table public.chunks to authenticated;
grant select, delete on table public.messages to authenticated;
grant insert (workspace_id, project, role, content, sources, stopped)
  on table public.messages to authenticated;

-- Row level security ---------------------------------------------------------------

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;
alter table public.join_requests enable row level security;
alter table public.audit_log enable row level security;
alter table public.documents enable row level security;
alter table public.chunks enable row level security;
alter table public.messages enable row level security;

create policy "Members see their workspaces"
  on public.workspaces for select to authenticated
  using (id in (select private.my_workspaces()));

create policy "Members see who else is in the workspace"
  on public.workspace_members for select to authenticated
  using (workspace_id in (select private.my_workspaces()));

create policy "Admins see invites"
  on public.workspace_invites for select to authenticated
  using (workspace_id in (select private.my_workspaces('admin')));

create policy "Requesters and admins see join requests"
  on public.join_requests for select to authenticated
  using (
    user_id = (select auth.uid())
    or workspace_id in (select private.my_workspaces('admin'))
  );

create policy "Admins see the audit log"
  on public.audit_log for select to authenticated
  using (workspace_id in (select private.my_workspaces('admin')));

create policy "Members read workspace documents"
  on public.documents for select to authenticated
  using (workspace_id in (select private.my_workspaces()));

create policy "Members upload documents"
  on public.documents for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'processing'
    and workspace_id in (select private.my_workspaces('member'))
  );

create policy "Uploaders and admins delete documents"
  on public.documents for delete to authenticated
  using (
    (user_id = (select auth.uid()) and workspace_id in (select private.my_workspaces('member')))
    or workspace_id in (select private.my_workspaces('admin'))
  );

create policy "Members read workspace passages"
  on public.chunks for select to authenticated
  using (workspace_id in (select private.my_workspaces()));

-- Passages can only be added to a document you are still indexing, in its own
-- workspace, and no more of them than it declared.
create policy "Uploaders add passages while indexing"
  on public.chunks for insert to authenticated
  with check (
    workspace_id in (select private.my_workspaces('member'))
    and exists (
      select 1
      from public.documents d
      where d.id = chunks.document_id
        and d.workspace_id = chunks.workspace_id
        and d.user_id = (select auth.uid())
        and d.status = 'processing'
        and chunks.chunk_index < d.chunk_count
    )
  );

create policy "Members read their own messages"
  on public.messages for select to authenticated
  using (
    user_id = (select auth.uid())
    and workspace_id in (select private.my_workspaces())
  );

create policy "Members save their own messages"
  on public.messages for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and workspace_id in (select private.my_workspaces())
  );

create policy "Members clear their own messages"
  on public.messages for delete to authenticated
  using (user_id = (select auth.uid()));

-- Quotas, so direct API calls can't fill the database ------------------------------

create function private.enforce_quotas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'documents' then
    -- One upload at a time per workspace, so concurrent inserts can't overshoot.
    perform 1 from public.workspaces where id = new.workspace_id for no key update;
    if (select count(*) from public.documents where workspace_id = new.workspace_id) >= 300 then
      perform private.fail('This workspace has reached its limit of 300 documents. Delete some to upload more.');
    end if;
    if (select coalesce(sum(chunk_count), 0) from public.documents where workspace_id = new.workspace_id)
       + new.chunk_count > 30000 then
      perform private.fail('This workspace is full. Delete some documents to upload more.');
    end if;
  elsif tg_table_name = 'messages' then
    if (select count(*) from public.messages
        where workspace_id = new.workspace_id and user_id = new.user_id) >= 2000 then
      perform private.fail('Your chat history in this workspace is full. Clear a conversation to keep going.');
    end if;
    if (select count(*) from public.messages where workspace_id = new.workspace_id) >= 20000 then
      perform private.fail('This workspace''s chat history is full. Ask people to clear old conversations.');
    end if;
  end if;
  return new;
end;
$$;

create trigger documents_quota before insert on public.documents
  for each row execute function private.enforce_quotas();
create trigger messages_quota before insert on public.messages
  for each row execute function private.enforce_quotas();

-- Audit entries for documents ----------------------------------------------------------

create function private.log_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'processing' and new.status = 'ready' then
      perform private.log(new.workspace_id, 'document.uploaded', new.id, new.filename,
        jsonb_build_object('project', new.project));
    end if;
    return new;
  end if;
  -- Log every deletion except an uploader cleaning up their own upload that
  -- just failed, and cascades from deleting the whole workspace.
  if exists (select 1 from public.workspaces where id = old.workspace_id)
     and (old.status = 'ready'
          or (select auth.uid()) is distinct from old.user_id
          or old.created_at < now() - interval '15 minutes') then
    perform private.log(old.workspace_id, 'document.deleted', old.id, old.filename,
      jsonb_build_object('project', old.project, 'uploader', old.user_id, 'status', old.status));
  end if;
  return old;
end;
$$;

create trigger documents_audit_ready after update of status on public.documents
  for each row execute function private.log_document();
create trigger documents_audit_delete after delete on public.documents
  for each row execute function private.log_document();

-- If an owner's account is deleted, hand the workspace to the longest-serving
-- admin, then member, preferring people under the 3-owned cap. Viewers never
-- inherit it. With no admin or member left, the workspace is deleted.
create function private.replace_departed_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next uuid;
begin
  if old.role <> 'owner' or not exists (select 1 from public.workspaces where id = old.workspace_id) then
    return old;
  end if;
  if exists (select 1 from public.workspace_members where workspace_id = old.workspace_id and role = 'owner') then
    return old;
  end if;
  select m.user_id into v_next
  from public.workspace_members m
  where m.workspace_id = old.workspace_id and m.role in ('admin', 'member')
  order by
    (select count(*) from public.workspace_members o where o.user_id = m.user_id and o.role = 'owner') >= 3,
    private.role_rank(m.role) desc,
    m.joined_at
  limit 1;
  if v_next is null then
    delete from public.workspaces where id = old.workspace_id;
  else
    update public.workspace_members set role = 'owner'
    where workspace_id = old.workspace_id and user_id = v_next;
  end if;
  return old;
end;
$$;

create trigger workspace_members_owner_departed after delete on public.workspace_members
  for each row execute function private.replace_departed_owner();

revoke all on all functions in schema private from public;
grant execute on function private.role_rank(text), private.my_workspaces(text) to authenticated;

-- Workspace functions ------------------------------------------------------------------
-- Called through the API. Each one locks the workspace, then checks the
-- caller's role itself, so a role that changed a moment ago can't be used.

create function public.create_workspace(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if char_length(v_name) not between 1 and 60 or v_name ~ '[[:cntrl:]]' then
    perform private.fail('Workspace names need 1 to 60 characters.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('workspaces:' || v_user::text, 0));
  if (select count(*) from public.workspace_members where user_id = v_user and role = 'owner') >= 3 then
    perform private.fail('You can own up to 3 workspaces.');
  end if;
  insert into public.workspaces (name, created_by) values (v_name, v_user) returning id into v_id;
  perform private.add_member(v_id, v_user, 'owner', private.current_email());
  perform private.log(v_id, 'workspace.created', v_id, v_name);
  return v_id;
end;
$$;

create function public.rename_workspace(p_workspace uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_old text;
begin
  perform private.require_user();
  perform private.lock_workspace(p_workspace);
  if private.role_rank(private.my_role(p_workspace)) < 3 then
    perform private.fail('Only admins can rename the workspace.');
  end if;
  if char_length(v_name) not between 1 and 60 or v_name ~ '[[:cntrl:]]' then
    perform private.fail('Workspace names need 1 to 60 characters.');
  end if;
  select name into v_old from public.workspaces where id = p_workspace;
  if v_old = v_name then
    return;
  end if;
  update public.workspaces set name = v_name where id = p_workspace;
  perform private.log(p_workspace, 'workspace.renamed', p_workspace, v_name, jsonb_build_object('from', v_old));
end;
$$;

-- Returns the raw token once. Only its hash is stored.
create function public.create_invite(
  p_workspace uuid,
  p_role text,
  p_days integer,
  p_max_uses integer,
  p_requires_approval boolean
)
returns table (invite_id uuid, invite_token text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_id uuid;
begin
  perform private.require_user();
  perform private.lock_workspace(p_workspace);
  if private.role_rank(private.my_role(p_workspace)) < 3 then
    perform private.fail('Only admins can create invites.');
  end if;
  if p_role is null or p_role not in ('member', 'viewer') then
    perform private.fail('Invites can add members or viewers.');
  end if;
  if p_days is null or p_days not in (1, 7, 30) then
    perform private.fail('Invites can last 1, 7 or 30 days.');
  end if;
  if p_max_uses is null or p_max_uses not between 1 and 100 then
    perform private.fail('An invite can be used 1 to 100 times.');
  end if;
  if (select count(*) from public.workspace_invites
      where workspace_id = p_workspace and revoked_at is null
        and expires_at > now() and use_count < max_uses) >= 20 then
    perform private.fail('This workspace already has 20 active invites. Revoke one first.');
  end if;

  -- 244 random bits from two v4 UUIDs, which use the server's strong random source.
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.workspace_invites
    (workspace_id, token_hash, role, requires_approval, max_uses, expires_at, created_by)
  values
    (p_workspace, sha256(convert_to(v_token, 'UTF8')), p_role, coalesce(p_requires_approval, true),
     p_max_uses, now() + make_interval(days => p_days), auth.uid())
  returning id into v_id;

  perform private.log(p_workspace, 'invite.created', v_id, p_role, jsonb_build_object(
    'days', p_days, 'max_uses', p_max_uses, 'requires_approval', coalesce(p_requires_approval, true)));
  return query select v_id, v_token;
end;
$$;

-- Revoking also cancels the join requests that came through the invite.
create function public.revoke_invite(p_invite uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
begin
  perform private.require_user();
  select workspace_id into v_workspace from public.workspace_invites where id = p_invite;
  if v_workspace is null then
    perform private.fail('Invite not found.');
  end if;
  perform private.lock_workspace(v_workspace);
  if private.role_rank(private.my_role(v_workspace)) < 3 then
    perform private.fail('Invite not found.');
  end if;
  if private.revoke_invites(v_workspace, p_invite => p_invite) > 0 then
    perform private.log(v_workspace, 'invite.revoked', p_invite, '');
  end if;
end;
$$;

-- What the join page shows. Returns nothing for an unknown token, and only
-- names the workspace while the invite can still be used.
create function public.get_invite(p_token text)
returns table (workspace_id uuid, workspace_name text, role text, requires_approval boolean, status text)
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
    return query select null::uuid, null::text, null::text, null::boolean, v_status;
    return;
  end if;
  return query
    select v_invite.workspace_id, w.name, v_invite.role,
      -- People who left or were removed always need approval to come back.
      v_invite.requires_approval or exists (
        select 1 from private.workspace_departures d
        where d.workspace_id = v_invite.workspace_id and d.user_id = v_user),
      v_status
    from public.workspaces w where w.id = v_invite.workspace_id;
end;
$$;

-- Returns 'joined', 'requested', 'member' or 'pending'.
create function public.redeem_invite(p_token text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_invite public.workspace_invites;
  v_email text := private.current_email();
  v_name text;
begin
  v_invite := private.invite_by_token(p_token);
  if v_invite.id is null then
    perform private.fail('This invite link isn''t valid. Ask for a new one.');
  end if;
  -- Same lock as removals, so someone can't rejoin while being removed.
  perform private.lock_workspace(v_invite.workspace_id);
  select * into v_invite from public.workspace_invites where id = v_invite.id for update;

  if exists (select 1 from public.workspace_members
             where workspace_id = v_invite.workspace_id and user_id = v_user) then
    return 'member';
  end if;
  if exists (select 1 from public.join_requests
             where workspace_id = v_invite.workspace_id and user_id = v_user and status = 'pending') then
    return 'pending';
  end if;
  if exists (select 1 from private.invite_redemptions where invite_id = v_invite.id and user_id = v_user) then
    perform private.fail('You''ve already used this invite. Ask an admin for a new one.');
  end if;
  if v_invite.revoked_at is not null or v_invite.expires_at <= now() or v_invite.use_count >= v_invite.max_uses then
    perform private.fail('This invite link has expired or been used up. Ask for a new one.');
  end if;

  insert into private.invite_redemptions (invite_id, user_id) values (v_invite.id, v_user);
  update public.workspace_invites set use_count = use_count + 1 where id = v_invite.id;

  if v_invite.requires_approval or exists (
    select 1 from private.workspace_departures
    where workspace_id = v_invite.workspace_id and user_id = v_user
  ) then
    if (select count(*) from public.join_requests
        where workspace_id = v_invite.workspace_id and status = 'pending') >= 100 then
      perform private.fail('This workspace has too many pending requests. Try again later.');
    end if;
    select name into v_name from public.workspaces where id = v_invite.workspace_id;
    insert into public.join_requests (workspace_id, workspace_name, user_id, email, invite_id, role)
    values (v_invite.workspace_id, v_name, v_user, v_email, v_invite.id, v_invite.role);
    perform private.log(v_invite.workspace_id, 'request.created', v_user, v_email,
      jsonb_build_object('invite', v_invite.id, 'role', v_invite.role));
    return 'requested';
  end if;

  perform private.add_member(v_invite.workspace_id, v_user, v_invite.role, v_email);
  perform private.log(v_invite.workspace_id, 'member.joined', v_user, v_email,
    jsonb_build_object('invite', v_invite.id, 'role', v_invite.role));
  return 'joined';
end;
$$;

create function public.cancel_join_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  update public.join_requests set status = 'cancelled', decided_at = now()
  where id = p_request and user_id = v_user and status = 'pending';
  if not found then
    perform private.fail('Request not found.');
  end if;
end;
$$;

create function public.decide_join_request(p_request uuid, p_approve boolean, p_role text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
  v_request public.join_requests;
  v_role text;
begin
  perform private.require_user();
  select workspace_id into v_workspace from public.join_requests where id = p_request;
  if v_workspace is null then
    perform private.fail('Request not found.');
  end if;
  perform private.lock_workspace(v_workspace);
  if private.role_rank(private.my_role(v_workspace)) < 3 then
    perform private.fail('Request not found.');
  end if;
  select * into v_request from public.join_requests where id = p_request for update;
  if v_request.status <> 'pending' then
    perform private.fail('This request was already handled.');
  end if;

  if coalesce(p_approve, false) then
    v_role := coalesce(p_role, v_request.role);
    if v_role not in ('member', 'viewer') then
      perform private.fail('Approve people as members or viewers.');
    end if;
    if not exists (select 1 from public.workspace_members
                   where workspace_id = v_workspace and user_id = v_request.user_id) then
      perform private.add_member(v_workspace, v_request.user_id, v_role, v_request.email);
    end if;
    update public.join_requests
    set status = 'approved', role = v_role, decided_by = auth.uid(), decided_at = now()
    where id = p_request;
    perform private.log(v_workspace, 'request.approved', v_request.user_id, v_request.email,
      jsonb_build_object('role', v_role));
  else
    update public.join_requests
    set status = 'rejected', decided_by = auth.uid(), decided_at = now()
    where id = p_request;
    perform private.log(v_workspace, 'request.rejected', v_request.user_id, v_request.email);
  end if;
end;
$$;

-- Owners manage everyone; admins manage members and viewers. Nobody changes
-- their own role, and ownership only moves through transfer_ownership. An
-- admin who loses the role loses the invites they created.
create function public.set_member_role(p_workspace uuid, p_user uuid, p_role text)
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
    perform private.fail('Only admins can change roles.');
  end if;
  if p_user = v_me then
    perform private.fail('You can''t change your own role.');
  end if;
  select * into v_target from public.workspace_members
  where workspace_id = p_workspace and user_id = p_user;
  if v_target.user_id is null then
    perform private.fail('That person isn''t in this workspace.');
  end if;
  if p_role is null or p_role not in ('admin', 'member', 'viewer') or v_target.role = 'owner' then
    perform private.fail('Choose admin, member or viewer. Use transfer ownership to change the owner.');
  end if;
  if v_my_role <> 'owner' and (private.role_rank(v_target.role) >= 3 or p_role = 'admin') then
    perform private.fail('Only the owner can manage admins.');
  end if;
  if v_target.role = p_role then
    return;
  end if;
  update public.workspace_members set role = p_role where workspace_id = p_workspace and user_id = p_user;
  if v_target.role = 'admin' then
    perform private.revoke_invites(p_workspace, p_creator => p_user);
  end if;
  perform private.log(p_workspace, 'member.role_changed', p_user, v_target.email,
    jsonb_build_object('from', v_target.role, 'to', p_role));
end;
$$;

-- Removing someone also revokes their invites, deletes their chat history and
-- makes any future return go through approval.
create function public.remove_member(p_workspace uuid, p_user uuid)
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
  insert into private.workspace_departures (workspace_id, user_id, reason)
  values (p_workspace, p_user, 'removed')
  on conflict (workspace_id, user_id) do update set reason = 'removed', created_at = now();
  perform private.log(p_workspace, 'member.removed', p_user, v_target.email,
    jsonb_build_object('role', v_target.role));
end;
$$;

create function public.leave_workspace(p_workspace uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_role text;
begin
  perform private.lock_workspace(p_workspace);
  v_role := private.my_role(p_workspace);
  if v_role is null then
    perform private.fail('You aren''t in this workspace.');
  end if;
  if v_role = 'owner' then
    perform private.fail('Transfer ownership or delete the workspace before leaving.');
  end if;
  perform private.log(p_workspace, 'member.left', v_me, private.current_email(),
    jsonb_build_object('role', v_role));
  delete from public.workspace_members where workspace_id = p_workspace and user_id = v_me;
  delete from public.messages where workspace_id = p_workspace and user_id = v_me;
  perform private.revoke_invites(p_workspace, p_creator => v_me);
  insert into private.workspace_departures (workspace_id, user_id, reason)
  values (p_workspace, v_me, 'left')
  on conflict (workspace_id, user_id) do update set reason = 'left', created_at = now();
end;
$$;

create function public.transfer_ownership(p_workspace uuid, p_user uuid)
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
  if (select count(*) from public.workspace_members where user_id = p_user and role = 'owner') >= 3 then
    perform private.fail('That person already owns 3 workspaces.');
  end if;
  update public.workspace_members set role = 'admin' where workspace_id = p_workspace and user_id = v_me;
  update public.workspace_members set role = 'owner' where workspace_id = p_workspace and user_id = p_user;
  perform private.log(p_workspace, 'ownership.transferred', p_user, v_target.email,
    jsonb_build_object('previous_role', v_target.role));
end;
$$;

-- Deletes the workspace with all its documents, passages, messages, invites,
-- requests and audit entries. The caller must type the name to confirm.
create function public.delete_workspace(p_workspace uuid, p_confirm_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  perform private.require_user();
  perform private.lock_workspace(p_workspace);
  if private.my_role(p_workspace) is distinct from 'owner' then
    perform private.fail('Only the owner can delete the workspace.');
  end if;
  select name into v_name from public.workspaces where id = p_workspace;
  if p_confirm_name is distinct from v_name then
    perform private.fail('Type the workspace name exactly to confirm.');
  end if;
  delete from public.workspaces where id = p_workspace;
end;
$$;

-- The only way a document becomes searchable. It runs once, for the uploader,
-- after every passage is stored, so status can't be toggled to flood the
-- audit log or to hide a deletion.
create function public.finish_document(p_document uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_doc public.documents;
begin
  select * into v_doc from public.documents where id = p_document;
  if v_doc.id is null or v_doc.user_id is distinct from v_user then
    perform private.fail('Document not found.');
  end if;
  perform private.lock_workspace(v_doc.workspace_id);
  if private.role_rank(private.my_role(v_doc.workspace_id)) < 2 then
    perform private.fail('Only members can add documents.');
  end if;
  select * into v_doc from public.documents where id = p_document for update;
  if v_doc.status <> 'processing' then
    perform private.fail('This document is already indexed.');
  end if;
  if (select count(*) from public.chunks where document_id = p_document) <> v_doc.chunk_count then
    perform private.fail('Some passages are missing. Upload the file again.');
  end if;
  if (select count(*) from public.audit_log
      where actor_id = v_user and action = 'document.uploaded'
        and created_at > now() - interval '1 hour') >= 100 then
    perform private.fail('You''ve added 100 documents in the last hour. Try again later.');
  end if;
  update public.documents set status = 'ready' where id = p_document;
end;
$$;

-- Search --------------------------------------------------------------------------------
-- Runs as the caller (security invoker), so row level security limits it to
-- workspaces they belong to on top of the explicit filters.

create function public.match_chunks(
  p_workspace uuid,
  query_embedding extensions.vector(1536),
  match_project text,
  match_model text,
  match_count integer default 6
)
returns table (
  document_id uuid,
  filename text,
  content text,
  page integer,
  slide integer,
  similarity double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    c.document_id,
    d.filename,
    c.content,
    c.page,
    c.slide,
    1 - (c.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.chunks c
  join public.documents d on d.id = c.document_id
  where c.workspace_id = p_workspace
    and d.workspace_id = p_workspace
    and d.project = match_project
    and d.status = 'ready'
    and d.embedding_model = match_model
  order by c.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 20);
$$;

-- Supabase grants new functions to anon by default. Only signed-in users may call these.
revoke execute on function
  public.create_workspace(text),
  public.rename_workspace(uuid, text),
  public.create_invite(uuid, text, integer, integer, boolean),
  public.revoke_invite(uuid),
  public.get_invite(text),
  public.redeem_invite(text),
  public.cancel_join_request(uuid),
  public.decide_join_request(uuid, boolean, text),
  public.set_member_role(uuid, uuid, text),
  public.remove_member(uuid, uuid),
  public.leave_workspace(uuid),
  public.transfer_ownership(uuid, uuid),
  public.delete_workspace(uuid, text),
  public.finish_document(uuid),
  public.match_chunks(uuid, extensions.vector, text, text, integer)
from public, anon;

grant execute on function
  public.create_workspace(text),
  public.rename_workspace(uuid, text),
  public.create_invite(uuid, text, integer, integer, boolean),
  public.revoke_invite(uuid),
  public.get_invite(text),
  public.redeem_invite(text),
  public.cancel_join_request(uuid),
  public.decide_join_request(uuid, boolean, text),
  public.set_member_role(uuid, uuid, text),
  public.remove_member(uuid, uuid),
  public.leave_workspace(uuid),
  public.transfer_ownership(uuid, uuid),
  public.delete_workspace(uuid, text),
  public.finish_document(uuid),
  public.match_chunks(uuid, extensions.vector, text, text, integer)
to authenticated;
