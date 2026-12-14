import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { runIdentityBackfill } from "@/lib/identity/backfill";

/**
 * SMART IDENTITY PHASE 1 — Backfill adapter (MIGRATION-PLAN.md M3), idempoten.
 * POST: jalankan pemetaan Member→Company/Membership + Registry→License.
 * Berulang aman; laporan rekonsiliasi selalu dikembalikan (angka nyata,
 * bukan asumsi). Hanya SUPER_ADMIN/ADMIN.
 */
export async function POST(req: NextRequest) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN"]);
  if (denied) return denied;
  try {
    const report = await runIdentityBackfill(db);
    void logAudit(req, {
      action: "IDENTITY_BACKFILL_RUN",
      entity: "Company",
      detail: `company +${report.companiesCreated} (skip ${report.companiesSkipped}), membership +${report.membershipsCreated}, license sync ${report.licensesSynced}, registry match ${report.registryMatched}/${report.registryTotal}`,
    });
    return ok({ report });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal menjalankan backfill.", 500);
  }
}
