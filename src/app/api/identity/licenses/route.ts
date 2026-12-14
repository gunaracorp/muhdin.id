import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole, parseIntOr } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { VERIFY_STATUSES, licenseListWhere } from "@/lib/identity/license";

/**
 * SMART IDENTITY PHASE 1 — LAYER 4b: CompanyLicense (izin/legalitas).
 *
 * SEPARATION OF DUTIES (brief §17, diuji T-20): pemeriksaan izin hanya boleh
 * diubah oleh SUPER_ADMIN/ADMIN/VERIFIKATOR — MEMBERSHIP_ADMIN dan CARD_ISSUER
 * sengaja TIDAK diberi akses tulis di sini (penerbit kartu ≠ pemeriksa izin).
 * Setiap perubahan status tercatat di AuditLog (tidak bisa diam-diam).
 */
const READ_ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER"];
const CHECK_ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"]; // pemeriksa izin saja

export async function GET(req: NextRequest) {
  const denied = await guardRole(READ_ROLES);
  if (denied) return denied;
  const { searchParams } = new URL(req.url);
  const page = parseIntOr(searchParams.get("page"), 1);
  const pageSize = Math.min(parseIntOr(searchParams.get("pageSize"), 20), 100);
  try {
    const where = licenseListWhere({
      companyId: searchParams.get("companyId") || undefined,
      type: searchParams.get("type") || undefined,
      verifyStatus: searchParams.get("verifyStatus") || undefined,
    });
    const [total, rows] = await Promise.all([
      db.companyLicense.count({ where }),
      db.companyLicense.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { company: { select: { id: true, name: true, slug: true } } },
      }),
    ]);
    return ok({ rows, total, page, pageSize });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat izin.", 500);
  }
}

export async function PATCH(req: NextRequest) {
  const denied = await guardRole(CHECK_ROLES);
  if (denied) return denied;
  try {
    const body = await req.json();
    const id = String(body.id || "");
    if (!id) return fail("id wajib diisi.");
    const data: Record<string, unknown> = {};
    if (body.verifyStatus !== undefined) {
      const vs = String(body.verifyStatus);
      if (!(VERIFY_STATUSES as readonly string[]).includes(vs)) {
        return fail(`Status pemeriksaan tidak dikenal. Gunakan: ${VERIFY_STATUSES.join(", ")}`);
      }
      data.verifyStatus = vs;
      data.lastCheckedAt = new Date();
    }
    if (body.number !== undefined) data.number = String(body.number);
    if (body.issuedBy !== undefined) data.issuedBy = String(body.issuedBy);
    if (body.validUntil !== undefined) {
      data.validUntil = body.validUntil ? new Date(String(body.validUntil)) : null;
    }
    if (body.checkedBy !== undefined) data.checkedBy = String(body.checkedBy);
    if (!Object.keys(data).length) return fail("Tidak ada perubahan.");

    const license = await db.companyLicense.update({ where: { id }, data });
    void logAudit(req, {
      action: "IDENTITY_LICENSE_CHECKED",
      entity: "CompanyLicense",
      entityId: `${license.companyId}/${license.type}`,
      detail: `${license.verifyStatus}${body.note ? ` — ${body.note}` : ""}`,
    });
    return ok({ license });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memperbarui izin.", 500);
  }
}
