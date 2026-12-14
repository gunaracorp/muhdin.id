import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole, parseIntOr } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { POSITIONS, createRelationship, approveRelationship, endRelationship } from "@/lib/identity/relationship";

/**
 * SMART IDENTITY PHASE 1 — LAYER 3: hubungan Company↔Person (penugasan).
 * POST : buka hubungan (default PENDING_APPROVAL; role berizin bisa langsung ACTIVE).
 * PATCH: {id, action:"approve"|"end"} — berakhirnya hubungan TIDAK menghapus
 *        person (status ENDED + endDate; histori tetap — brief §6 Product 04).
 */
const READ_ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER"];
const WRITE_ROLES = ["SUPER_ADMIN", "ADMIN", "MEMBERSHIP_ADMIN"];

export async function GET(req: NextRequest) {
  const denied = await guardRole(READ_ROLES);
  if (denied) return denied;
  const { searchParams } = new URL(req.url);
  const companyId = searchParams.get("companyId") || undefined;
  const personId = searchParams.get("personId") || undefined;
  const status = searchParams.get("status") || undefined;
  const page = parseIntOr(searchParams.get("page"), 1);
  const pageSize = Math.min(parseIntOr(searchParams.get("pageSize"), 20), 100);
  try {
    const where = {
      ...(companyId ? { companyId } : {}),
      ...(personId ? { personId } : {}),
      ...(status ? { status } : {}),
    };
    const [total, rows] = await Promise.all([
      db.companyPerson.count({ where }),
      db.companyPerson.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          person: { select: { id: true, fullName: true, email: true } },
          company: { select: { id: true, name: true, slug: true } },
        },
      }),
    ]);
    return ok({ rows, total, page, pageSize });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat hubungan.", 500);
  }
}

export async function POST(req: NextRequest) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  try {
    const body = await req.json();
    const companyId = String(body.companyId || "");
    const personId = String(body.personId || "");
    const position = String(body.position || "STAFF");
    if (!companyId || !personId) return fail("companyId dan personId wajib diisi.");
    if (!(POSITIONS as readonly string[]).includes(position)) {
      return fail(`Jabatan tidak dikenal. Gunakan: ${POSITIONS.join(", ")}`);
    }
    const [company, person] = await Promise.all([
      db.company.findUnique({ where: { id: companyId } }),
      db.person.findUnique({ where: { id: personId } }),
    ]);
    if (!company) return fail("Perusahaan tidak ditemukan.", 404);
    if (!person) return fail("Person tidak ditemukan.", 404);

    const user = await requireAdmin();
    const autoApprove = body.approve === true;
    const rel = await createRelationship(db, {
      companyId,
      personId,
      position,
      category: body.category ? String(body.category) : undefined,
      appointmentRef: body.appointmentRef ? String(body.appointmentRef) : undefined,
      autoApprove,
      approvedBy: user?.name,
    });
    void logAudit(req, {
      action: "IDENTITY_RELATIONSHIP_CREATED",
      entity: "CompanyPerson",
      entityId: rel.id,
      detail: `${person.fullName} @ ${company.name} — ${position} (${rel.status})`,
    });
    return ok({ relationship: rel }, 201);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal membuat hubungan.", 500);
  }
}

export async function PATCH(req: NextRequest) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  try {
    const body = await req.json();
    const id = String(body.id || "");
    const action = String(body.action || "");
    if (!id) return fail("id wajib diisi.");
    const rel = await db.companyPerson.findUnique({ where: { id } });
    if (!rel) return fail("Hubungan tidak ditemukan.", 404);

    const user = await requireAdmin();
    if (action === "approve") {
      const updated = await approveRelationship(db, id, user?.name ?? "sistem");
      void logAudit(req, { action: "IDENTITY_RELATIONSHIP_APPROVED", entity: "CompanyPerson", entityId: id, detail: updated.status });
      return ok({ relationship: updated });
    }
    if (action === "end") {
      const updated = await endRelationship(db, id);
      void logAudit(req, {
        action: "IDENTITY_RELATIONSHIP_ENDED",
        entity: "CompanyPerson",
        entityId: id,
        detail: `endDate ${updated.endDate?.toISOString() ?? "-"} — person tetap terarsip`,
      });
      return ok({ relationship: updated });
    }
    return fail("Aksi tidak dikenal. Gunakan approve atau end.");
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memperbarui hubungan.", 500);
  }
}
