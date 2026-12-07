# MindIndex

Ask questions across your documents and get answers that cite their sources.

Each team gets its own **workspace**. Members upload PDFs, Word documents, slide decks, text or
Markdown files into projects. MindIndex splits each file into passages, embeds them, and answers
questions from those passages only. Answers include numbered citations that open the passage they came
from, with its page or slide number.

People join a workspace through an invite link or QR code, and an admin approves each request. An
owner can also let anyone with a verified email at their company's domain join without an invite.

## Stack

| Layer          | Choice                                                    |
| -------------- | --------------------------------------------------------- |
| App            | Next.js 16 (App Router), React 19, Tailwind CSS 4         |
| Auth, database | Supabase (Auth, Postgres, pgvector)                       |
| Embeddings/LLM | OpenAI or Google Gemini, whichever key is set             |
| Parsing        | `unpdf` for PDF, a small built-in ZIP and XML reader for DOCX/PPTX |

## Setup

You need Node 20.9 or newer, a Supabase project, and an OpenAI or Google Gemini API key.

**1. Install**

```bash
npm install
cp .env.example .env.local   # then fill in the values
```

**2. Create the database schema**

Open your Supabase project's **SQL Editor** and run each file in `supabase/migrations`, oldest first:
`20261123000000_init.sql`, then `20261128000000_rejoin_and_owner_leave.sql`, then
`20261129000000_hardening.sql`, then `20261130000000_company_domain_join.sql`, then
`20261204000000_conversations.sql`, then `20261207000000_admin_dashboard.sql`. Each file is safe to
run again. If you use the Supabase CLI, run
`supabase link` and then `supabase db push` instead.

The migration grants table access itself, so it works on projects created after Supabase stopped
exposing new tables to the API automatically.

If the project already has an older MindIndex schema, remove it first. This deletes those tables' data:

```sql
drop function if exists public.match_chunks, public.create_workspace, public.rename_workspace,
  public.create_invite, public.revoke_invite, public.get_invite, public.redeem_invite,
  public.cancel_join_request, public.decide_join_request, public.set_member_role, public.remove_member,
  public.leave_workspace, public.transfer_ownership, public.delete_workspace, public.finish_document,
  public.my_departures, public.request_rejoin, public.use_ai_budget, public.set_join_domain,
  public.domain_workspaces, public.join_by_domain;
drop table if exists public.chunks, public.messages, public.documents, public.audit_log,
  public.join_requests, public.workspace_invites, public.workspace_members, public.workspaces cascade;
drop schema if exists private cascade;
```

**3. Configure auth**

In **Authentication > URL Configuration**, set:

- **Site URL**: your production URL, or `http://localhost:3000` while developing
- **Redirect URLs**: `http://localhost:3000/**` for local development. Links back to the Site URL's
  domain are always allowed, so production needs no entry.

Keep **Confirm email** turned on (**Authentication > Sign In / Providers > Email**). Admins approve
people by their email address, and without confirmation anyone could sign up as someone else's
address, or claim it before its owner and inherit their later Google sign-in. Supabase's built-in email
service only delivers to your project's team members and is heavily rate limited, so before you invite
other people, add your own SMTP provider (**Authentication > Emails > SMTP settings**). People who sign
in with Google don't need the email step.

**4. Google sign-in (optional)**

The **Continue with Google** button appears on the sign-in page once Google is turned on in Supabase
(within about 5 minutes).

