import { Bot } from "grammy";
import { env } from "../config/index.js";
import { childLogger } from "../logger.js";
import type { ScoredLead } from "../types/index.js";

const log = childLogger("telegram");

const bot = new Bot(env.TELEGRAM_BOT_TOKEN);

function formatLeadMessage(lead: ScoredLead): string {
  const excerpt = lead.text.length > 300 ? `${lead.text.slice(0, 300)}…` : lead.text;

  return [
    `🎯 <b>New lead</b> (score ${lead.score}/100)`,
    `👤 ${lead.authorName ?? lead.authorHandle} (@${lead.authorHandle})`,
    ``,
    excerpt,
    ``,
    `💡 ${lead.reasoning}`,
    `🔗 ${lead.url}`,
  ].join("\n");
}

export async function notifyLead(lead: ScoredLead): Promise<void> {
  const message = formatLeadMessage(lead);

  try {
    await bot.api.sendMessage(env.TELEGRAM_CHAT_ID, message, {
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    });
  } catch (err) {
    log.error({ err, postId: lead.postId }, "failed to send Telegram notification");
    throw err;
  }
}
