import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { reissueCredential } from "@/lib/credential/credential";
import { notifyCredential } from "@/lib/credential/notify";

/**
 * SMART IDENTITY PHASE 2 — Terbit ulang kartu (T-14).
 * Kartu baru (nomor MUH- baru) + reissueOfId; kartu lama → SUPERSEDED;
 * identitas keanggotaan TIDAK bertambah (terikat Membership yang sama).
 * Hanya SUPER_ADMIN/ADMIN/CARD_ISSUER (RBAC-MATRIX).
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "CARD_ISSUER"]);
  if (denied) return denied;
  const { id } = await ctx.params;
  try {
    const body = await req.json().catch(() => ({}));
    const user = await requireAdmin();
    const result = await reissueCredential(db, {
      credentialId: id,
      byUser: user?.name,
      note: body?.note ? String(body.note) : undefined,
      withToken: body?.withToken === true,
    });
    await notifyCredential(db, result.credential.id, {
      cardNo: result.credential.cardNo,
      event: "REISSUED",
    }).catch(() => undefined);
    void logAudit(req, {
      action: "CREDENTIAL_REISSUED",
      entity: "Credential",
      entityId: result.credential.cardNo,
      detail: `dari ${result.supersededCardNo} (SUPERSEDED)`,
    });
    return ok(result, 201);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal menerbitkan ulang kartu.", 500);
  }
}
