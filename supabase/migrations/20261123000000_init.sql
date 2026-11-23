-- MindIndex schema: uploaded documents, their embedded passages, and chat messages.
-- Row level security is enabled on every table and the app always talks to the
-- database with the signed-in user's token, so each user can only reach their own rows.

create extension if not exists vector with schema extensions;

-- Documents

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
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
  constraint documents_filename_length check (char_length(filename) between 1 and 200),
  constraint documents_size_positive check (size_bytes > 0),
  constraint documents_status_valid check (status in ('processing', 'ready'))
);

create index documents_user_created_idx on public.documents (user_id, created_at desc);
create index documents_user_project_idx on public.documents (user_id, project);

-- Passages
-- Searches are always filtered to one user's project, so an exact scan over
-- those rows is both fast and fully accurate at this scale. Add an HNSW index
-- (with pgvector >= 0.8 iterative scans) only if a single project grows past
-- roughly 100k passages.

create table public.chunks (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  page integer,
  slide integer,
  embedding extensions.vector(1536) not null
);

create index chunks_document_idx on public.chunks (document_id);

-- Messages

create table public.messages (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project text not null,
  role text not null,
  content text not null,
  sources jsonb not null default '[]'::jsonb,
  stopped boolean not null default false,
  created_at timestamptz not null default now(),
  constraint messages_role_valid check (role in ('user', 'assistant')),
  constraint messages_content_length check (char_length(content) <= 20000)
);

create index messages_user_project_idx on public.messages (user_id, project, id desc);

-- Table access
-- Newer Supabase projects don't grant API roles access to new tables, and older
-- ones grant everything. Set it explicitly so both end up the same: signed-in
-- users get what the app uses, and anonymous requests get nothing.

revoke all on table public.documents, public.chunks, public.messages from anon, authenticated;
grant select, insert, update, delete on table public.documents to authenticated;
grant select, insert, delete on table public.chunks to authenticated;
grant select, insert, delete on table public.messages to authenticated;

-- Row level security

alter table public.documents enable row level security;
alter table public.chunks enable row level security;
alter table public.messages enable row level security;

create policy "Users manage their own documents"
  on public.documents for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users read their own passages"
  on public.chunks for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users add passages to their own documents"
  on public.chunks for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = (select auth.uid())
    )
  );

create policy "Users delete their own passages"
  on public.chunks for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users manage their own messages"
  on public.messages for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Search
-- Runs as the calling user (security invoker), so row level security applies
-- on top of the explicit user filter.

create or replace function public.match_chunks(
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
  where d.user_id = (select auth.uid())
    and d.project = match_project
    and d.status = 'ready'
    and d.embedding_model = match_model
  order by c.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 20);
$$;

revoke execute on function public.match_chunks(extensions.vector, text, text, integer) from public, anon;
grant execute on function public.match_chunks(extensions.vector, text, text, integer) to authenticated;
