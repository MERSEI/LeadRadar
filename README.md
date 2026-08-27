# LeadRadar

[![CI](https://github.com/MERSEI/LeadRadar/actions/workflows/ci.yml/badge.svg)](https://github.com/MERSEI/LeadRadar/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Railway](https://img.shields.io/badge/Railway-deployed-0B0D0E?logo=railway&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

A Threads lead-generation pipeline: headless scraping finds posts matching a niche's keywords,
Gemini scores each one for relevance, and qualifying leads land in Telegram — with a Redis-backed
queue and cache sitting between the stages so the system survives crashes, retries cleanly, and
never pays twice to score the same text.

## Quick Start

```bash
git clone <this-repo>
cd LeadRadar
npm install
npx playwright install chromium

cp .env.example .env          # fill in GEMINI_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, REDIS_URL
cp keywords.example.json keywords.json   # adjust niche/keywords/scoreThreshold

npm run build
npm start                     # scheduler + both workers in one process
```

Needs a running Redis instance — locally: `docker run -p 6379:6379 redis`.

Run scraper/scorer as separate processes instead (closer to how they'd be deployed):

```bash
npm run scraper
npm run scorer
```

## Architecture

```
                    ┌─────────────────────┐
                    │  keywords.json       │  niche config, injected via
                    │  (KEYWORDS_CONFIG_   │  KEYWORDS_CONFIG_PATH — never
                    │   PATH env var)       │  hardcoded in source
                    └──────────┬───────────┘
                               │
                               ▼
                    ┌─────────────────────┐
                    │  Scrape Queue        │  BullMQ, repeatable jobs
                    │  (Redis)             │  every SCRAPE_INTERVAL_MINUTES,
                    └──────────┬───────────┘  one job per keyword
                               │
                               ▼
                    ┌─────────────────────┐
                    │  Scraper Worker      │  Playwright headless Chromium
                    │  (threads.provider)  │  → RawPost[]
                    └──────────┬───────────┘
                               │ one job per post
                               ▼
                    ┌─────────────────────┐
                    │  Score Queue         │  BullMQ
                    │  (Redis)             │
                    └──────────┬───────────┘
                               │
                               ▼
                    ┌─────────────────────┐
             ┌──────┤  Scorer Worker       │
             │      └──────────┬───────────┘
             │                 │
   cache HIT │                 │ cache MISS
             │                 ▼
             │      ┌─────────────────────┐
             │      │  Gemini API          │  relevance score 0-100
             │      │  (gemini.service)    │  + one-line reasoning
             │      └──────────┬───────────┘
             │                 │
             │                 ▼
             │      ┌─────────────────────┐
             └─────►│  Redis Cache          │  key = sha256(postText)
                    │  (cache.service)      │  TTL 24h (CACHE_TTL_SECONDS)
                    └──────────┬───────────┘
                               │
                               │ score >= scoreThreshold
                               ▼
                    ┌─────────────────────┐
                    │  Telegram Notifier    │  grammy Bot API,
                    │  (telegram.service)   │  HTML-formatted lead card
                    └─────────────────────┘
```

### Architecture decisions

**Why BullMQ instead of a plain loop or cron?** Scraping and scoring have very different
failure modes and cost profiles — a Playwright page crash shouldn't lose already-scraped posts,
and a transient Gemini 429 shouldn't kill the whole scrape run. Splitting them into two queues
means each stage retries independently (`attempts: 3` with exponential backoff), jobs survive a
process restart (state lives in Redis, not memory), and the two workers scale independently —
scraping is I/O- and browser-bound so it stays at low concurrency, scoring is mostly waiting on
an API so it runs with higher concurrency. BullMQ's `repeat` option also replaces a cron
scheduler for the recurring per-keyword scrape jobs, with `jobId` set to `scrape:<keyword>`,
so re-deploying doesn't produce duplicate scheduled jobs.

**Why cache scores in Redis?** The same post text can be scraped more than once (search overlap
between keywords, re-runs after a worker crash, the same post surfacing under multiple queries).
A relevance score is a deterministic-enough function of the post text plus the niche config for a
given run, so caching by `sha256(postText)` with a 24h TTL turns repeat sightings into a Redis
`GET` instead of a billed Gemini call. This is the same Redis instance the queue already needs,
so the cache adds no new infrastructure.

**Why a threshold gate before Telegram, not scoring everything through?** Gemini scores every
post, but only posts at or above `scoreThreshold` (defined per-niche in the keywords config)
trigger a notification — keeping the Telegram channel signal, not noise, while still letting the
cache benefit from every post that gets scored, not just the ones that alert.

**Why is the niche not in source?** `KEYWORDS_CONFIG_PATH` points at a JSON file (see
`keywords.example.json`) holding the niche label, keyword list, optional accounts to watch, and
score threshold. Swapping niches — or running multiple instances for different niches — is a
config change, not a code change.

## Configuration

All variables live in `.env.example` — copy it to `.env` and fill in the blanks.

| Variable | Default | Description |
|---|---|---|
| `NODE_ENV` | `development` | `development` enables pretty-printed logs; `production` emits structured JSON |
| `LOG_LEVEL` | `info` | pino log level (`trace`, `debug`, `info`, `warn`, `error`) |
| `REDIS_URL` | — (required) | Redis connection string, backs both the BullMQ queue and the score cache |
| `GEMINI_API_KEY` | — (required) | Google Gemini API key |
| `GEMINI_MODEL` | `gemini-1.5-flash` | Gemini model used for relevance scoring |
| `TELEGRAM_BOT_TOKEN` | — (required) | Bot token from @BotFather |
| `TELEGRAM_CHAT_ID` | — (required) | Chat/channel ID that receives lead notifications |
| `KEYWORDS_CONFIG_PATH` | `./keywords.example.json` | Path to the niche config JSON (keywords, threshold, watched accounts) |
| `CACHE_TTL_SECONDS` | `86400` | How long a Gemini score stays cached for identical post text |
| `SCRAPE_INTERVAL_MINUTES` | `15` | How often each keyword is re-scraped |
| `SCRAPE_CONCURRENCY` | `1` | Concurrent scrape jobs (kept low — browser/IO bound) |
| `SCORE_CONCURRENCY` | `3` | Concurrent scoring jobs (mostly waiting on the Gemini API) |
| `THREADS_STORAGE_STATE_PATH` | `./data/storage-state.json` | Optional Playwright `storageState` (cookies) for an authenticated scraping session |

## Stack

- **TypeScript** (strict, ESM/NodeNext)
- **Playwright** — headless Chromium scraping of Threads search results
- **BullMQ + ioredis** — job queue and score cache, both on Redis
- **Google Gemini API** — post relevance scoring
- **grammy** — Telegram Bot API client for lead notifications
- **pino** — structured logging
- **zod** — env and config validation
- **Railway** — deploy target (Dockerfile-based)

## Project structure

```
src/
  config/index.ts         zod-validated env config + keywords.json loader
  queues/
    scrape.queue.ts        BullMQ scrape job definitions + repeatable scheduling
    score.queue.ts          BullMQ scoring job definitions
  workers/
    scraper.worker.ts       Playwright scrape → pushes raw posts to score queue
    scorer.worker.ts         Redis cache check → Gemini → Telegram
  services/
    cache.service.ts         Redis wrapper (get/set with TTL, key = sha256(text))
    gemini.service.ts         Gemini relevance scoring
    telegram.service.ts       lead notification formatting + send
  providers/
    threads.provider.ts       headless DOM scraping of Threads search
  types/index.ts
  logger.ts
keywords.example.json     example niche config (niche left generic)
.env.example
Dockerfile
```

## Deploying

The `Dockerfile` builds on Playwright's official base image (browser deps preinstalled) and runs
`node dist/index.js`, which starts the scheduler and both workers in one process. Point Railway
(or any container host) at the repo, set the env vars from `.env.example`, and attach a Redis
instance via `REDIS_URL`.

## Metrics

Coming after first production run.

## Notes on scraping

Threads' DOM has no public API and its markup changes without notice — the selectors in
`src/providers/threads.provider.ts` are the part most likely to need updating over time. If scrapes
start returning zero posts, that file is the first place to check. An optional Playwright
`storageState` (cookies) at `THREADS_STORAGE_STATE_PATH` lets scraping run as a logged-in session,
which surfaces more results than logged-out search.

## License

MIT — see [LICENSE](LICENSE).
