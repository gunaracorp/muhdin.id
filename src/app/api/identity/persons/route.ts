import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole, parseIntOr } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { createPerson } from "@/lib/identity/relationship";

/**
 * SMART IDENTITY PHASE 1 — LAYER 2 Person Identity.
 * Tanpa NIK wajib (data minimum, UU 27/2022). Person tidak pernah dihapus
 * keras — gunakan status ARCHIVED agar histori afiliasi tetap utuh.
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
    const where = q
      ? { OR: [{ fullName: { contains: q } }, { email: { contains: q } }, { phone: { contains: q } }] }
      : undefined;
    const [total, rows] = await Promise.all([
      db.person.count({ where }),
      db.person.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { _count: { select: { companies: true } } },
      }),
    ]);
    return ok({ rows, total, page, pageSize });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat person.", 500);
  }
}

export async function POST(req: NextRequest) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  try {
    const body = await req.json();
    const fullName = String(body.fullName || "").trim();
    if (!fullName) return fail("Nama lengkap wajib diisi.");
    const person = await createPerson(db, {
      fullName,
      email: body.email ? String(body.email).trim() : undefined,
      phone: body.phone ? String(body.phone).trim() : undefined,
    });
    void logAudit(req, { action: "IDENTITY_PERSON_CREATED", entity: "Person", entityId: person.id, detail: fullName });
    return ok({ person }, 201);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal membuat person.", 500);
  }
}
