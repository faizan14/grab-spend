import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { GrabBooking } from "./types";
import { sampleBookings } from "./mock";

/** November 2026 Grab member statement (PDF import) — preferred demo seed. */
export async function novemberSeedBookings(): Promise<GrabBooking[]> {
  try {
    const path = join(process.cwd(), "data", "november-2026.json");
    const raw = await readFile(path, "utf8");
    const rows = JSON.parse(raw) as GrabBooking[];
    if (Array.isArray(rows) && rows.length > 0) return rows;
  } catch {
    // fall through
  }
  return sampleBookings();
}
