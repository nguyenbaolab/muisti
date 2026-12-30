# Muisti

A spaced-repetition web app for learning Finnish vocabulary from decks you upload yourself. Instead of a fixed course, you bring any word list (`.txt` / `.csv`) and Muisti schedules reviews and generates practice exercises around it. Access is invite-only.

<!-- screenshot: TODO -->

## Features

- **Upload your own decks** – plain-text or CSV files, one `finnish_word;meaning` pair per line (max 500 non-blank lines). Parsing is pure code, no AI, and bad lines are reported with how to fix them.
- **Spaced repetition** – a simplified, three-level SM-2-style scheduler. Progress is tracked per user.
- **Active pool** – each deck limits how many fresh words are in learning at once (10–30, configurable per deck). A word frees its slot once its interval reaches 7 days; each learner chooses how many new words a deck adds per day (1–20, default 7, applied from the next day in Finnish time), and none are added while more than 30 words are due.
- **Study progress** – the home page shows your own recent activity, how far each deck is, and expected finish dates.
- **Review sessions** – per-deck and mixed review of due words, plus an "extra" session for words that are not yet due.
- **Level 2 practice** – AI-generated fill-in-the-blank and multiple-choice exercises (via the Claude API from a Cloudflare Worker), with a daily per-user quota.
- **Practice from a file** – drill a file directly without saving it as a deck.
- **Public and private decks** – preview a public deck and clone it into your own collection.
- **Admin page** – manage exercise quotas.
- **Dark/light theme.**

## Tech stack

- Vite, React 19, TypeScript, React Router
- Tailwind CSS 4
- Supabase (Postgres, Auth, Row Level Security)
- Cloudflare Workers + static assets (`worker/index.ts`) for `POST /api/generate-exercise`
- Anthropic Claude API for exercise generation
- oxlint for linting

## Getting started

Requires Node `^20.19.0 || >=22.12.0`.

```bash
npm install
cp .env.example .env   # then fill in your own Supabase values
npm run dev
```

The frontend needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The Worker additionally needs `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `ANTHROPIC_API_KEY` (set as Worker secrets/vars; see `.env.example`). The database schema lives in `supabase/schema.sql` and `supabase/migrations/`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check (`tsc -b`) and build for production |
| `npm run lint` | Run oxlint |
| `npm run preview` | Preview the production build |
| `npx tsx scripts/simulate-new-words.ts` | Compare the old and new rules for adding words on a 200-word deck |

There is no automated test suite yet; `build` and `lint` are the available checks.

## Project structure

```
src/
  pages/        Route-level screens (decks, review, practice, admin, login)
  components/   Shared UI components
  lib/          Deck parser, SRS scheduler, session logic, Supabase client
worker/         Cloudflare Worker (exercise generation API)
supabase/       Schema and SQL migrations
docs/           Requirements, context and current status
```

## Documentation

- [Current status](docs/CURRENT.md)
- [Technical map](docs/project/CONTEXT.md)

(The project docs are written in Vietnamese.)

## License

MIT, see [LICENSE](LICENSE).
