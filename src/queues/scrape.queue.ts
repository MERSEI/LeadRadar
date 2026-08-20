import { Queue } from "bullmq";
import { env, QUEUE_NAMES } from "../config/index.js";
import { createRedisConnection } from "../redis.js";
import type { ScrapeJobData } from "../types/index.js";

export const scrapeQueueConnection = createRedisConnection();

export const scrapeQueue = new Queue<ScrapeJobData>(QUEUE_NAMES.SCRAPE, {
  connection: scrapeQueueConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5_000 },
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 500 },
  },
});

export async function scheduleScrapeJobs(keywords: string[]): Promise<void> {
  await scrapeQueue.addBulk(
    keywords.map((keyword) => ({
      name: "scrape-keyword",
      data: { keyword },
      opts: {
        repeat: { every: env.SCRAPE_INTERVAL_MINUTES * 60_000 },
        jobId: `scrape:${keyword}`,
      },
    })),
  );
}
