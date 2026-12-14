import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole, parseIntOr } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { issueCredential, CREDENTIAL_TYPE_CODES } from "@/lib/credential/credential";
import { notifyCredential } from "@/lib/credential/notify";
import { captureError } from "@/lib/monitor";

/**
 * SMART IDENTITY PHASE 2 — Multi-Card Engine.
 * GET  : daftar kartu (filter typeCode/status/companyId/holderKind + cari nomor).
 * POST : terbitkan kartu baru — nomor MUH-<TYPE>-YYYY-###### dari sequencer aman
 *        (T-10), status ACTIVE/PENDING + event ISSUED dalam transaksi (T-11).
 *
 * RBAC-MATRIX: terbit = SUPER_ADMIN/ADMIN/CARD_ISSUER. SoD: VERIFIKATOR (pemeriksa
 * izin) sengaja TIDAK bisa terbit kartu.
 */
const READ_ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER"];
const ISSUE_ROLES = ["SUPER_ADMIN", "ADMIN", "CARD_ISSUER"];

export async function GET(req: NextRequest) {
  const denied = await guardRole(READ_ROLES);
  if (denied) return denied;
  const { searchParams } = new URL(req.url);
  const page = parseIntOr(searchParams.get("page"), 1);
  const pageSize = Math.min(parseIntOr(searchParams.get("pageSize"), 20), 100);
  try {
    const where = {
      ...(searchParams.get("typeCode") ? { typeCode: searchParams.get("typeCode")! } : {}),
      ...(searchParams.get("status") ? { status: searchParams.get("status")! } : {}),
      ...(searchParams.get("companyId") ? { companyId: searchParams.get("companyId")! } : {}),
      ...(searchParams.get("holderKind") ? { holderKind: searchParams.get("holderKind")! } : {}),
      ...(searchParams.get("q") ? { cardNo: { contains: searchParams.get("q")!.trim().toUpperCase() } } : {}),
    };
    const [total, rows] = await Promise.all([
      db.credential.count({ where }),
      db.credential.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          company: { select: { id: true, name: true, slug: true, city: true } },
          person: { select: { id: true, fullName: true } },
          membership: { select: { id: true, number: true, category: true, status: true } },
          legacyCard: { select: { id: true, cardNo: true, tier: true, points: true } },
          _count: { select: { events: true, tokens: true } },
        },
      }),
    ]);
    return ok({ rows, total, page, pageSize });
  } catch (e) {
    captureError("credentials.list", e, { path: req.url });
    return fail(e instanceof Error ? e.message : "Gagal memuat kartu.", 500);
  }
}

export async function POST(req: NextRequest) {
  const denied = await guardRole(ISSUE_ROLES);
  if (denied) return denied;
  try {
    const body = await req.json();
    const typeCode = String(body.typeCode || "");
    if (!(CREDENTIAL_TYPE_CODES as readonly string[]).includes(typeCode)) {
      return fail(`Tipe kartu tidak dikenal. Gunakan: ${CREDENTIAL_TYPE_CODES.join(", ")}`);
    }
    const holderKind = body.holderKind === "PERSON" ? "PERSON" : "COMPANY";
    const companyId = String(body.companyId || "");
    const personId = String(body.personId || "");
    if (holderKind === "COMPANY" && !companyId) return fail("companyId wajib untuk holder COMPANY.");
    if (holderKind === "PERSON" && !personId) return fail("personId wajib untuk holder PERSON.");

    const company = holderKind === "COMPANY" ? await db.company.findUnique({ where: { id: companyId } }) : null;
    const person = holderKind === "PERSON" ? await db.person.findUnique({ where: { id: personId } }) : null;
    if (holderKind === "COMPANY" && !company) return fail("Perusahaan tidak ditemukan.", 404);
    if (holderKind === "PERSON" && !person) return fail("Person tidak ditemukan.", 404);

    const user = await requireAdmin();
    const result = await issueCredential(db, {
      holderKind,
      companyId: companyId || undefined,
      personId: personId || undefined,
      typeCode: typeCode as (typeof CREDENTIAL_TYPE_CODES)[number],
      membershipId: body.membershipId ? String(body.membershipId) : undefined,
      licenseId: body.licenseId ? String(body.licenseId) : undefined,
      approved: body.approved === true,
      byUser: user?.name,
      withToken: body.withToken === true,
      expiresInDays: body.expiresInDays ? Number(body.expiresInDays) : undefined,
    });

    // Notifikasi (email/WA) — event NOTED jujur bila provider belum dikonfigurasi.
    await notifyCredential(db, result.credential.id, {
      cardNo: result.credential.cardNo,
      event: "ISSUED",
      recipientHint: person?.email ?? undefined,
    }).catch(() => undefined);

    void logAudit(req, {
      action: "CREDENTIAL_ISSUED",
      entity: "Credential",
      entityId: result.credential.cardNo,
      detail: `${holderKind}:${company?.name ?? person?.fullName} — ${typeCode} (${result.credential.status})`,
    });
    return ok(result, 201);
  } catch (e) {
    const user = await requireAdmin();
    captureError("credentials.issue", e, { path: req.url, userId: user?.id });
    return fail(e instanceof Error ? e.message : "Gagal menerbitkan kartu.", 500);
  }
}
