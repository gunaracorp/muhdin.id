import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { rotateTripOpToken } from "@/lib/trip-ops";

/**
 * SMART IDENTITY PHASE 9 — kelola satu TripOperatorPass.
 * PATCH {action: suspend | revoke | reactivate | rotate}.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "CARD_ISSUER"]);
  if (denied) return denied;
  try {
    const { id } = await params;
    const body = (await req.json()) as { action?: string };
    const pass = await db.tripOperatorPass.findUnique({ where: { id }, select: { code: true, status: true } });
    if (!pass) return fail("Pass operator tidak ditemukan", 404);

    switch (body.action) {
      case "suspend":
      case "revoke": {
        const status = body.action === "suspend" ? "SUSPENDED" : "REVOKED";
        await db.$transaction([
          db.tripOperatorPass.update({ where: { id }, data: { status } }),
          db.passScan.create({ data: { passKind: "TRIP_OPERATOR_PASS", passId: id, passCode: pass.code, result: status, by: "panel", detail: "STATUS_CHANGED" } }),
        ]);
        void logAudit(req, { action: "PASS_TRIP_STATUS", entity: "TripOperatorPass", entityId: pass.code, detail: `→ ${status}` });
        return ok({ code: pass.code, status });
      }
      case "reactivate": {
        await db.$transaction([
          db.tripOperatorPass.update({ where: { id }, data: { status: "ACTIVE" } }),
          db.passScan.create({ data: { passKind: "TRIP_OPERATOR_PASS", passId: id, passCode: pass.code, result: "OK", by: "panel", detail: "STATUS_CHANGED → ACTIVE" } }),
        ]);
        void logAudit(req, { action: "PASS_TRIP_STATUS", entity: "TripOperatorPass", entityId: pass.code, detail: "→ ACTIVE" });
        return ok({ code: pass.code, status: "ACTIVE" });
      }
      case "rotate": {
        const token = await rotateTripOpToken(db, id);
        void logAudit(req, { action: "PASS_TRIP_TOKEN_ROTATED", entity: "TripOperatorPass", entityId: pass.code });
        return ok({ code: pass.code, token }); // sekali-lihat
      }
      default:
        return fail("action tidak dikenal");
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal mengubah pass operator", 500);
  }
}
