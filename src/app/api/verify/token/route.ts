import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ok } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/ratelimit";
import { verifyTokenRaw } from "@/lib/credential/verify-public";
import { captureError } from "@/lib/monitor";

/**
 * SMART IDENTITY PHASE 4 (M5) — API verifikasi token (pasangan halaman publik).
 * GET/POST {token} → 200 field aman; token tak dikenal/dicabut/kedaluwarsa/
 * kartu SUPERSEDED → **404 dengan body seragam** (anti-enumerasi, T-23/T-25);
 * melewati batas → 429. Pemindaian teraudit tanpa menyimpan token mentah.
 */
const UNIFORM_404 = { error: "NOT FOUND", status: "NOT_FOUND" };

async function handle(req: NextRequest, token: string | undefined) {
  if (!rateLimit(req, "verify-token", 30, 60_000)) {
    void logAudit(req, { action: "VERIFY_TOKEN_RATE_LIMITED", entity: "Credential", detail: "API publik" });
    return NextResponse.json({ error: "Terlalu banyak permintaan — coba lagi nanti." }, { status: 429 });
  }
  try {
    const result = await verifyTokenRaw(db, token ?? "");
    void logAudit(req, {
      action: "VERIFY_TOKEN_SCAN",
      entity: "Credential",
      detail: `status=${result.state} (token mentah tidak pernah dicatat)`,
    });
    if (result.state === "NOT_FOUND") {
      // Body & status SERAGAM untuk semua kasus gagal (anti-enumerasi T-23).
      return NextResponse.json(UNIFORM_404, { status: 404 });
    }
    return ok(result);
  } catch (e) {
    // PHASE 10 — error tak terduga juga membalas 404 seragam (tidak menyerakan
    // informasi keberadaan token) dan terekam di monitoring tanpa data sensitif.
    captureError("verify.token", e, { path: req.url });
    return NextResponse.json(UNIFORM_404, { status: 404 });
  }
}

export async function GET(req: NextRequest) {
  return handle(req, new URL(req.url).searchParams.get("token") ?? undefined);
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  return handle(req, typeof (body as { token?: string }).token === "string" ? (body as { token: string }).token : undefined);
}
