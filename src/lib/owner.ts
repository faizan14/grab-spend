import { getIdentity } from "../../cursor/identity";

/** Single-tenant data key for transactions (viewable by family). */
export const DATA_OWNER =
  process.env.GRAB_SPEND_OWNER?.trim() || "personal";

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i += 1) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

export type OwnerGate =
  | { ok: true; via: "identity" | "secret" | "dev" }
  | { ok: false; response: Response };

/**
 * Owner-only gate for sync / token actions.
 * - If Cursor identity verifies and matches OWNER_EMAIL or OWNER_SUB → allow.
 * - Else if OWNER_SYNC_SECRET matches x-owner-secret / body → allow (public app).
 * - Locally (no CURSOR_APP_ID), simulated identity counts as owner for demo.
 */
export async function requireOwner(
  request: Request,
  bodySecret?: string | null,
): Promise<OwnerGate> {
  const identity = await getIdentity(request);

  if (identity.verified) {
    const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
    const ownerSub = process.env.OWNER_SUB?.trim();
    const email = (identity.email || "").toLowerCase();

    if ("simulated" in identity && identity.simulated) {
      return { ok: true, via: "dev" };
    }
    if (ownerSub && identity.sub === ownerSub) {
      return { ok: true, via: "identity" };
    }
    if (ownerEmail && email && email === ownerEmail) {
      return { ok: true, via: "identity" };
    }
    // No OWNER_* configured: any verified Cursor identity (private/team deploy).
    if (!ownerEmail && !ownerSub) {
      return { ok: true, via: "identity" };
    }
  }

  const expected =
    process.env.OWNER_SYNC_SECRET?.trim() ||
    process.env.HELPER_SECRET?.trim() ||
    "";
  const headerSecret =
    request.headers.get("x-owner-secret")?.trim() ||
    request.headers.get("x-helper-secret")?.trim() ||
    "";
  const provided = headerSecret || (bodySecret?.trim() ?? "");

  if (expected && provided && timingSafeEqual(provided, expected)) {
    return { ok: true, via: "secret" };
  }

  if (!expected && identity.verified) {
    // Verified but OWNER_EMAIL/SUB mismatch
    return {
      ok: false,
      response: Response.json(
        { error: "Forbidden — owner only." },
        { status: 403, headers: { "cache-control": "private, no-store" } },
      ),
    };
  }

  return {
    ok: false,
    response: Response.json(
      {
        error:
          "Owner only. Sign in as the owner, or send x-owner-secret matching OWNER_SYNC_SECRET.",
      },
      { status: 401, headers: { "cache-control": "private, no-store" } },
    ),
  };
}

export async function ownerStatus(request: Request): Promise<{
  isOwner: boolean;
  identityAvailable: boolean;
  secretConfigured: boolean;
}> {
  const identity = await getIdentity(request);
  const secretConfigured = Boolean(
    process.env.OWNER_SYNC_SECRET?.trim() ||
      process.env.HELPER_SECRET?.trim(),
  );
  const gate = await requireOwner(request);
  return {
    isOwner: gate.ok,
    identityAvailable: identity.verified,
    secretConfigured,
  };
}
