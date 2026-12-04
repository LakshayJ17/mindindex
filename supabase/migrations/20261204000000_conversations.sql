-- Conversations: keep each chat instead of clearing it to start a new one.
-- Run after 20261130000000_company_domain_join.sql. Safe to run twice.
--
-- Every message now belongs to a conversation. "New chat" starts a new
-- conversation instead of deleting the old one, and people can reopen or
-- delete past conversations. Conversations are private, like messages.

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project text not null,
  -- The first question, shortened. Shown in the conversation list.
  title text not null,
  created_at timestamptz not null default now(),
  -- Moves to the time of the latest message, so recent chats list first.
  updated_at timestamptz not null default now(),
  constraint conversations_project_format
    check (project ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(project) <= 40),
  constraint conversations_title_valid check (char_length(title) between 1 and 120)
);

create index if not exists conversations_owner_idx
  on public.conversations (workspace_id, user_id, project, updated_at desc);

-- Messages belong to a conversation; deleting the conversation deletes them.
alter table public.messages add column if not exists conversation_id uuid
  references public.conversations (id) on delete cascade;

-- Existing messages become one conversation per person per project, which is
-- how they were shown before.
insert into public.conversations (workspace_id, user_id, project, title, created_at, updated_at)
select
  m.workspace_id,
  m.user_id,
  m.project,
  coalesce(
    nullif(left(btrim(regexp_replace(
      (array_agg(m.content order by m.id) filter (where m.role = 'user'))[1], '\s+', ' ', 'g')), 80), ''),
    'Earlier chat'
  ),
  min(m.created_at),
  max(m.created_at)
from public.messages m
where m.conversation_id is null
group by m.workspace_id, m.user_id, m.project;

update public.messages m
set conversation_id = c.id
from public.conversations c
where m.conversation_id is null
  and c.workspace_id = m.workspace_id
  and c.user_id = m.user_id
  and c.project = m.project;

alter table public.messages alter column conversation_id set not null;

create index if not exists messages_conversation_idx on public.messages (conversation_id, id desc);

-- Table access ----------------------------------------------------------------------
-- The server creates a conversation with the first question; the database sets
-- the id, owner and timestamps.

revoke all on table public.conversations from anon, authenticated;
grant select, delete on table public.conversations to authenticated;
grant insert (workspace_id, project, title) on table public.conversations to authenticated;
grant insert (conversation_id) on table public.messages to authenticated;

-- Row level security: only the person who started a conversation sees it ------------

alter table public.conversations enable row level security;

drop policy if exists "Members read their own conversations" on public.conversations;
create policy "Members read their own conversations"
  on public.conversations for select to authenticated
  using (
    user_id = (select auth.uid())
    and workspace_id in (select private.my_workspaces())
  );

drop policy if exists "Members start their own conversations" on public.conversations;
create policy "Members start their own conversations"
  on public.conversations for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and workspace_id in (select private.my_workspaces())
  );

drop policy if exists "Members delete their own conversations" on public.conversations;
create policy "Members delete their own conversations"
  on public.conversations for delete to authenticated
  using (user_id = (select auth.uid()));

-- A message must go into one of your own conversations, in the same workspace
-- and project.
drop policy if exists "Members save their own messages" on public.messages;
create policy "Members save their own messages"
  on public.messages for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and workspace_id in (select private.my_workspaces())
    and exists (
      select 1
      from public.conversations c
      where c.id = messages.conversation_id
        and c.user_id = (select auth.uid())
        and c.workspace_id = messages.workspace_id
        and c.project = messages.project
    )
  );

-- Triggers ----------------------------------------------------------------------------

-- At most 500 conversations per person per workspace, so direct API calls
-- can't fill the database.
create or replace function private.enforce_conversation_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.conversations
      where workspace_id = new.workspace_id and user_id = new.user_id) >= 500 then
    perform private.fail('You have 500 conversations in this workspace. Delete some to start new ones.');
  end if;
  return new;
end;
$$;

drop trigger if exists conversations_quota on public.conversations;
create trigger conversations_quota before insert on public.conversations
  for each row execute function private.enforce_conversation_quota();

-- Each new message moves its conversation to the top of the list.
create or replace function private.touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations set updated_at = now() where id = new.conversation_id;
  return null;
end;
$$;

drop trigger if exists messages_touch_conversation on public.messages;
create trigger messages_touch_conversation after insert on public.messages
  for each row execute function private.touch_conversation();

-- Leaving or being removed deletes your conversations in that workspace, as it
-- already does for your messages.
create or replace function private.clear_departed_conversations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.conversations where workspace_id = old.workspace_id and user_id = old.user_id;
  return old;
end;
$$;

drop trigger if exists workspace_members_clear_conversations on public.workspace_members;
create trigger workspace_members_clear_conversations after delete on public.workspace_members
  for each row execute function private.clear_departed_conversations();

revoke all on all functions in schema private from public;
grant execute on function private.role_rank(text), private.my_workspaces(text) to authenticated;
