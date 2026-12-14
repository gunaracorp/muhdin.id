import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/ratelimit";
import { verifyTripOperatorPass } from "@/lib/trip-ops";

/**
 * SMART IDENTITY PHASE 9 — verifikasi pass operator di lapangan (publik,
 * rate-limited 30/menit/IP). POST {token} → keputusan teraudit (PassScan).
 */
export async function POST(req: NextRequest) {
  if (!rateLimit(req, "trip-verify", 30, 60_000)) {
    return fail("Terlalu banyak percobaan. Coba lagi beberapa saat.", 429);
  }
  try {
    const body = (await req.json()) as { token?: string; by?: string };
    if (!body.token || typeof body.token !== "string") return fail("token wajib diisi");
    const decision = await verifyTripOperatorPass(db, body.token, { by: body.by?.trim() || "field-verify" });
    return ok(decision);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Verifikasi gagal", 500);
  }
}
