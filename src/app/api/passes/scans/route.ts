import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";

/**
 * SMART IDENTITY PHASE 9 — log pemindaian pass (append-only, audit view).
 * GET admin: ?passKind=&passId=&passCode=&result=&take= — urut terbaru.
 */
export async function GET(req: NextRequest) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "CARD_ISSUER"]);
  if (denied) return denied;
  try {
    const sp = new URL(req.url).searchParams;
    const passKind = sp.get("passKind") ?? undefined;
    const passId = sp.get("passId") ?? undefined;
    const passCode = sp.get("passCode") ?? undefined;
    const result = sp.get("result") ?? undefined;
    const take = Math.min(parseInt(sp.get("take") ?? "50", 10) || 50, 200);
    const rows = await db.passScan.findMany({
      where: {
        ...(passKind ? { passKind } : {}),
        ...(passId ? { passId } : {}),
        ...(passCode ? { passCode } : {}),
        ...(result ? { result } : {}),
      },
      orderBy: { at: "desc" },
      take,
    });
    return ok({ total: rows.length, rows });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat log scan", 500);
  }
}
