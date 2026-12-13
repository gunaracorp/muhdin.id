import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { setCredentialStatus } from "@/lib/credential/credential";

/**
 * SMART IDENTITY PHASE 2 — Detail kartu + perubahan status (suspend/revoked/aktif).
 * GET   : kartu + riwayat event + jumlah token (audit-friendly).
 * PATCH : {status} — perubahan tercatat sebagai CredentialEvent dalam transaksi.
 */
const READ_ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER"];
const WRITE_ROLES = ["SUPER_ADMIN", "ADMIN", "CARD_ISSUER"];

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(READ_ROLES);
  if (denied) return denied;
  const { id } = await ctx.params;
  try {
    const credential = await db.credential.findUnique({
      where: { id },
      include: {
        company: { select: { id: true, name: true, slug: true, city: true, province: true } },
        person: { select: { id: true, fullName: true, email: true } },
        membership: { select: { id: true, number: true, category: true, status: true } },
        license: { select: { id: true, type: true, number: true, verifyStatus: true } },
        legacyCard: { select: { id: true, cardNo: true, tier: true, points: true, status: true } },
        reissueOf: { select: { id: true, cardNo: true, status: true } },
        events: { orderBy: { at: "desc" } },
        _count: { select: { tokens: true, reissues: true } },
      },
    });
    if (!credential) return fail("Kartu tidak ditemukan.", 404);
    return ok({ credential });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat kartu.", 500);
  }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  const { id } = await ctx.params;
  try {
    const body = await req.json();
    const status = String(body.status || "");
    if (!["ACTIVE", "SUSPENDED", "REVOKED", "EXPIRED"].includes(status)) {
      return fail("Status tidak dikenal. Gunakan: ACTIVE, SUSPENDED, REVOKED, EXPIRED.");
    }
    const user = await requireAdmin();
    const credential = await setCredentialStatus(db, {
      credentialId: id,
      status: status as "ACTIVE" | "SUSPENDED" | "REVOKED" | "EXPIRED",
      byUser: user?.name,
      note: body.note ? String(body.note) : undefined,
    });
    void logAudit(req, {
      action: "CREDENTIAL_STATUS",
      entity: "Credential",
      entityId: credential.cardNo,
      detail: `status → ${status}${body.note ? ` — ${body.note}` : ""}`,
    });
    return ok({ credential });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal mengubah status kartu.", 500);
  }
}
