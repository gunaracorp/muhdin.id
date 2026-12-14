import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { CREDENTIAL_TYPE_CODES } from "@/lib/credential/credential";
import type { CredentialTypeCode } from "@/lib/credential/credential";
import { bulkIssueCredentials } from "@/lib/credential/bulk";
import { notifyCredential } from "@/lib/credential/notify";

/**
 * SMART IDENTITY PHASE 2 — Penerbitan MASSAL (T-18).
 * Loop BERURUTAN (kunci tulis SQLite, pola issueMissingCards) — satu kartu per
 * company/person, gagal per-baris tidak menghentikan batch. Setiap kartu sukses
 * mendapat event ISSUED (dalam transaksinya). Hanya SUPER_ADMIN/ADMIN/CARD_ISSUER.
 */
export async function POST(req: NextRequest) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "CARD_ISSUER"]);
  if (denied) return denied;
  try {
    const body = await req.json();
    const typeCode = String(body.typeCode || "");
    if (!(CREDENTIAL_TYPE_CODES as readonly string[]).includes(typeCode)) {
      return fail(`Tipe kartu tidak dikenal. Gunakan: ${CREDENTIAL_TYPE_CODES.join(", ")}`);
    }
    const companyIds: string[] = Array.isArray(body.companyIds) ? body.companyIds.map(String) : [];
    const personIds: string[] = Array.isArray(body.personIds) ? body.personIds.map(String) : [];
    if (!companyIds.length && !personIds.length) return fail("Sertakan companyIds atau personIds.");
    if (companyIds.length && personIds.length) return fail("Pilih salah satu: companyIds ATAU personIds.");
    if (companyIds.length + personIds.length > 200) {
      return fail("Maksimal 200 kartu per batch (pembatas aman SQLite).");
    }

    const user = await requireAdmin();
    const result = await bulkIssueCredentials(db, {
      typeCode: typeCode as CredentialTypeCode,
      ...(companyIds.length ? { companyIds } : { personIds }),
      approved: body.approved === true,
      byUser: user?.name,
      withToken: body.withToken === true,
    });

    // Notifikasi sekali per kartu sukses (event NOTED — jujur bila belum dikonfigurasi).
    for (const item of result.items) {
      if (item.cardNo) {
        const cred = await db.credential.findUnique({ where: { cardNo: item.cardNo } });
        if (cred) {
          await notifyCredential(db, cred.id, { cardNo: item.cardNo, event: "ISSUED" }).catch(() => undefined);
        }
      }
    }

    void logAudit(req, {
      action: "CREDENTIAL_BULK",
      entity: "Credential",
      entityId: `batch-${typeCode}`,
      detail: `terbit ${result.issued}/${result.scanned}, gagal ${result.failed}`,
    });
    return ok({ result }, 201);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal penerbitan massal.", 500);
  }
}
