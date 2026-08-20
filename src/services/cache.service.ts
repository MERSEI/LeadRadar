import { createHash } from "node:crypto";
import type { Redis } from "ioredis";
import { env } from "../config/index.js";
import { childLogger } from "../logger.js";
import { createRedisConnection } from "../redis.js";
import type { ScoreResult } from "../types/index.js";

const log = childLogger("cache");

const CACHE_KEY_PREFIX = "leadradar:score-cache:";

export class CacheService {
  private readonly redis: Redis;

  constructor(redis: Redis = createRedisConnection()) {
    this.redis = redis;
  }

  static keyFor(postText: string): string {
    const hash = createHash("sha256").update(postText.trim().toLowerCase()).digest("hex");
    return `${CACHE_KEY_PREFIX}${hash}`;
  }

  async get(postText: string): Promise<Omit<ScoreResult, "cached"> | null> {
    const key = CacheService.keyFor(postText);
    const raw = await this.redis.get(key);
    if (!raw) return null;

    try {
      return JSON.parse(raw) as Omit<ScoreResult, "cached">;
    } catch {
      log.warn({ key }, "failed to parse cached score, treating as miss");
      return null;
    }
  }

  async set(postText: string, result: Omit<ScoreResult, "cached">): Promise<void> {
    const key = CacheService.keyFor(postText);
    await this.redis.set(key, JSON.stringify(result), "EX", env.CACHE_TTL_SECONDS);
  }

  async disconnect(): Promise<void> {
    this.redis.disconnect();
  }
}
