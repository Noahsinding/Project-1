type ChatTurn = { role: "system" | "user" | "assistant"; content: string };

type Provider = {
  name: "xai" | "openai";
  url: string;
  key: string;
  model: string;
  body: Record<string, unknown>;
};

function trimKey(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export function modelReady(): boolean {
  return providers().length > 0;
}

export function preferredProvider(): "xai" | "openai" | null {
  return providers()[0]?.name ?? null;
}

function providers(): Provider[] {
  const list: Provider[] = [];
  const xai = trimKey("XAI_API_KEY");
  if (xai !== "") {
    list.push({
      name: "xai",
      url: "https://api.x.ai/v1/chat/completions",
      key: xai,
      model: process.env.XAI_MODEL?.trim() || "grok-4.20-non-reasoning",
      body: { max_tokens: 280, temperature: 0.8 },
    });
  }
  const openai = trimKey("OPENAI_API_KEY");
  if (openai !== "") {
    list.push({
      name: "openai",
      url: "https://api.openai.com/v1/chat/completions",
      key: openai,
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
      body: { max_tokens: 280, temperature: 0.8 },
    });
  }
  return list;
}

function readContent(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part && typeof part.text === "string") {
        return part.text;
      }
      return "";
    })
    .join("")
    .trim();
}

async function completeWith(provider: Provider, messages: ChatTurn[]): Promise<string> {
  const response = await fetch(provider.url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${provider.key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: provider.model,
      messages,
      ...provider.body,
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    throw new Error(`model_http_${response.status}`);
  }
  const data = (await response.json()) as {
    choices?: { message?: { content?: unknown } }[];
  };
  const text = readContent(data.choices?.[0]?.message?.content);
  if (text === "") {
    throw new Error("model_empty");
  }
  return text.slice(0, 4000);
}

export async function complete(messages: ChatTurn[]): Promise<string> {
  const available = providers();
  if (available.length === 0) {
    throw new Error("model_unconfigured");
  }
  let lastError: unknown;
  for (const provider of available) {
    try {
      return await completeWith(provider, messages);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("model_failed");
}
