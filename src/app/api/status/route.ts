import { BOTS } from "@/lib/bots";
import { modelReady } from "@/lib/model";
import { json, requireViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (!viewer.ok) return viewer.response;
  return json({
    modelReady: modelReady(),
    bots: BOTS.map(({ id, name, role, color, ink, blurb }) => ({
      id,
      name,
      role,
      color,
      ink,
      blurb,
    })),
  });
}
