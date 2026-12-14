import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import {
  collectReminders,
  summarizeForNotification,
  TIER_LABEL,
  type TierKey,
} from "@/lib/compliance-reminders";

/**
 * SMART IDENTITY PHASE 7 — Compliance Intelligence: pengingat berjenjang
 * (ROADMAP fase 7: reminder 90/60/30/14/7/hari + lewat; guardrail: pengingat
 * hanya untuk dokumen BERTANGGAL — dokumen tanpa tanggal dilaporkan, bukan
 * diperingatkan).
 *
 * GET  /api/compliance/reminders → agregat tier + daftar dokumen perlu perhatian
 *      + ringkasan per perusahaan (terburuk dulu).
 * POST /api/compliance/reminders → kirim pengingat:
 *      { action: "send",  companyId }  — manual satu perusahaan (rate limit 20/jam);
 *      { action: "sweep" }             — semua perusahaan perlu perhatian, idempoten
 *                                        (maks 1 pengingat/24 jam per tier terburuk yang
 *                                        sama) — siap dipasang sebagai cron Vercel.
 * Pengingat dicatat sebagai AuditLog COMPLIANCE_REMINDER (tanpa tabel baru).
 */

const ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"];

export async function GET(req: NextRequest) {
  const denied = await guardRole(ROLES);
  if (denied) return denied;
  try {
    const report = await collectReminders(db);
    void logAudit(req, {
      action: "COMPLIANCE_REMINDERS_VIEW",
      entity: "RegistryDoc",
      detail: `pengingat berjenjang: ${report.items.length} dokumen perlu perhatian, ${report.noDateDocs} tanpa tanggal (tidak diperingatkan)`,
    });
    return ok(report);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal menghitung pengingat.", 500);
  }
}

export async function POST(req: NextRequest) {
  const denied = await guardRole(ROLES);
  if (denied) return denied;
  if (!rateLimit(req, "compliance-reminder", 20, 3_600_000)) {
    return fail("Terlalu banyak pengiriman pengingat — coba lagi nanti.", 429);
  }
  try {
    const user = await requireAdmin();
    const body = (await req.json().catch(() => ({}))) as { action?: string; companyId?: string };
    const action = String(body.action || "send");
    const report = await collectReminders(db);

    if (action === "sweep") {
      // Idempoten: perusahaan yang tier terburuknya sama dengan pengingat
      // terakhir (< 24 jam) dilewati.
      const targets = report.companies;
      let sent = 0;
      let skipped = 0;
      for (const c of targets) {
        const last = await db.auditLog.findFirst({
          where: { entity: "RegistryCompany", action: "COMPLIANCE_REMINDER", entityId: c.companyId },
          orderBy: { createdAt: "desc" },
        });
        if (last) {
          const fresh = Date.now() - last.createdAt.getTime() < 86_400_000;
          let lastTier: TierKey | null = null;
          try {
            lastTier = (JSON.parse(last.detail ?? "{}") as { worstTier?: TierKey }).worstTier ?? null;
          } catch { /* detail lama tanpa JSON — anggap beda tier */ }
          if (fresh && lastTier === c.worstTier) { skipped += 1; continue; }
        }
        const s = summarizeForNotification(report, c.companyId);
        void logAudit(req, {
          action: "COMPLIANCE_REMINDER",
          entity: "RegistryCompany",
          entityId: c.companyId,
          detail: JSON.stringify({ worstTier: c.worstTier, count: c.count, via: "sweep", by: user?.name ?? "sistem", docs: s.docs }),
        });
        sent += 1;
      }
      return ok({ sent, skipped, message: `Pengingat harian: ${sent} perusahaan, ${skipped} dilewati (sudah diingatkan <24 jam untuk tier yang sama).` });
    }

    // action === "send" — manual satu perusahaan.
    const company = report.companies.find((c) => c.companyId === body.companyId);
    if (!company) {
      const anyDocs = body.companyId ? await db.registryDoc.count({ where: { companyId: body.companyId } }) : 0;
      return fail(
        anyDocs
          ? "Tidak ada dokumen bertanggal yang perlu diperingatkan (guardrail: pengingat hanya untuk dokumen bertanggal)."
          : "Perusahaan tidak ditemukan / tidak memiliki dokumen perlu perhatian.",
        404
      );
    }
    const s = summarizeForNotification(report, company.companyId);
    void logAudit(req, {
      action: "COMPLIANCE_REMINDER",
      entity: "RegistryCompany",
      entityId: company.companyId,
      detail: JSON.stringify({ worstTier: company.worstTier, count: company.count, via: "manual", by: user?.name ?? "-", docs: s.docs }),
    });
    return ok({
      sent: true,
      company: company.companyName,
      worstTier: company.worstTier,
      worstLabel: TIER_LABEL[company.worstTier],
      count: company.count,
      message: `Pengingat ${company.companyName} tercatat — ${company.count} dokumen perlu perhatian (terburuk: ${TIER_LABEL[company.worstTier]}).`,
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal mengirim pengingat.", 500);
  }
}
