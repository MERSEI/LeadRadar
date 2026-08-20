import { Queue } from "bullmq";
import { QUEUE_NAMES } from "../config/index.js";
import { createRedisConnection } from "../redis.js";
import type { ScoreJobData } from "../types/index.js";

export const scoreQueueConnection = createRedisConnection();

export const scoreQueue = new Queue<ScoreJobData>(QUEUE_NAMES.SCORE, {
  connection: scoreQueueConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 3_000 },
    removeOnComplete: { count: 500 },
    removeOnFail: { count: 1000 },
  },
});

export async function enqueueScoreJob(data: ScoreJobData): Promise<void> {
  await scoreQueue.add("score-post", data, {
    jobId: `score:${data.post.postId}`,
  });
}
