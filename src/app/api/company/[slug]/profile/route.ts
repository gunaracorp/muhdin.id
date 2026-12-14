import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { getPublicProfile, normalizeSettings } from "@/lib/identity/public-profile";

/**
 * SMART IDENTITY PHASE 5 — API profil publik (Trust Passport 360°).
 * GET  /api/company/[slug]/profile → JSON publik, field aman + status verifikasi
 *      (sumber/waktu/metode/petugas) — sumber yang sama dengan halaman SSR.
 * PATCH (SUPER_ADMIN/ADMIN) → simpan konten & TINGKAT TRANSPARANSI
 *      (privacy settings) + audit PROFILE_UPDATED. Tanpa tabel baru (Json).
 */

export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const p = await getPublicProfile(db, slug);
  if (!p) return fail("Perusahaan tidak ditemukan.", 404);
  return ok(p);
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN"]);
  if (denied) return denied;
  const { slug } = await ctx.params;
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const company = await db.company.findUnique({ where: { slug: slug.toLowerCase() } });
    if (!company) return fail("Perusahaan tidak ditemukan.", 404);

    // Gabungkan dengan settings lama — PATCH parsial: kunci yang tidak dikirim
    // TIDAK menghapus nilai lama (tiap blok opsional).
    const cur = normalizeSettings(company.publicProfile);
    const merged = normalizeSettings({
      about: (body.about as string | undefined) ?? cur.about,
      logoUrl: (body.logoUrl as string | undefined) ?? cur.logoUrl,
      contacts: { ...cur.contacts, ...((body.contacts as object) ?? {}) },
      show: { ...cur.show, ...((body.show as object) ?? {}) },
    });
    const publishedAt = new Date().toISOString();

    await db.company.update({
      where: { id: company.id },
      data: { publicProfile: { ...merged, publishedAt } },
    });
    const user = await requireAdmin();
    void logAudit(req, {
      action: "PROFILE_UPDATED",
      entity: "Company",
      entityId: company.slug,
      detail: `Profil publik (${company.name}) diperbarui oleh ${user?.name ?? "sistem"} — transparansi: ${JSON.stringify(merged.show)}`,
    });
    return ok({ slug: company.slug, show: merged.show, publishedAt });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal menyimpan profil publik.", 500);
  }
}
