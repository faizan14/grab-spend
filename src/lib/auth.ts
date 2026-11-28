import { requireIdentity } from "../../cursor/identity";

export async function requireViewer(request: Request) {
  return requireIdentity(request);
}

export function isIdentityResponse(
  value: unknown,
): value is Response {
  return value instanceof Response;
}
