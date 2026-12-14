import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { collectReminders, TIER_LABEL, TIER_ORDER, type TierKey } from "@/lib/compliance-reminders";
import { auditCompany, gradeOf, riskOf } from "@/lib/compliance-engine";

/**
 * SMART IDENTITY PHASE 7 — Ekspor LAPORAN kepatuhan CSV (ROADMAP fase 7:
 * "laporan"). GET /api/compliance/export → satu baris per perusahaan: skor/
 * grade/risk live (engine Pindai Izin 360°), jumlah dokumen per tier pengingat
 * (LEWAT…≤90), dan dokumen tanpa tanggal (dilaporkan eksplisit — GUARDRAIL:
 * tidak diperingatkan). Dipisah dari /report (dossier JSON publik v12.1 yang
 * sudah ada). BOM UTF-8 agar Excel membaca benar.
 */

const ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"];

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: NextRequest) {
  const denied = await guardRole(ROLES);
  if (denied) return denied;
  try {
    const user = await requireAdmin();
    const report = await collectReminders(db);
    const companies = await db.registryCompany.findMany({ orderBy: { name: "asc" } });

    const lines: string[] = [];
    lines.push(`Laporan Kepatuhan MUHDIN — ${new Date().toISOString().slice(0, 10)}`);
    lines.push(`Perusahaan;${companies.length};Dokumen bertanggal;${report.totalDocs};Tanpa tanggal (tidak diperingatkan);${report.noDateDocs}`);
    lines.push(`Ringkasan tier;${TIER_ORDER.map((t) => `${TIER_LABEL[t]}=${report.byTier[t]}`).join(";")}`);
    lines.push("");
    lines.push(
      ["NIB", "Nama", "Kota", "Skor", "Grade", "Risk", "Dokumen bertanggal", ...TIER_ORDER.map((t) => TIER_LABEL[t]), "Tanpa tanggal", "Perlu perhatian"].join(";")
    );

    for (const c of companies) {
      const docs = await db.registryDoc.findMany({ where: { companyId: c.id } });
      const result = auditCompany(
        { nib: c.nib, name: c.name, legalEntity: c.legalEntity, city: c.city, province: c.province, note: c.note },
        docs.map((d) => ({ requirementKey: d.requirementKey, docNo: d.docNo, issuedBy: d.issuedBy, validUntil: d.validUntil }))
      );
      const grade = gradeOf(result.scan.score);
      const risk = riskOf(result.scan);
      const byTier: Record<TierKey, number> = { LEWAT: 0, D7: 0, D14: 0, D30: 0, D60: 0, D90: 0, AMAN: 0 };
      let noDate = 0;
      for (const d of docs) {
        if (!d.validUntil) { noDate += 1; continue; }
        const days = Math.floor((d.validUntil.getTime() - Date.now()) / 86_400_000);
        if (days < 0) byTier.LEWAT += 1;
        else if (days <= 7) byTier.D7 += 1;
        else if (days <= 14) byTier.D14 += 1;
        else if (days <= 30) byTier.D30 += 1;
        else if (days <= 60) byTier.D60 += 1;
        else if (days <= 90) byTier.D90 += 1;
        else byTier.AMAN += 1;
      }
      const dated = docs.filter((d) => d.validUntil).length;
      const perhatian = report.items.filter((i) => i.companyId === c.id).length;
      lines.push(
        [c.nib, c.name, c.city, result.scan.score, grade, risk, dated, ...TIER_ORDER.map((t) => byTier[t]), noDate, perhatian]
          .map(csvCell)
          .join(";")
      );
    }

    void logAudit(req, {
      action: "COMPLIANCE_REPORT",
      entity: "RegistryDoc",
      detail: `laporan kepatuhan CSV diunduh oleh ${user?.name ?? "-"} (${companies.length} perusahaan)`,
    });

    const csv = "\uFEFF" + lines.join("\n");
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="laporan-kepatuhan-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal membuat laporan.", 500);
  }
}
