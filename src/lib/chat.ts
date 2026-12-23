import { BOTS, botById, type Bot } from "./bots";
import { sql } from "./db";
import { complete, modelReady } from "./model";

export type StoredMessage = {
  id: string;
  author: "user" | "bot";
  botId: string | null;
  body: string;
  createdAt: string;
};

type ThreadRow = { id: string };
type MessageRow = {
  id: string;
  author: "user" | "bot";
  bot_id: string | null;
  body: string;
  created_at: Date | string;
};

const hits = new Map<string, number[]>();

export function ownerKey(stage: string | undefined, sub: string): string {
  const safeStage = stage === "preview" ? "preview" : "production";
  return `${safeStage}:${sub}`;
}

export function allowSend(owner: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const recent = (hits.get(owner) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= 30) {
    hits.set(owner, recent);
    return false;
  }
  recent.push(now);
  hits.set(owner, recent);
  return true;
}

export function cleanBody(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const body = value.replace(/\u0000/g, "").trim();
  if (body.length < 1 || body.length > 2000) return null;
  return body;
}

function asIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toMessage(row: MessageRow): StoredMessage {
  return {
    id: row.id,
    author: row.author,
    botId: row.bot_id,
    body: row.body,
    createdAt: asIso(row.created_at),
  };
}

export async function ensureThread(
  owner: string,
  kind: "direct" | "group",
  botId: string,
): Promise<string> {
  const existing = await sql<ThreadRow>(
    "select id from threads where owner_key = $1 and kind = $2 and bot_id = $3",
    [owner, kind, botId],
  );
  if (existing[0]) return existing[0].id;
  const id = crypto.randomUUID();
  await sql(
    "insert into threads (id, owner_key, kind, bot_id) values ($1, $2, $3, $4) on conflict (owner_key, kind, bot_id) do nothing",
    [id, owner, kind, botId],
  );
  const again = await sql<ThreadRow>(
    "select id from threads where owner_key = $1 and kind = $2 and bot_id = $3",
    [owner, kind, botId],
  );
  if (!again[0]) throw new Error("thread_missing");
  return again[0].id;
}

export async function listMessages(threadId: string): Promise<StoredMessage[]> {
  const rows = await sql<MessageRow>(
    `select id, author, bot_id, body, created_at
     from (
       select id, author, bot_id, body, created_at
       from messages
       where thread_id = $1
       order by created_at desc
       limit 120
     ) recent
     order by created_at asc`,
    [threadId],
  );
  return rows.map(toMessage);
}

async function insertMessage(
  threadId: string,
  author: "user" | "bot",
  botId: string | null,
  body: string,
): Promise<StoredMessage> {
  const id = crypto.randomUUID();
  const rows = await sql<MessageRow>(
    `insert into messages (id, thread_id, author, bot_id, body)
     values ($1, $2, $3, $4, $5)
     returning id, author, bot_id, body, created_at`,
    [id, threadId, author, botId, body],
  );
  return toMessage(rows[0]);
}

function historyForModel(messages: StoredMessage[], self: Bot, group: boolean) {
  const turns: { role: "user" | "assistant"; content: string }[] = [];
  for (const message of messages.slice(-16)) {
    if (message.author === "user") {
      turns.push({ role: "user", content: message.body });
      continue;
    }
    const speaker = message.botId ? botById(message.botId)?.name ?? "Bot" : "Bot";
    if (!group && message.botId === self.id) {
      turns.push({ role: "assistant", content: message.body });
    } else if (group) {
      turns.push({
        role: message.botId === self.id ? "assistant" : "user",
        content: message.botId === self.id ? message.body : `${speaker}: ${message.body}`,
      });
    }
  }
  return turns;
}

async function replyAs(bot: Bot, history: StoredMessage[], group: boolean): Promise<string> {
  const others = BOTS.filter((item) => item.id !== bot.id)
    .map((item) => `${item.name}, the ${item.role.toLowerCase()}`)
    .join("; ");
  const system = group
    ? `${bot.voice} You are in a group chat with the user and these other helpers: ${others}. Reply only as ${bot.name}. Stay in your own voice. Do not repeat what another helper just said. Do not prefix your name. Keep it to one to three sentences.`
    : `${bot.voice} You are in a one-to-one chat. Reply only as ${bot.name}. Do not prefix your name.`;
  return complete([{ role: "system", content: system }, ...historyForModel(history, bot, group)]);
}

export async function sendToThread(options: {
  owner: string;
  kind: "direct" | "group";
  botId: string;
  body: string;
}): Promise<{
  messages: StoredMessage[];
  modelReady: boolean;
  replyError: string | null;
}> {
  const threadId = await ensureThread(options.owner, options.kind, options.botId);
  const userMessage = await insertMessage(threadId, "user", null, options.body);
  const history = await listMessages(threadId);
  if (!modelReady()) {
    return {
      messages: [userMessage],
      modelReady: false,
      replyError:
        "The bots cannot reply because this app cannot see a model API key. Publish Bot Pond so the saved key is available, then send again.",
    };
  }

  const speakers =
    options.kind === "group"
      ? BOTS
      : [botById(options.botId)].filter((bot): bot is Bot => Boolean(bot));
  const replies: StoredMessage[] = [];
  let replyError: string | null = null;

  if (options.kind === "group") {
    const settled = await Promise.all(
      speakers.map(async (bot) => {
        try {
          const text = await replyAs(bot, history, true);
          return { bot, text };
        } catch {
          return { bot, text: null };
        }
      }),
    );
    for (const item of settled) {
      if (!item.text) {
        replyError = "Some replies did not come through. Your message is saved.";
        continue;
      }
      replies.push(await insertMessage(threadId, "bot", item.bot.id, item.text));
    }
    if (replies.length === 0) {
      replyError = "A reply did not come through. Your message is saved. Try again in a moment.";
    }
  } else {
    for (const bot of speakers) {
      try {
        const text = await replyAs(bot, history, false);
        replies.push(await insertMessage(threadId, "bot", bot.id, text));
      } catch {
        replyError = "A reply did not come through. Your message is saved. Try again in a moment.";
      }
    }
  }

  return { messages: [userMessage, ...replies], modelReady: true, replyError };
}
