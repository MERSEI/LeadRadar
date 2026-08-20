import { existsSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import { env } from "../config/index.js";
import { childLogger } from "../logger.js";
import type { RawPost } from "../types/index.js";

const log = childLogger("threads-provider");

const THREADS_SEARCH_URL = "https://www.threads.net/search";
const POST_LIST_TIMEOUT_MS = 15_000;

let browser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browser) {
    browser = await chromium.launch({ headless: true });
  }
  return browser;
}

async function newPage(): Promise<Page> {
  const b = await getBrowser();
  const contextOptions = existsSync(env.THREADS_STORAGE_STATE_PATH)
    ? { storageState: env.THREADS_STORAGE_STATE_PATH }
    : {};

  const context = await b.newContext({
    ...contextOptions,
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  });

  return context.newPage();
}

/**
 * Scrapes Threads search results for a keyword. DOM selectors below are the load-bearing
 * part of this file and will drift as Threads ships frontend changes — they're the first
 * place to check if scraping silently returns zero posts.
 */
export async function scrapeKeyword(keyword: string): Promise<RawPost[]> {
  const page = await newPage();
  const scrapedAt = new Date().toISOString();

  try {
    const url = `${THREADS_SEARCH_URL}?q=${encodeURIComponent(keyword)}`;
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-pressable-container="true"]', { timeout: POST_LIST_TIMEOUT_MS }).catch(() => {
      log.warn({ keyword }, "no post containers appeared within timeout");
    });

    const posts = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('[data-pressable-container="true"]'));

      return nodes.map((node) => {
        const link = node.querySelector<HTMLAnchorElement>('a[href*="/post/"]');
        const handleLink = node.querySelector<HTMLAnchorElement>('a[href^="/@"]');
        const textEl = node.querySelector('[data-testid="post-text"], span[dir="auto"]');
        const timeEl = node.querySelector("time");

        return {
          href: link?.getAttribute("href") ?? null,
          handle: handleLink?.getAttribute("href")?.replace(/^\/@/, "").replace(/\/$/, "") ?? null,
          authorName: handleLink?.textContent?.trim() ?? null,
          text: textEl?.textContent?.trim() ?? "",
          postedAt: timeEl?.getAttribute("datetime") ?? null,
        };
      });
    });

    return posts
      .filter((p) => p.href && p.handle && p.text.length > 0)
      .map((p) => ({
        postId: p.href as string,
        authorHandle: p.handle as string,
        authorName: p.authorName,
        text: p.text,
        url: new URL(p.href as string, "https://www.threads.net").toString(),
        postedAt: p.postedAt,
        scrapedAt,
        sourceKeyword: keyword,
      }));
  } catch (err) {
    log.error({ err, keyword }, "failed to scrape keyword");
    return [];
  } finally {
    await page.context().close();
  }
}

export async function closeBrowser(): Promise<void> {
  if (browser) {
    await browser.close();
    browser = null;
  }
}
