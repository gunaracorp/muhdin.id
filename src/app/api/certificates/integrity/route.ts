import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { guardRole, ok, fail } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { scanCertificateIntegrity } from "@/lib/benefit-network";

/**
 * SMART IDENTITY PHASE 8 — Verifikasi Academy↔Certificate: pindai integritas
 * seluruh sertifikat vs jejak Academy (ROADMAP fase 8). GET admin/verifikator.
 * Anomali terdeteksi: sertifikat TANPA jejak enrollment (indikasi tidak sah),
 * enrollment belum COMPLETED, skor di bawah ambang lulus kursus, atau skor
 * sertifikat ≠ skor enrollment. Read-only + teraudit — tidak mengubah data.
 */
const ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"];

export async function GET(req: NextRequest) {
  const denied = await guardRole(ROLES);
  if (denied) return denied;
  try {
    const user = await requireAdmin();
    const result = await scanCertificateIntegrity(db);
    void logAudit(req, {
      action: "CERT_INTEGRITY_SCAN",
      entity: "Certificate",
      detail: `pindai integritas Academy↔Certificate oleh ${user?.name ?? "-"}: ${result.total} sertifikat, ${result.anomalies.length} anomali`,
    });
    return ok(result);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memindai integritas sertifikat.", 500);
  }
}
