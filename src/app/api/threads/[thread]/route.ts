import { BOT_IDS } from "@/lib/bots";
import { ensureThread, listMessages } from "@/lib/chat";
import { json, requireViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

function parseThread(thread: string): { kind: "direct" | "group"; botId: string } | null {
  if (thread === "group") return { kind: "group", botId: "" };
  if (BOT_IDS.has(thread)) return { kind: "direct", botId: thread };
  return null;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ thread: string }> },
) {
  const viewer = await requireViewer(request);
  if (!viewer.ok) return viewer.response;
  const { thread } = await context.params;
  const parsed = parseThread(thread);
  if (!parsed) return json({ error: "unknown_thread" }, 404);
  const threadId = await ensureThread(viewer.owner, parsed.kind, parsed.botId);
  const messages = await listMessages(threadId);
  return json({ messages });
}
