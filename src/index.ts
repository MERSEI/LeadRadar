import { env, keywordsConfig } from "./config/index.js";
import { childLogger } from "./logger.js";
import { scheduleScrapeJobs } from "./queues/scrape.queue.js";
import "./workers/scraper.worker.js";
import "./workers/scorer.worker.js";

const log = childLogger("main");

async function main() {
  log.info(
    { niche: keywordsConfig.niche, keywords: keywordsConfig.keywords.length, intervalMinutes: env.SCRAPE_INTERVAL_MINUTES },
    "LeadRadar starting",
  );

  const searchTerms = [...keywordsConfig.keywords, ...(keywordsConfig.watchAccounts ?? [])];
  await scheduleScrapeJobs(searchTerms);

  log.info({ terms: searchTerms.length }, "scrape jobs scheduled, workers running");
}

main().catch((err) => {
  log.error({ err }, "fatal error during startup");
  process.exit(1);
});
