export interface KeywordsConfig {
  /** Niche label, purely for logging/README context — not used in matching logic */
  niche: string;
  /** Terms used to build Threads search queries */
  keywords: string[];
  /** Optional accounts to monitor directly instead of / in addition to keyword search */
  watchAccounts?: string[];
  /** Minimum Gemini relevance score (0-100) required to trigger a Telegram alert */
  scoreThreshold: number;
}

export interface RawPost {
  postId: string;
  authorHandle: string;
  authorName: string | null;
  text: string;
  url: string;
  postedAt: string | null;
  scrapedAt: string;
  sourceKeyword: string;
}

export interface ScoreResult {
  score: number;
  reasoning: string;
  cached: boolean;
}

export interface ScoredLead extends RawPost {
  score: number;
  reasoning: string;
}

export interface ScrapeJobData {
  keyword: string;
}

export interface ScoreJobData {
  post: RawPost;
}
