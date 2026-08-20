import { Worker } from "bullmq";
import { env, QUEUE_NAMES } from "../config/index.js";
import { childLogger } from "../logger.js";
import { closeBrowser, scrapeKeyword } from "../providers/threads.provider.js";
import { enqueueScoreJob } from "../queues/score.queue.js";
import { createRedisConnection } from "../redis.js";
import type { ScrapeJobData } from "../types/index.js";

const log = childLogger("scraper-worker");

const connection = createRedisConnection();

export const scraperWorker = new Worker<ScrapeJobData>(
  QUEUE_NAMES.SCRAPE,
  async (job) => {
    const { keyword } = job.data;
    log.info({ keyword, jobId: job.id }, "scraping keyword");

    const posts = await scrapeKeyword(keyword);
    log.info({ keyword, count: posts.length }, "scrape complete, enqueuing for scoring");

    for (const post of posts) {
      await enqueueScoreJob({ post });
    }

    return { scraped: posts.length };
  },
  { connection, concurrency: env.SCRAPE_CONCURRENCY },
);

scraperWorker.on("failed", (job, err) => {
  log.error({ jobId: job?.id, err }, "scrape job failed");
});

async function shutdown() {
  log.info("shutting down scraper worker");
  await scraperWorker.close();
  await closeBrowser();
  connection.disconnect();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
