import { DATA_OWNER, requireOwner } from "@/lib/owner";
import { getSettings, setAutoRefresh } from "@/lib/transactions";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const gate = await requireOwner(request);
  if (!gate.ok) {
    // Family: no settings detail
    return Response.json(
      { ownerOnly: true },
      { headers: { "cache-control": "private, no-store" } },
    );
  }
  const settings = await getSettings(DATA_OWNER);
  return Response.json(
    { autoRefresh: settings?.auto_refresh ?? false, ownerOnly: false },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function PATCH(request: Request) {
  let body: { autoRefresh?: boolean; ownerSecret?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const gate = await requireOwner(request, body.ownerSecret);
  if (!gate.ok) return gate.response;

  if (typeof body.autoRefresh !== "boolean") {
    return Response.json({ error: "autoRefresh required" }, { status: 400 });
  }

  await setAutoRefresh(DATA_OWNER, body.autoRefresh);
  return Response.json(
    { ok: true, autoRefresh: body.autoRefresh },
    { headers: { "cache-control": "private, no-store" } },
  );
}
