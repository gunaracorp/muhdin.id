import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";

/**
 * SMART IDENTITY PHASE 3 — Keputusan penugasan (SoD & T-02k).
 * PATCH {action:"approve"} : PENDING_APPROVAL → ACTIVE; **penyetuju ≠ pengusul**
 *   (createdBy) kecuali SUPER_ADMIN/ADMIN — semua keputusan teraudit.
 * PATCH {action:"end"}     : penugasan diakhiri (status ENDED, endDate kini) —
 *   kewenangan perusahaan akun terkait HILANG SEKETIKA (T-02k: dihitung per-request).
 */
const WRITE_ROLES = ["SUPER_ADMIN", "ADMIN", "MEMBERSHIP_ADMIN"];

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  const { id } = await ctx.params;
  try {
    const body = await req.json();
    const action = String(body.action || "");
    if (!["approve", "end"].includes(action)) return fail("action harus 'approve' atau 'end'.");

    const user = await requireAdmin();
    const assignment = await db.companyPerson.findUnique({
      where: { id },
      include: { person: { select: { fullName: true } }, company: { select: { name: true } } },
    });
    if (!assignment) return fail("Penugasan tidak ditemukan.", 404);

    if (action === "approve") {
      if (assignment.status !== "PENDING_APPROVAL") {
        return fail(`Penugasan berstatus ${assignment.status} — hanya PENDING_APPROVAL yang bisa disetujui.`);
      }
      // SoD: pengusul ≠ penyetuju (kecuali SUPER_ADMIN/ADMIN — keputusan teraudit).
      if (assignment.createdBy && assignment.createdBy === user?.name && user?.role !== "SUPER_ADMIN" && user?.role !== "ADMIN") {
        return fail("SoD: pengusul penugasan tidak dapat menyetujui usulannya sendiri.", 403);
      }
      const updated = await db.companyPerson.update({
        where: { id },
        data: { status: "ACTIVE", approvedBy: user?.name ?? "sistem", endDate: null },
      });
      void logAudit(req, {
        action: "COMPANY_PERSON_APPROVED",
        entity: "CompanyPerson",
        entityId: id,
        detail: `${assignment.person.fullName} @ ${assignment.company.name} — disetujui ${user?.name} (pengusul: ${assignment.createdBy ?? "-"})`,
      });
      return ok({ assignment: updated });
    }

    // action === "end" — T-02k: kehilangan kewenangan seketika.
    const updated = await db.companyPerson.update({
      where: { id },
      data: { status: "ENDED", endDate: new Date() },
    });
    void logAudit(req, {
      action: "COMPANY_PERSON_ENDED",
      entity: "CompanyPerson",
      entityId: id,
      detail: `${assignment.person.fullName} @ ${assignment.company.name} — kewenangan perusahaan diakhiri (${body.note ? body.note : "tanpa catatan"})`,
    });
    return ok({ assignment: updated });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal mengubah penugasan.", 500);
  }
}
