import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { checkCompanyAccess } from "@/lib/identity/authority";

/**
 * SMART IDENTITY PHASE 3 — Portal perusahaan (RBAC-MATRIX §2.2/§2.3).
 * GET /api/portal/companies/[id]/overview
 * Profil + person & penugasan + izin + keanggotaan + kartu, SATU respons.
 *
 * Isolasi server-side (tak bisa dilumpuhkan dari UI):
 *  - peran internal → melihat semua perusahaan (teraudit);
 *  - COMPANY_STAFF → HANYA perusahaan dengan penugasan AKTIF (T-19: perusahaan
 *    lain → 403 + teraudit); penugasan ENDED → 403 SEKETIKA (T-02k).
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER", "COMPANY_STAFF"]);
  if (denied) return denied;
  const { id } = await ctx.params;
  const user = await requireAdmin();
  try {
    const access = await checkCompanyAccess(db, user, id);
    if (!access.allowed) {
      void logAudit(req, {
        action: "PORTAL_ACCESS_DENIED",
        entity: "Company",
        entityId: id,
        detail: `peran=${user?.role ?? "-"} — ${access.reason ?? "tanpa kewenangan"}`,
      });
      return fail(access.reason ?? "Tidak diizinkan.", 403);
    }

    const [company, persons, licenses, memberships, credentials] = await Promise.all([
      db.company.findUnique({ where: { id } }),
      db.companyPerson.findMany({
        where: { companyId: id },
        orderBy: { createdAt: "desc" },
        include: { person: { select: { id: true, fullName: true, email: true, status: true } } },
      }),
      db.companyLicense.findMany({ where: { companyId: id }, orderBy: { createdAt: "desc" } }),
      db.membership.findMany({ where: { companyId: id }, orderBy: { createdAt: "desc" } }),
      db.credential.findMany({
        where: { companyId: id },
        orderBy: { createdAt: "desc" },
        include: { membership: { select: { category: true } } },
      }),
    ]);
    if (!company) return fail("Perusahaan tidak ditemukan.", 404);

    void logAudit(req, {
      action: "PORTAL_VIEWED",
      entity: "Company",
      entityId: company.slug,
      detail: `peran=${user?.role ?? "-"} — profil+${persons.length} person+${licenses.length} izin+${memberships.length} keanggotaan+${credentials.length} kartu`,
    });

    return ok({ company, persons, licenses, memberships, credentials });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat portal.", 500);
  }
}
