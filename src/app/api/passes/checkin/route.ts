import { NextRequest } from "next/server";
import { fail } from "@/lib/api-helpers";
import { ok } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/ratelimit";
import { checkinEventPass } from "@/lib/trip-ops";
import { captureError } from "@/lib/monitor";
import { db } from "@/lib/db";

/**
 * SMART IDENTITY PHASE 9 — gerbang check-in publik (petugas scan QR).
 * POST {token, gate?, eventId?} → keputusan 200 + result (OK | DUPLICATE |
 * EXPIRED | SUSPENDED | REVOKED | NOT_FOUND | WRONG_EVENT). Setiap percobaan
 * tercatat append-only di PassScan (audit-friendly). Token mentah tidak
 * pernah disimpan. Rate limit per IP 30/menit.
 */
export async function POST(req: NextRequest) {
  if (!rateLimit(req, "pass-checkin", 30, 60_000)) {
    return fail("Terlalu banyak percobaan. Coba lagi beberapa saat.", 429);
  }
  try {
    const body = (await req.json()) as { token?: string; gate?: string; eventId?: string; by?: string };
    if (!body.token || typeof body.token !== "string") return fail("token wajib diisi");
    const decision = await checkinEventPass(db, body.token, {
      gate: body.gate?.trim() || "GATE-A",
      by: body.by?.trim() || "gate-web",
      eventId: body.eventId || undefined,
    });
    return ok(decision);
  } catch (e) {
    captureError("pass.checkin", e, { path: req.url });
    return fail(e instanceof Error ? e.message : "Check-in gagal", 500);
  }
}
