import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole, parseIntOr } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { MEMBERSHIP_CATEGORIES, MEMBERSHIP_STATUSES, createMembership } from "@/lib/identity/membership";

/**
 * SMART IDENTITY PHASE 1 — LAYER 4a: Membership (keanggotaan MUHDIN).
 * Satu Company/Person boleh punya beberapa Membership kategori berbeda
 * (T-04: BPW + PPIU = satu perusahaan, dua keanggotaan). Nomor dari
 * sequencer aman MUM-YYYY-###### (menutup K-1 untuk keanggotaan).
 * Keanggotaan BUKAN izin pemerintah — disclaimer di halaman publik PHASE 5.
 */
const READ_ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER"];
const WRITE_ROLES = ["SUPER_ADMIN", "ADMIN", "MEMBERSHIP_ADMIN"];

export async function GET(req: NextRequest) {
  const denied = await guardRole(READ_ROLES);
  if (denied) return denied;
  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category") || undefined;
  const status = searchParams.get("status") || undefined;
  const q = (searchParams.get("q") || "").trim();
  const page = parseIntOr(searchParams.get("page"), 1);
  const pageSize = Math.min(parseIntOr(searchParams.get("pageSize"), 20), 100);
  try {
    const where = {
      ...(category ? { category } : {}),
      ...(status ? { status } : {}),
      ...(q ? { number: { contains: q } } : {}),
    };
    const [total, rows] = await Promise.all([
      db.membership.count({ where }),
      db.membership.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          company: { select: { id: true, name: true, slug: true, city: true, province: true } },
          person: { select: { id: true, fullName: true } },
          legacyMember: { select: { id: true, name: true, type: true, status: true } },
          legacyCard: { select: { id: true, cardNo: true, tier: true, status: true } },
        },
      }),
    ]);
    return ok({ rows, total, page, pageSize });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat keanggotaan.", 500);
  }
}

export async function POST(req: NextRequest) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  try {
    const body = await req.json();
    const holderKind = body.holderKind === "PERSON" ? "PERSON" : "COMPANY";
    const category = String(body.category || "");
    if (!(MEMBERSHIP_CATEGORIES as readonly string[]).includes(category)) {
      return fail(`Kategori tidak dikenal. Gunakan: ${MEMBERSHIP_CATEGORIES.join(", ")}`);
    }
    const companyId = String(body.companyId || "");
    const personId = String(body.personId || "");
    if (holderKind === "COMPANY" && !companyId) return fail("companyId wajib untuk holder COMPANY.");
    if (holderKind === "PERSON" && !personId) return fail("personId wajib untuk holder PERSON.");

    const company = holderKind === "COMPANY" ? await db.company.findUnique({ where: { id: companyId } }) : null;
    const person = holderKind === "PERSON" ? await db.person.findUnique({ where: { id: personId } }) : null;
    if (holderKind === "COMPANY" && !company) return fail("Perusahaan tidak ditemukan.", 404);
    if (holderKind === "PERSON" && !person) return fail("Person tidak ditemukan.", 404);

    const approved = body.approved === true;
    const membership = await createMembership(db, {
      holderKind,
      companyId: companyId || undefined,
      personId: personId || undefined,
      category: category as (typeof MEMBERSHIP_CATEGORIES)[number],
      approved,
    });
    void logAudit(req, {
      action: "IDENTITY_MEMBERSHIP_CREATED",
      entity: "Membership",
      entityId: membership.number,
      detail: `${holderKind}:${company?.name ?? person?.fullName} — ${category} (${membership.status})`,
    });
    return ok({ membership }, 201);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal membuat keanggotaan.", 500);
  }
}

export async function PATCH(req: NextRequest) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  try {
    const body = await req.json();
    const id = String(body.id || "");
    const status = String(body.status || "");
    if (!id) return fail("id wajib diisi.");
    if (!(MEMBERSHIP_STATUSES as readonly string[]).includes(status)) {
      return fail(`Status tidak dikenal. Gunakan: ${MEMBERSHIP_STATUSES.join(", ")}`);
    }
    const membership = await db.membership.update({
      where: { id },
      data: { status, approvedAt: status === "ACTIVE" ? new Date() : undefined },
    });
    void logAudit(req, { action: "IDENTITY_MEMBERSHIP_STATUS", entity: "Membership", entityId: membership.number, detail: status });
    return ok({ membership });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memperbarui keanggotaan.", 500);
  }
}
