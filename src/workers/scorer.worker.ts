import { Worker } from "bullmq";
import { env, keywordsConfig, QUEUE_NAMES } from "../config/index.js";
import { childLogger } from "../logger.js";
import { createRedisConnection } from "../redis.js";
import { CacheService } from "../services/cache.service.js";
import { scorePostRelevance } from "../services/gemini.service.js";
import { notifyLead } from "../services/telegram.service.js";
import type { ScoreJobData, ScoreResult } from "../types/index.js";

const log = childLogger("scorer-worker");

const connection = createRedisConnection();
const cache = new CacheService();

async function getScore(postText: string): Promise<ScoreResult> {
  const cached = await cache.get(postText);
  if (cached) {
    return { ...cached, cached: true };
  }

  const result = await scorePostRelevance(postText);
  await cache.set(postText, result);
  return { ...result, cached: false };
}

export const scorerWorker = new Worker<ScoreJobData>(
  QUEUE_NAMES.SCORE,
  async (job) => {
    const { post } = job.data;
    const { score, reasoning, cached } = await getScore(post.text);

    log.info({ postId: post.postId, score, cached }, "post scored");

    if (score >= keywordsConfig.scoreThreshold) {
      await notifyLead({ ...post, score, reasoning });
      log.info({ postId: post.postId, score }, "lead notified via Telegram");
    }

    return { score, cached };
  },
  { connection, concurrency: env.SCORE_CONCURRENCY },
);

scorerWorker.on("failed", (job, err) => {
  log.error({ jobId: job?.id, err }, "score job failed");
});

async function shutdown() {
  log.info("shutting down scorer worker");
  await scorerWorker.close();
  await cache.disconnect();
  connection.disconnect();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
