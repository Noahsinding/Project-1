type ChatTurn = { role: "system" | "user" | "assistant"; content: string };

function trimKey(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export function modelReady(): boolean {
  return trimKey("XAI_API_KEY") !== "" || trimKey("OPENAI_API_KEY") !== "";
}

function provider(): { url: string; key: string; model: string } | null {
  const xai = trimKey("XAI_API_KEY");
  if (xai !== "") {
    return {
      url: "https://api.x.ai/v1/chat/completions",
      key: xai,
      model: process.env.XAI_MODEL?.trim() || "grok-4.20-non-reasoning",
    };
  }
  const openai = trimKey("OPENAI_API_KEY");
  if (openai !== "") {
    return {
      url: "https://api.openai.com/v1/chat/completions",
      key: openai,
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    };
  }
  return null;
}

export async function complete(messages: ChatTurn[]): Promise<string> {
  const chosen = provider();
  if (!chosen) {
    throw new Error("model_unconfigured");
  }
  const response = await fetch(chosen.url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${chosen.key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: chosen.model,
      messages,
      temperature: 0.8,
      max_tokens: 280,
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    throw new Error(`model_http_${response.status}`);
  }
  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = data.choices?.[0]?.message?.content?.trim() ?? "";
  if (text === "") {
    throw new Error("model_empty");
  }
  return text.slice(0, 4000);
}
