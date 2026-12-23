import { BOT_IDS } from "@/lib/bots";
import { allowSend, cleanBody, sendToThread } from "@/lib/chat";
import { json, requireViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;


function parseThread(thread: string): { kind: "direct" | "group"; botId: string } | null {
  if (thread === "group") return { kind: "group", botId: "" };
  if (BOT_IDS.has(thread)) return { kind: "direct", botId: thread };
  return null;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ thread: string }> },
) {
  const viewer = await requireViewer(request);
  if (!viewer.ok) return viewer.response;
  if (!allowSend(viewer.owner)) {
    return json({ error: "Too many messages just now. Wait a minute and try again." }, 429);
  }
  const { thread } = await context.params;
  const parsed = parseThread(thread);
  if (!parsed) return json({ error: "unknown_thread" }, 404);

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "Send a short text message." }, 400);
  }
  const body = cleanBody(
    payload && typeof payload === "object" && "body" in payload
      ? (payload as { body: unknown }).body
      : null,
  );
  if (!body) return json({ error: "Send a message between 1 and 2000 characters." }, 400);

  const result = await sendToThread({
    owner: viewer.owner,
    kind: parsed.kind,
    botId: parsed.botId,
    body,
  });
  return json(result);
}
