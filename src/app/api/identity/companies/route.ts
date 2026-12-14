import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole, parseIntOr } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { ensureCompanyFromMember, companySearchWhere, slugifyName } from "@/lib/identity/company";
import { ensureMembershipFromMember } from "@/lib/identity/membership";

/**
 * SMART IDENTITY PHASE 1 — LAYER 1 Company Identity (aditif; data lama utuh).
 * GET  (baca)  : daftar perusahaan baru + jumlah keanggotaan/izin/person.
 * POST (tulis) : {memberId} → adapter idempoten Member→Company+Membership,
 *                atau data manual {name, legalEntity, city, province}.
 *
 * Separation of duties: penulis = SUPER_ADMIN/ADMIN/MEMBERSHIP_ADMIN;
 * pemeriksa izin (VERIFIKATOR) hanya baca di domain keanggotaan.
 */
const READ_ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER"];
const WRITE_ROLES = ["SUPER_ADMIN", "ADMIN", "MEMBERSHIP_ADMIN"];

export async function GET(req: NextRequest) {
  const denied = await guardRole(READ_ROLES);
  if (denied) return denied;
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();
  const page = parseIntOr(searchParams.get("page"), 1);
  const pageSize = Math.min(parseIntOr(searchParams.get("pageSize"), 20), 100);
  try {
    const where = companySearchWhere(q);
    const [total, rows] = await Promise.all([
      db.company.count({ where }),
      db.company.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          _count: { select: { memberships: true, licenses: true, persons: true } },
          legacyMember: { select: { id: true, type: true, status: true } },
        },
      }),
    ]);
    return ok({ rows, total, page, pageSize });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat perusahaan.", 500);
  }
}

export async function POST(req: NextRequest) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  try {
    const body = await req.json();

    // Jalur adapter: dari Member existing (idempoten — jalankan berulang aman).
    if (body.memberId) {
      const member = await db.member.findUnique({
        where: { id: String(body.memberId) },
        include: { card: { select: { id: true } } },
      });
      if (!member) return fail("Member tidak ditemukan.", 404);
      const c = await ensureCompanyFromMember(db, member);
      const m = await ensureMembershipFromMember(db, member);
      void logAudit(req, {
        action: c.created ? "IDENTITY_COMPANY_CREATED" : "IDENTITY_COMPANY_ENSURED",
        entity: "Company",
        entityId: c.company.slug,
        detail: `adapter Member→Company${m.created ? " + Membership baru" : ""} (${m.membership.number})`,
      });
      return ok({ company: c.company, membership: m.membership, created: c.created, membershipCreated: m.created });
    }

    // Jalur manual: perusahaan baru (tanpa Member lama).
    const name = String(body.name || "").trim();
    if (!name) return fail("Nama perusahaan wajib diisi.");
    // Slug dihitung di sini dengan retry suffix (pola sama dengan lib company).
    let company = null as null | Awaited<ReturnType<typeof db.company.create>>;
    for (let n = 1; n <= 20 && !company; n++) {
      const base = slugifyName(name);
      const slug = n === 1 ? base : `${base}-${n}`;
      try {
        company = await db.company.create({
          data: {
            slug,
            name,
            legalEntity: String(body.legalEntity || "PT"),
            city: String(body.city || ""),
            province: String(body.province || ""),
          },
        });
      } catch (e) {
        if ((e as { code?: string })?.code !== "P2002") throw e;
      }
    }
    if (!company) return fail("Gagal membuat slug unik untuk perusahaan ini.", 500);
    void logAudit(req, {
      action: "IDENTITY_COMPANY_CREATED",
      entity: "Company",
      entityId: company.slug,
      detail: "manual",
    });
    return ok({ company, created: true }, 201);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal membuat perusahaan.", 500);
  }
}
