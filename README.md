# MindIndex

Ask questions across your documents and get answers that cite their sources.

Upload PDFs, Word documents, slide decks, text or Markdown files into a **project**. MindIndex splits
each file into passages, embeds them, and answers questions from those passages only. Answers include
numbered citations that open the passage they came from, with its page or slide number.

## Stack

| Layer          | Choice                                                    |
| -------------- | --------------------------------------------------------- |
| App            | Next.js 16 (App Router), React 19, Tailwind CSS 4         |
| Auth, database | Supabase (Auth, Postgres, pgvector)                       |
| Embeddings/LLM | OpenAI or Google Gemini, whichever key is set             |
| Parsing        | `unpdf` for PDF, `fflate` plus a small XML reader for DOCX/PPTX |

## Setup

You need Node 20.9 or newer, a Supabase project, and an OpenAI or Google Gemini API key.

**1. Install**

```bash
npm install
cp .env.example .env.local   # then fill in the values
```

**2. Create the database schema**

Open your Supabase project's **SQL Editor**, paste in
`supabase/migrations/20261123000000_init.sql` and run it. If you use the Supabase CLI, run
`supabase link` and then `supabase db push` instead.

The migration grants table access itself, so it works on projects created after Supabase stopped
exposing new tables to the API automatically.

**3. Configure auth**

In **Authentication > URL Configuration**, set:

- **Site URL**: your production URL, or `http://localhost:3000` while developing
- **Redirect URLs**: `http://localhost:3000/**` for local development. Links back to the Site URL's
  domain are always allowed, so production needs no entry.

Sign-up asks people to confirm their email by default. Supabase's built-in email service only
delivers to your project's team members and is heavily rate limited. Before you invite other people,
either add your own SMTP provider (**Authentication > Emails > SMTP settings**), or turn off
**Confirm email** under **Authentication > Sign In / Providers > Email**.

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

**5. Run**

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
| `app/(app)/upload`       | Upload form and the library, grouped by project               |
| `app/(app)/chat`         | Chat with one project at a time (`/chat?project=<name>`)      |
| `app/api/upload`         | `POST` a file into a project                                  |
| `app/api/chat`           | `POST` a question (streamed), `GET` history, `DELETE` to clear |
| `app/api/documents/[id]` | `DELETE` a file and its passages                              |
| `lib/extract-text.js`    | Text extraction with size, time and zip-bomb limits           |
| `lib/ai.js`              | Provider selection, embeddings and streamed answers           |
| `lib/markdown.js`        | Parser for answers, rendered by `components/chat/Markdown.jsx` |
| `supabase/migrations`    | Tables, row level security policies and the `match_chunks` search function |
| `proxy.js`               | Refreshes the Supabase session and protects `/chat` and `/upload` |

## Security

- **Per-user isolation lives in the database.** Every table has row level security, and the server
  talks to Supabase with the signed-in user's token, never with an admin key. A bug in the app can't
  return another user's documents, passages or messages. The policies are in the migration file.
- **Uploads** are capped at 4 MB, just under Vercel's 4.5 MB request limit. They're limited to an
  allow-list of formats and parsed in memory, so nothing is written to disk. Zip-based files are
  checked for decompression bombs. PDFs are limited to 500 pages and a 20-second parsing budget.
- **Documents stay hidden until fully indexed.** A failed upload is deleted together with its passages.
- **Prompt injection.** Retrieved passages are wrapped in a randomly named tag on every request, and
  the model is told to treat that content as untrusted. Answers are rendered without raw HTML, and
  links are limited to `http`, `https` and `mailto`.
- **Abuse.** Each user can ask 20 questions a minute and upload 15 files every 10 minutes. These limits
  are kept in memory, so on serverless hosting they're approximate. For strict limits, back `rateLimit`
  in `lib/http.js` with Redis. POST and DELETE requests from other origins are rejected.
- **Headers.** `next.config.mjs` sets `nosniff`, `frame-ancestors 'none'`, HSTS, a strict referrer
  policy and a restrictive permissions policy.

Known limit: a PDF crafted to decompress into a very large stream on a single page can still use a lot
of memory before the time budget applies. For more isolation, run `extractSections` in a worker thread
with `resourceLimits`.
