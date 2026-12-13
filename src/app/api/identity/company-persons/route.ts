import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole, parseIntOr } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";

/**
 * SMART IDENTITY PHASE 3 — Penugasan Person di perusahaan (CompanyPerson).
 * GET  : daftar penugasan (filter companyId/personId/status).
 * POST : usulkan penugasan — status PENDING_APPROVAL; bila pengusul SUPER_ADMIN/
 *        ADMIN dan body.approve=true → langsung ACTIVE (approvedBy = pengusul).
 *        Pengusul lain (COMPANY PIC dsb.) wajib menunggu penyetuju berbeda (SoD).
 *        Bukti penugasan (appointmentRef) opsional.
 */
const READ_ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER", "COMPANY_STAFF"];
const WRITE_ROLES = ["SUPER_ADMIN", "ADMIN", "MEMBERSHIP_ADMIN", "CARD_ISSUER", "COMPANY_STAFF"];

const POSITIONS = ["DIREKTUR", "PEMILIK", "PIC", "MANAJER", "STAFF", "TOUR_LEADER", "PENANGGUNG_JAWAB"];
const CATEGORIES = ["KEPEMILIKAN", "PENANGGUNG_JAWAB", "OPERASIONAL"];

export async function GET(req: NextRequest) {
  const denied = await guardRole(READ_ROLES);
  if (denied) return denied;
  const { searchParams } = new URL(req.url);
  const page = parseIntOr(searchParams.get("page"), 1);
  const pageSize = Math.min(parseIntOr(searchParams.get("pageSize"), 50), 200);
  try {
    const where = {
      ...(searchParams.get("companyId") ? { companyId: searchParams.get("companyId")! } : {}),
      ...(searchParams.get("personId") ? { personId: searchParams.get("personId")! } : {}),
      ...(searchParams.get("status") ? { status: searchParams.get("status")! } : {}),
    };
    const [total, rows] = await Promise.all([
      db.companyPerson.count({ where }),
      db.companyPerson.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          person: { select: { id: true, fullName: true, email: true, status: true } },
          company: { select: { id: true, name: true, slug: true, city: true } },
        },
      }),
    ]);
    return ok({ rows, total, page, pageSize });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat penugasan.", 500);
  }
}

export async function POST(req: NextRequest) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  try {
    const body = await req.json();
    const companyId = String(body.companyId || "");
    const personId = String(body.personId || "");
    if (!companyId || !personId) return fail("companyId dan personId wajib.");

    const [company, person] = await Promise.all([
      db.company.findUnique({ where: { id: companyId } }),
      db.person.findUnique({ where: { id: personId } }),
    ]);
    if (!company) return fail("Perusahaan tidak ditemukan.", 404);
    if (!person) return fail("Person tidak ditemukan.", 404);

    const position = String(body.position || "STAFF").toUpperCase();
    const category = String(body.category || "OPERASIONAL").toUpperCase();
    if (!POSITIONS.includes(position)) return fail(`Posisi tidak dikenal. Gunakan: ${POSITIONS.join(", ")}`);
    if (!CATEGORIES.includes(category)) return fail(`Kategori tidak dikenal. Gunakan: ${CATEGORIES.join(", ")}`);

    const user = await requireAdmin();
    const isInternalApprover = user?.role === "SUPER_ADMIN" || user?.role === "ADMIN" || user?.role === "MEMBERSHIP_ADMIN";
    const directApprove = body.approve === true && isInternalApprover;

    const assignment = await db.companyPerson.create({
      data: {
        companyId,
        personId,
        position,
        category,
        startDate: body.startDate ? new Date(body.startDate) : new Date(),
        appointmentRef: body.appointmentRef ? String(body.appointmentRef) : null,
        status: directApprove ? "ACTIVE" : "PENDING_APPROVAL",
        approvedBy: directApprove ? (user?.name ?? "sistem") : null,
        createdBy: user?.name ?? "sistem",
      },
    });

    void logAudit(req, {
      action: "COMPANY_PERSON_ASSIGNED",
      entity: "CompanyPerson",
      entityId: assignment.id,
      detail: `${person.fullName} → ${company.name} sebagai ${position} (${assignment.status})`,
    });
    return ok({ assignment }, 201);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal membuat penugasan.", 500);
  }
}
