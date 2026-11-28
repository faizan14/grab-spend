import { requireOwner } from "@/lib/owner";

export const dynamic = "force-dynamic";

/**
 * Tokens are never stored. This endpoint only confirms owner access
 * and whether GRAB_TOKEN env is available for sync-without-paste.
 */
export async function GET(request: Request) {
  const gate = await requireOwner(request);
  if (!gate.ok) {
    return Response.json(
      {
        ownerOnly: true,
        message: "Token sync is owner-only. Family members view the dashboard only.",
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  }

  return Response.json(
    {
      ownerOnly: false,
      via: gate.via,
      storesToken: false,
      envTokenConfigured: Boolean(process.env.GRAB_TOKEN?.trim()),
      hint: "Paste a Bearer only when syncing — it is used for that request and not saved.",
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
