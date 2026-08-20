import { GoogleGenerativeAI } from "@google/generative-ai";
import { env, keywordsConfig } from "../config/index.js";
import { childLogger } from "../logger.js";

const log = childLogger("gemini");

const client = new GoogleGenerativeAI(env.GEMINI_API_KEY);
const model = client.getGenerativeModel({ model: env.GEMINI_MODEL });

const SYSTEM_PROMPT = `You score Threads posts for relevance to a specific niche.
Niche: "${keywordsConfig.niche}"
Target keywords/signals: ${keywordsConfig.keywords.join(", ")}

Respond ONLY with a JSON object of the shape {"score": number, "reasoning": string}.
- score: integer 0-100, how likely this post's author is a genuine lead (need, intent, or pain point relevant to the niche)
- reasoning: one short sentence explaining the score
No markdown, no code fences, just the JSON object.`;

interface GeminiScoreResponse {
  score: number;
  reasoning: string;
}

function parseResponse(text: string): GeminiScoreResponse {
  const cleaned = text.trim().replace(/^```json\s*/i, "").replace(/```$/, "");
  const parsed = JSON.parse(cleaned) as unknown;

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof (parsed as GeminiScoreResponse).score !== "number" ||
    typeof (parsed as GeminiScoreResponse).reasoning !== "string"
  ) {
    throw new Error("unexpected Gemini response shape");
  }

  const score = Math.min(100, Math.max(0, Math.round((parsed as GeminiScoreResponse).score)));
  return { score, reasoning: (parsed as GeminiScoreResponse).reasoning };
}

export async function scorePostRelevance(postText: string): Promise<GeminiScoreResponse> {
  const result = await model.generateContent([SYSTEM_PROMPT, `Post:\n"""${postText}"""`]);
  const text = result.response.text();

  try {
    return parseResponse(text);
  } catch (err) {
    log.error({ err, text }, "failed to parse Gemini response, defaulting to score 0");
    return { score: 0, reasoning: "unparseable model response, defaulted to 0" };
  }
}
