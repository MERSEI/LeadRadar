# Backlog

## Done

- Core architecture: scrape queue → scraper worker → score queue → scorer worker → Telegram
- BullMQ queues for scraping and scoring, with independent retry/backoff policies
- Redis-backed score cache (`sha256(postText)` key, 24h TTL)
- Playwright headless scraper for Threads search results
- Gemini relevance scoring service, niche-driven via `keywords.json`
- Telegram lead notifier (grammy)
- Dockerfile on Playwright's base image, ready for Railway

## In Progress

- First production run — deploy to Railway with a real niche config and watch it for a few days
- Collecting baseline metrics: posts scraped/day, cache hit rate, Gemini spend, lead yield vs. threshold

## Planned

- **Webhook support instead of polling** — Threads has no official webhook API, but investigate
  replacing the fixed `SCRAPE_INTERVAL_MINUTES` polling loop with a smarter trigger (e.g. RSS-like
  change detection) to cut redundant scrapes
- **Prometheus/Grafana metrics** — expose queue depth, job duration, cache hit rate, and Gemini
  cost as Prometheus metrics instead of only pino logs
- **Multi-platform support** — generalize `threads.provider.ts` into a provider interface so
  X/Twitter, Reddit, or LinkedIn can plug in alongside Threads
- **A/B testing LLM prompts** — run two scoring prompt variants concurrently and compare lead
  quality/precision before committing to one
- **Auto-scaling workers** — scale `SCORE_CONCURRENCY` (and scraper replica count) based on queue
  depth instead of a fixed value in `.env`
