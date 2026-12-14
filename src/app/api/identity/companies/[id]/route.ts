import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

/**
 * SMART IDENTITY PHASE 1 — Detail & pembaruan Company.
 * GET   : profil lengkap (memberships + licenses + hubungan person).
 * PATCH : ubah profil (nama/badan usaha/kota/provinsi/status).
 */
const READ_ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER"];
const WRITE_ROLES = ["SUPER_ADMIN", "ADMIN", "MEMBERSHIP_ADMIN"];

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(READ_ROLES);
  if (denied) return denied;
  const { id } = await ctx.params;
  try {
    const company = await db.company.findUnique({
      where: { id },
      include: {
        memberships: { orderBy: { createdAt: "desc" } },
        licenses: { orderBy: { type: "asc" } },
        persons: {
          include: { person: { select: { id: true, fullName: true, email: true, phone: true, status: true } } },
          orderBy: { createdAt: "desc" },
        },
        legacyMember: { select: { id: true, name: true, type: true, status: true, memberSince: true } },
        registryCompany: { select: { id: true, nib: true, name: true } },
      },
    });
    if (!company) return fail("Perusahaan tidak ditemukan.", 404);
    return ok({ company });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat perusahaan.", 500);
  }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  const { id } = await ctx.params;
  try {
    const body = await req.json();
    const data: Record<string, string> = {};
    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.legalEntity !== undefined) data.legalEntity = String(body.legalEntity);
    if (body.city !== undefined) data.city = String(body.city);
    if (body.province !== undefined) data.province = String(body.province);
    if (body.status !== undefined) {
      const status = String(body.status);
      if (!["ACTIVE", "ARCHIVED"].includes(status)) return fail("Status tidak valid.");
      data.status = status;
    }
    if (!Object.keys(data).length) return fail("Tidak ada perubahan.");

    const company = await db.company.update({ where: { id }, data });
    void logAudit(req, {
      action: "IDENTITY_COMPANY_UPDATED",
      entity: "Company",
      entityId: company.slug,
      detail: Object.keys(data).join(", "),
    });
    return ok({ company });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memperbarui perusahaan.", 500);
  }
}
