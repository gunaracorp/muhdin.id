/**
 * SMART IDENTITY PHASE 10 — panel monitoring error (SECURITY-PLAN §6).
 * GET /api/monitor/errors → 100 error terbaru + rekap per-scope 24 jam.
 * Hanya SUPER_ADMIN (guardSuperAdmin — termasuk cek MFA PHASE 10).
 */
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardSuperAdmin } from "@/lib/api-helpers";

export async function GET(req: NextRequest) {
  const guard = await guardSuperAdmin();
  if (guard) return guard;
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [errors, byScope] = await Promise.all([
    db.errorLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, scope: true, message: true, path: true, userId: true, createdAt: true },
    }),
    db.errorLog.groupBy({
      by: ["scope"],
      where: { createdAt: { gte: since24h } },
      _count: { _all: true },
    }),
  ]);
  return ok({
    errors,
    counts24h: byScope.map((r) => ({ scope: r.scope, count: r._count._all })),
  });
}
