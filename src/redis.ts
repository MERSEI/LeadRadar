import { Redis } from "ioredis";
import { env } from "./config/index.js";
import { childLogger } from "./logger.js";

const log = childLogger("redis");

/** ioredis connection with retries logged through pino instead of raw stdout dumps */
export function createRedisConnection(): Redis {
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  redis.on("error", (err) => log.warn({ err }, "redis connection error, retrying"));
  return redis;
}
