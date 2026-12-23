import { requireIdentity } from "../../cursor/identity.js";
import { ownerKey } from "./chat";

type Viewer = {
  sub: string;
  stage?: string;
  kind?: string;
};

export async function requireViewer(request: Request): Promise<
  | { ok: true; owner: string }
  | { ok: false; response: Response }
> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) {
    return { ok: false, response: identity };
  }
  const viewer = identity as Viewer;
  if (!viewer.sub) {
    return {
      ok: false,
      response: Response.json({ error: "unauthorized" }, { status: 401 }),
    };
  }
  return { ok: true, owner: ownerKey(viewer.stage, viewer.sub) };
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}
