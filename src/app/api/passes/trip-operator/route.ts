import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { issueTripOperatorPass } from "@/lib/trip-ops";
import { requireAdmin } from "@/lib/auth";

/**
 * SMART IDENTITY PHASE 9 — Trip Operator Pass (petugas/operator perjalanan).
 * GET  admin: daftar pass + statistik (filter status/q).
 * POST admin: terbit pass utk member/paket/grup + scopes (MANIFEST | CHECKIN |
 *   TRANSPORT | HOTEL | MARSHAL). Token QR sekali-lihat. GUARDRAIL: credential
 *   tertaut SUSPENDED ditolak di pintu terbit (poin ≠ izin).
 */
export async function GET(req: NextRequest) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "CARD_ISSUER"]);
  if (denied) return denied;
  try {
    const sp = new URL(req.url).searchParams;
    const status = sp.get("status") ?? undefined;
    const q = sp.get("q")?.trim();
    const where = {
      ...(status ? { status } : {}),
      ...(q ? { OR: [{ code: { contains: q } }, { scopes: { contains: q.toUpperCase() } }] } : {}),
    };
    const [rows, total, active, suspended] = await Promise.all([
      db.tripOperatorPass.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 200,
        include: {
          member: { select: { name: true, licenseNo: true } },
          pkg: { select: { title: true } },
          group: { select: { name: true, code: true } },
        },
      }),
      db.tripOperatorPass.count({ where }),
      db.tripOperatorPass.count({ where: { ...where, status: "ACTIVE" } }),
      db.tripOperatorPass.count({ where: { ...where, status: "SUSPENDED" } }),
    ]);
    return ok({
      stats: { total, active, suspended },
      rows: rows.map((r) => ({
        id: r.id, code: r.code, holderKind: r.holderKind, scopes: r.scopes, status: r.status,
        memberName: r.member?.name ?? null, licenseNo: r.member?.licenseNo ?? null,
        pkgTitle: r.pkg?.title ?? null, groupName: r.group?.name ?? null, groupCode: r.group?.code ?? null,
        validFrom: r.validFrom, validUntil: r.validUntil, issuedBy: r.issuedBy, note: r.note, createdAt: r.createdAt,
      })),
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat pass operator", 500);
  }
}

export async function POST(req: NextRequest) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "CARD_ISSUER"]);
  if (denied) return denied;
  try {
    const body = (await req.json()) as {
      holderKind?: string; credentialCardNo?: string; memberLicenseNo?: string;
      packageId?: string; groupId?: string; scopes?: string[];
      validFrom?: string; validUntil?: string; note?: string;
    };

    let credentialId: string | null = null;
    let memberId: string | null = null;
    if (body.credentialCardNo?.trim()) {
      const cred = await db.credential.findUnique({ where: { cardNo: body.credentialCardNo.trim() }, select: { id: true } });
      if (!cred) return fail("Credential dengan nomor itu tidak ditemukan", 404);
      credentialId = cred.id;
    }
    if (body.memberLicenseNo?.trim()) {
      const m = await db.member.findFirst({ where: { licenseNo: body.memberLicenseNo.trim() }, select: { id: true } });
      if (!m) return fail("Member dengan nomor lisensi itu tidak ditemukan", 404);
      memberId = m.id;
    }

    const me = await requireAdmin().catch(() => null);
    const { passCode, token } = await issueTripOperatorPass(db, {
      holderKind: body.holderKind === "PETUGAS" ? "PETUGAS" : "OPERATOR",
      credentialId,
      memberId,
      packageId: body.packageId || null,
      groupId: body.groupId || null,
      scopes: body.scopes ?? ["MANIFEST"],
      validFrom: body.validFrom ? new Date(body.validFrom) : null,
      validUntil: body.validUntil ? new Date(body.validUntil) : null,
      note: body.note ?? null,
      issuedBy: me?.email ?? "",
    });
    void logAudit(req, { action: "PASS_TRIP_ISSUE", entity: "TripOperatorPass", entityId: passCode, detail: `scopes=${(body.scopes ?? ["MANIFEST"]).join(",")}` });
    return ok({ pass: { code: passCode, status: "ACTIVE" }, token }, 201);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal menerbitkan pass operator", 400);
  }
}
