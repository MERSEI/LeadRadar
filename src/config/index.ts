import { readFileSync } from "node:fs";
import { z } from "zod";
import type { KeywordsConfig } from "../types/index.js";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.string().default("info"),

  REDIS_URL: z.string().url(),

  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required"),
  GEMINI_MODEL: z.string().default("gemini-1.5-flash"),

  TELEGRAM_BOT_TOKEN: z.string().min(1, "TELEGRAM_BOT_TOKEN is required"),
  TELEGRAM_CHAT_ID: z.string().min(1, "TELEGRAM_CHAT_ID is required"),

  KEYWORDS_CONFIG_PATH: z.string().default("./keywords.example.json"),

  CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(60 * 60 * 24),
  SCRAPE_INTERVAL_MINUTES: z.coerce.number().int().positive().default(15),
  SCRAPE_CONCURRENCY: z.coerce.number().int().positive().default(1),
  SCORE_CONCURRENCY: z.coerce.number().int().positive().default(3),

  THREADS_STORAGE_STATE_PATH: z.string().default("./data/storage-state.json"),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

function loadKeywordsConfig(path: string): KeywordsConfig {
  const raw = readFileSync(path, "utf-8");
  const parsed = JSON.parse(raw) as unknown;

  const schema = z.object({
    niche: z.string(),
    keywords: z.array(z.string()).min(1, "keywords must contain at least one term"),
    watchAccounts: z.array(z.string()).optional(),
    scoreThreshold: z.number().min(0).max(100),
  });

  return schema.parse(parsed);
}

export const env = loadEnv();
export const keywordsConfig = loadKeywordsConfig(env.KEYWORDS_CONFIG_PATH);

export const QUEUE_NAMES = {
  SCRAPE: "leadradar-scrape",
  SCORE: "leadradar-score",
} as const;
