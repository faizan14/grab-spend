import { DATA_OWNER, requireOwner } from "@/lib/owner";
import { importNovemberPdfSeed } from "@/lib/transactions";

export const dynamic = "force-dynamic";

/** Owner-only: (re)import November PDF seed into the DB. */
export async function POST(request: Request) {
  let body: { ownerSecret?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // empty ok
  }
  const gate = await requireOwner(request, body.ownerSecret);
  if (!gate.ok) return gate.response;

  const n = await importNovemberPdfSeed(DATA_OWNER);
  return Response.json(
    { ok: true, imported: n, source: "pdf", month: "2026-11" },
    { headers: { "cache-control": "private, no-store" } },
  );
}
