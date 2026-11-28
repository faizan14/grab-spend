import { ownerStatus } from "@/lib/owner";

export const dynamic = "force-dynamic";

/** Soft probe: whether this browser can open owner sync controls. */
export async function GET(request: Request) {
  const status = await ownerStatus(request);
  return Response.json(status, {
    headers: { "cache-control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  let body: { ownerSecret?: string } = {};
  try {
    body = (await request.json()) as { ownerSecret?: string };
  } catch {
    // empty
  }
  const { requireOwner } = await import("@/lib/owner");
  const gate = await requireOwner(request, body.ownerSecret);
  if (!gate.ok) return gate.response;
  return Response.json(
    { ok: true, via: gate.via },
    { headers: { "cache-control": "private, no-store" } },
  );
}
