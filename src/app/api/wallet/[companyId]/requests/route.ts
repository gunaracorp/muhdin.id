import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { checkCompanyAccess } from "@/lib/identity/authority";

/**
 * SMART IDENTITY PHASE 6 — Pengajuan holder dari Wallet (ROADMAP fase 6:
 * "ajukan renewal/reissue/hilang").
 * POST /api/wallet/[companyId]/requests — body: { credentialId, kind, note }.
 *   kind: RENEWAL (kartu mendekati masa habis) | REISSUE (data berubah/rusak)
 *         | LOST (lapor hilang → admin menanggapi: suspend/revoke + terbit ulang).
 * Holder TIDAK mengubah status kartu langsung (kewenangan penerbit — RBAC):
 * pengajuan dicatat sebagai antrian (AuditLog WALLET_REQUEST, tanpa tabel baru)
 * dan diproses admin melalui panel kartu existing. Rate limit 10/jam (anti spam).
 */

const KINDS = ["RENEWAL", "REISSUE", "LOST"] as const;
type Kind = (typeof KINDS)[number];

export async function POST(req: NextRequest, ctx: { params: Promise<{ companyId: string }> }) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER", "COMPANY_STAFF"]);
  if (denied) return denied;
  const { companyId } = await ctx.params;
  if (!rateLimit(req, "wallet-request", 10, 3_600_000)) {
    return fail("Terlalu banyak pengajuan — coba lagi dalam satu jam.", 429);
  }
  try {
    const user = await requireAdmin();
    const access = await checkCompanyAccess(db, user, companyId);
    if (!access.allowed) {
      void logAudit(req, {
        action: "PORTAL_DENIED",
        entity: "Company",
        entityId: companyId,
        detail: `wallet-request — peran=${user?.role ?? "-"} — ${access.reason ?? "tanpa kewenangan"}`,
      });
      return fail("Tidak berhak mengajukan untuk perusahaan ini.", 403);
    }

    const body = (await req.json().catch(() => ({}))) as { credentialId?: string; kind?: string; note?: string };
    const kind = String(body.kind || "") as Kind;
    if (!KINDS.includes(kind)) return fail(`Jenis pengajuan tidak dikenal. Gunakan: ${KINDS.join(", ")}.`);
    if (!body.credentialId) return fail("Kartu wajib dipilih.");

    const cred = await db.credential.findUnique({ where: { id: body.credentialId } });
    if (!cred) return fail("Kartu tidak ditemukan.", 404);
    // Kartu WAJIB milik holder ini (perusahaan atau personil perusahaannya).
    const persons = await db.companyPerson.findMany({ where: { companyId }, select: { personId: true } });
    const owned = cred.companyId === companyId || (cred.personId && persons.some((p) => p.personId === cred.personId));
    if (!owned) return fail("Kartu bukan milik holder perusahaan ini.", 403);
    if (["REVOKED", "SUPERSEDED"].includes(cred.status) && kind !== "LOST") {
      return fail(`Kartu berstatus ${cred.status} — hanya laporan hilang yang masih relevan.`);
    }

    const detail = JSON.stringify({ kind, note: (body.note ?? "").slice(0, 300) });
    void logAudit(req, {
      action: "WALLET_REQUEST",
      entity: "Credential",
      entityId: cred.cardNo,
      detail,
    });

    return ok({
      submitted: true,
      kind,
      cardNo: cred.cardNo,
      message:
        kind === "LOST"
          ? "Laporan hilang terkirim — petugas akan menonaktifkan kartu dan menyiapkan terbit ulang."
          : "Pengajuan terkirim — petugas penerbit akan memproses melalui panel kartu.",
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal mengirim pengajuan.", 500);
  }
}
