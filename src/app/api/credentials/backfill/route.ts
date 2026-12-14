import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { runCredentialBackfill } from "@/lib/credential/backfill";

/**
 * SMART IDENTITY PHASE 2 — Backfill kartu lama (M4), idempoten.
 * Setiap MemberCard → 1 Credential bayangan (cardNo KTA-… dipertahankan,
 * status ikut lama, event ISSUED berisi issuedAt lama). MemberCard tetap
 * sumber poin/tier (dual-run). Laporan rekonsiliasi selalu dikembalikan.
 * Hanya SUPER_ADMIN/ADMIN.
 */
export async function POST(req: NextRequest) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN"]);
  if (denied) return denied;
  try {
    const report = await runCredentialBackfill(db);
    void logAudit(req, {
      action: "CREDENTIAL_BACKFILL_RUN",
      entity: "Credential",
      entityId: "backfill-m4",
      detail: `bayangan +${report.shadowsCreated} (skip ${report.shadowsSkipped}), kartu ${report.cards}, selisih ${report.reconciliation.selisihShadowVsCard}`,
    });
    return ok({ report });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal menjalankan backfill kartu.", 500);
  }
}
