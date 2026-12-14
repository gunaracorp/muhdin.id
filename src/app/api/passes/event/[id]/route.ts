import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { rotateEventPassToken } from "@/lib/trip-ops";

/**
 * SMART IDENTITY PHASE 9 — kelola satu EventPass.
 * PATCH {action: suspend | revoke | reactivate | rotate}.
 * Rotasi = token QR lama GUGUR (hash diganti); token baru dikembalikan sekali.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "CARD_ISSUER"]);
  if (denied) return denied;
  try {
    const { id } = await params;
    const body = (await req.json()) as { action?: string };
    const pass = await db.eventPass.findUnique({ where: { id }, select: { code: true, status: true } });
    if (!pass) return fail("Pass tidak ditemukan", 404);

    switch (body.action) {
      case "suspend":
      case "revoke": {
        const status = body.action === "suspend" ? "SUSPENDED" : "REVOKED";
        await db.$transaction([
          db.eventPass.update({ where: { id }, data: { status } }),
          db.passScan.create({ data: { passKind: "EVENT_PASS", passId: id, passCode: pass.code, result: status, by: "panel", detail: "STATUS_CHANGED" } }),
        ]);
        void logAudit(req, { action: "PASS_EVENT_STATUS", entity: "EventPass", entityId: pass.code, detail: `→ ${status}` });
        return ok({ code: pass.code, status });
      }
      case "reactivate": {
        await db.$transaction([
          db.eventPass.update({ where: { id }, data: { status: "ACTIVE" } }),
          db.passScan.create({ data: { passKind: "EVENT_PASS", passId: id, passCode: pass.code, result: "OK", by: "panel", detail: "STATUS_CHANGED → ACTIVE" } }),
        ]);
        void logAudit(req, { action: "PASS_EVENT_STATUS", entity: "EventPass", entityId: pass.code, detail: "→ ACTIVE" });
        return ok({ code: pass.code, status: "ACTIVE" });
      }
      case "rotate": {
        const token = await rotateEventPassToken(db, id);
        void logAudit(req, { action: "PASS_EVENT_TOKEN_ROTATED", entity: "EventPass", entityId: pass.code });
        return ok({ code: pass.code, token }); // sekali-lihat
      }
      default:
        return fail("action tidak dikenal");
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal mengubah pass", 500);
  }
}