1. In [Google Cloud Console](https://console.cloud.google.com/auth/clients), create an OAuth client
   of type **Web application**.
   - **Authorized JavaScript origins**: your production URL and `http://localhost:3000`
   - **Authorized redirect URIs**: `https://<project-ref>.supabase.co/auth/v1/callback`
2. In Supabase, open **Authentication > Sign In / Providers > Google**, turn it on, and paste the
   client ID and client secret.

If someone who signed up with email later uses Google with the same address, Supabase links the two
to one account.

**5. Harden Supabase Auth (recommended before inviting people)**

The Supabase Auth API is public, so these settings also apply to anyone calling it directly instead of
going through this app:

- **Authentication > Sign In / Providers > Email**: set the minimum password length to 8, the same as
  the app.
- **Captcha**: create a Cloudflare Turnstile widget for your domain. In Supabase, open
  **Authentication > Attack Protection**, turn on captcha protection, choose Turnstile and paste the
  secret key. Then set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in Vercel and redeploy. Turn on both at once:
  if Supabase requires a captcha and the app has no site key, sign-in fails.
- **Rate limits** (**Authentication > Rate Limits**): keep the email limits low. Sign-ins arrive from
  the server's address, so the app also limits attempts per visitor and per email.
- **Secure password change** (**Authentication > Sign In / Providers > Email**): turn it on. The app
  only lets people change their password from a recent reset link, but the Supabase Auth API is
  public, so this setting is what covers direct calls.
- **Anonymous sign-ins**: leave them off. The workspace functions refuse anonymous users anyway.
- Set `NEXT_PUBLIC_SITE_URL` in production so invite links and email links always use your domain.

**6. Run**

```bash
npm run dev     # http://localhost:3000
npm run build
npm run lint
```

## AI providers

Set `OPENAI_API_KEY` or `GEMINI_API_KEY`. If both are set, OpenAI is used unless `AI_PROVIDER=gemini`.

| Provider | Answers                 | Embeddings (1536 dimensions) |
| -------- | ----------------------- | ---------------------------- |
| OpenAI   | `gpt-4o-mini`           | `text-embedding-3-small`     |
| Gemini   | `gemini-3.5-flash-lite` | `gemini-embedding-001`       |

Override either model with `CHAT_MODEL` and `EMBEDDING_MODEL`. Each document records the embedding
model that indexed it, and search only uses documents that match the current one. If you switch
providers, upload your documents again. The library marks the ones that need it.

## Workspaces and roles

| Role   | Ask questions | Upload, delete own files | Delete any file, invite, approve, manage members | Manage admins, transfer, delete workspace |
| ------ | :-: | :-: | :-: | :-: |
| Viewer | yes | | | |
| Member | yes | yes | | |
| Admin  | yes | yes | yes (members and viewers only) | |
| Owner  | yes | yes | yes | yes |

- **Documents** belong to the workspace and every member can search them. They stay when the person
  who uploaded them leaves. **Conversations** are private to each person: "New chat" starts another
  one and earlier ones stay in the list until deleted. They're deleted when the person leaves or is
  removed.
- **Invites** are links (also shown as a QR code) that add a member or a viewer, never an admin. Each
  one expires after 1, 7 or 30 days, works for 1 to 100 people, and once per person. By default an
  admin approves every request; you can turn that off for an invite. Links are shown once: the
  database stores only a SHA-256 hash of the token. While someone signs in, the token waits in a
  one-hour cookie rather than in the URL, so it doesn't end up in emails or logs.
- **Leaving keeps a record.** People who leave still see the workspace's name and when they left, and
  can ask to rejoin; an owner or admin must approve. People who were removed see when, but need a new
  invite. Either way, coming back always needs approval, even through an invite that normally skips
  it. An owner leaves by naming the next owner, or deletes the workspace instead. When someone is removed, leaves or stops
  being an admin, the invites they created are revoked and requests made through them are cancelled.
  Revoking an invite also cancels its pending requests.
- **Company email** (owner only, off by default) lets anyone with a verified email at the owner's own
  domain find the workspace on their Workspaces page and join as a member or viewer. The domain is
  always the owner's own, so nobody can open a workspace to another company, and free providers such
  as gmail.com are refused. People who left, were removed or were declined still need an admin.
- **Activity** (admins only) records invites, requests, role changes, removals, ownership transfers,
  and document uploads and deletions. Nobody can edit or delete entries.
- **Emails** of everyone in a workspace are visible to its other members, as in a team directory.
- **Limits**: a person can own 3 workspaces and be in 50. A workspace holds 50 people, 300 documents,
  30,000 passages, 10,000 messages and 20 active invites. Each person keeps up to 1,000 messages per
  workspace, has 3 uploads in progress at a time, adds up to 30,000 passages in all and 100 documents
  an hour. Change the numbers in the migrations.

## Admin dashboard

`/admin` shows app-wide numbers (users, active users, questions, AI tokens, documents, 30-day
charts, busiest workspaces, stuck uploads) and support tools: find a user or workspace, confirm an
email, reset someone's daily AI usage, ban or unban, delete an account or a workspace. Admins see
counts, emails and file names, never chat text or document contents. Every action is logged.

Make yourself an admin once, in the Supabase SQL Editor:

```sql
insert into private.platform_admins (user_id)
select id from auth.users where email = 'you@example.com';
```

An **Admin dashboard** link then appears in your account menu.

## How it works

```
Upload  /api/upload   extract text in memory, split into ~1,000-character passages,
                      embed, store in Postgres, then mark the document ready

Ask     /api/chat     embed the question, find the 6 closest passages in the project,
                      stream an answer with [n] citations, save the exchange
```

| Path                     | Purpose                                                       |
| ------------------------ | ------------------------------------------------------------- |
| `app/page.js`            | Landing page                                                  |
| `app/login`              | Sign in, sign up and password reset                           |
| `app/auth/callback`      | Handles links from confirmation and reset emails              |
| `app/(app)/workspaces`   | Your workspaces, creating one, and your pending join requests  |
| `app/(app)/w/[id]/chat`  | Chat with one project of a workspace (`?project=<name>`)      |
| `app/(app)/w/[id]/upload` | Upload form and the workspace library                        |
| `app/(app)/w/[id]/settings` | Members, roles, invites, join requests, activity          |
| `app/(app)/join/[token]` | Accept an invite link                                         |
| `lib/actions/workspaces.js` | Server actions that call the workspace database functions |
| `app/api/upload`         | `POST` a file into a project                                  |
| `app/api/chat`           | `POST` a question (streamed), `DELETE` a conversation |
| `app/api/documents/[id]` | `DELETE` a file and its passages                              |
| `lib/extract-text.js`    | Text extraction with size, time and zip-bomb limits           |
| `lib/ai.js`              | Provider selection, embeddings and streamed answers           |
| `lib/markdown.js`        | Parser for answers, rendered by `components/chat/Markdown.jsx` |
| `lib/seo.js`             | Site description and FAQ used by the home page, its structured data and `/llms.txt` |
| `public/873159c9129c742f58103adb26ba80c9.txt` | IndexNow key, so Bing and other engines can be told when pages change |
| `supabase/migrations`    | Tables, row level security, workspace functions and `match_chunks` |
| `app/admin`              | Admin dashboard: overview, users, workspaces                  |
| `lib/actions/admin.js`   | Server actions that call the admin database functions         |
| `proxy.js`               | Refreshes the Supabase session and protects the app's pages    |

## Security

- **Workspace isolation lives in the database.** Every table has row level security, and the server
  talks to Supabase with the signed-in user's token, never with an admin key. A bug in the app can't
  return another workspace's documents, passages, messages, invites or activity.
- **Roles are enforced by the database too.** Membership, roles, invites and join requests have no
  direct write access. They change only through functions in the migration, and each one checks the
  caller's role itself, since anyone signed in can call the Supabase API directly. Invites can't grant
  admin, nobody can change their own role, and only the owner manages admins.
- **The admin dashboard is locked in the database and hidden.** Admins are listed in a private
  table, and every admin function checks it, so calling the API directly gets nothing. Admin tools
  also need a sign-in from the last 12 hours, and admins can't ban or delete other admins. Everyone
  else, signed in or not, gets the site's ordinary 404 at `/admin`. It isn't in `robots.txt` or the
  sitemap, because listing it there would announce it, and its pages carry a noindex tag.
- **Company email join trusts Supabase's email confirmation.** The database checks the address's
  domain and that Supabase has confirmed it. Keep **Confirm email** on (Authentication > Sign In /
  Providers > Email); without it, anyone could sign up with a colleague's address and join.
- **The database enforces its own limits.** Signed-in users can call the Supabase API directly, so
  the schema repeats the app's checks: file size and format, passage length, project names and message
  size. Users can only change a document's `status` column, and anonymous requests have no access.
- **Sessions** live in `HttpOnly` cookies, `Secure` in production. Every Supabase call runs on the
  server, so no page script can read the session tokens.
- **Decompression bombs.** DOCX and PPTX files are read by a small ZIP reader that refuses duplicate
  or overlapping entries and caps the real decompressed size of each file. Every compressed stream in
  a PDF is decoded against a 100 MB budget before the PDF parser sees it; encrypted PDFs and the old
  LZW and RunLength formats are refused because they can't be checked that way.
- **Daily AI budget.** Each person can use about 1.5 million AI tokens a day across uploads and
  questions, recorded in the database before each call.
- **Signed chat history.** The server signs every message it saves and only replays signed messages
  to the model, so history written directly through the API can't steer it.
- **Uploads** are capped at 4 MB, just under Vercel's 4.5 MB request limit. They're limited to an
  allow-list of formats, and the first bytes must match the extension (`%PDF-`, or a ZIP header for
  DOCX and PPTX). Files are parsed in memory, so nothing is written to disk. Zip-based files are
  checked for decompression bombs. PDFs are limited to 500 pages and a 20-second parsing budget.
- **Input cleaning.** Questions, filenames, passages and saved answers have control characters and
  invalid Unicode removed before they're stored or sent to the model.
- **Documents stay hidden until fully indexed.** A failed upload is deleted together with its passages.
- **Prompt injection.** Retrieved passages are wrapped in a randomly named tag on every request, and
  the model is told to treat that content as untrusted. Answers are rendered without raw HTML, and
  links are limited to `http`, `https` and `mailto`.
- **Abuse.** Each user can ask 20 questions a minute and upload 15 files every 10 minutes. Sign-in is
  limited per visitor and per email, and sign-up and password reset per visitor. With
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY` set, those forms also need a Turnstile captcha, which Supabase
  verifies. The app's limits are kept in memory, so on serverless hosting they're approximate. For
  strict limits, back `rateLimit` in `lib/http.js` with Redis.
- **Cross-site requests.** POST and DELETE requests from other sites are rejected using the `Origin`
  and `Sec-Fetch-Site` headers. No route sends CORS headers, so other sites can't read responses.
- **Headers.** `next.config.mjs` sets a Content Security Policy that only allows this site plus
  Cloudflare Turnstile, along with HSTS, `upgrade-insecure-requests`, `nosniff`, `frame-ancestors
  'none'`, a same-origin opener and resource policy, a strict referrer policy and a restrictive
  permissions policy. Vercel redirects HTTP to HTTPS.
- **Not used:** the app has no admin pages, storage buckets or webhooks, and never needs the Supabase
  `service_role` key.

- **Answers can't smuggle data out.** A member could plant text in a document that tries to make the
  model write a link carrying the reader's earlier questions. Links in answers are only clickable when
  the exact URL appears in one of the passages the answer cites; any other link is shown as plain text.

Known limits:

- Deleting a document doesn't remove the short snippets of it saved with earlier answers in people's
  chat history. Deleting a conversation does.
- The app's own rate limits are kept in memory per server instance. For strict limits, back
  `rateLimit` in `lib/http.js` with Redis.
