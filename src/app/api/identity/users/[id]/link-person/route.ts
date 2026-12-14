import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

/**
 * SMART IDENTITY PHASE 3 — Tautkan akun CMS ke Person (SUPER_ADMIN/ADMIN).
 * POST {personId} — akun staf memakai identitas person untuk kewenangan
 * perusahaan (authority dari CompanyPerson AKTIF; T-02k begitu ENDED).
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN"]);
  if (denied) return denied;
  const { id } = await ctx.params;
  try {
    const body = await req.json();
    const personId = String(body.personId || "");
    const user = await db.user.findUnique({ where: { id } });
    if (!user) return fail("Akun tidak ditemukan.", 404);
    if (!personId) {
      // Link dihapus (null) — akun kembali murni internal.
      await db.user.update({ where: { id }, data: { personId: null } });
      void logAudit(req, { action: "USER_PERSON_UNLINKED", entity: "User", entityId: user.email, detail: "Tautan Person dilepas" });
      return ok({ linked: null });
    }
    const person = await db.person.findUnique({ where: { id: personId } });
    if (!person) return fail("Person tidak ditemukan.", 404);
    const updated = await db.user.update({ where: { id }, data: { personId } });
    void logAudit(req, {
      action: "USER_PERSON_LINKED",
      entity: "User",
      entityId: user.email,
      detail: `Tertaut ke Person ${person.fullName} — kewenangan mengikuti CompanyPerson aktif`,
    });
    return ok({ linked: { personId, personName: person.fullName } });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal menautkan akun.", 500);
  }
}
