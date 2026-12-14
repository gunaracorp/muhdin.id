import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/ratelimit";

/**
 * SMART IDENTITY PHASE 8 — Directory B2B dengan filter (ROADMAP fase 8:
 * "directory B2B dengan filter"). GET publik (rate-limit) daftar merchant
 * partner AKTIF — sumbernya katalog MerchantPartner existing (integrasi
 * benefit/merchant existing; tanpa tabel baru).
 * Filter: q (nama/deskripsi), category, city, tier (minTier ≥), sort
 * (nama|kategori|terbaru). Ringkasan kota & kategori untuk filter chips.
 * Nomor alamat/telepon ditampilkan apa adanya (data publik mitra).
 */
const TIER_ORDER = ["KLASIK", "VERIFIED", "PLATINUM"];

export async function GET(req: NextRequest) {
  if (!rateLimit(req, "b2b-directory", 30, 60_000)) {
    return fail("Terlalu banyak permintaan — coba lagi sebentar lagi.", 429);
  }
  try {
    const sp = req.nextUrl.searchParams;
    const q = (sp.get("q") || "").trim();
    const category = (sp.get("category") || "").trim().toUpperCase();
    const city = (sp.get("city") || "").trim();
    const tier = (sp.get("tier") || "").trim().toUpperCase();
    const sort = (sp.get("sort") || "nama").trim();
    const tierIdx = TIER_ORDER.indexOf(tier);

    const rows = await db.merchantPartner.findMany({
      where: {
        active: true,
        OR: [
          { validUntil: null },
          { validUntil: { gt: new Date() } },
        ],
        ...(category ? { category } : {}),
        ...(city ? { city: { contains: city } } : {}),
        ...(q ? { OR: [{ name: { contains: q } }, { description: { contains: q } }] } : {}),
      },
      orderBy: sort === "terbaru" ? { createdAt: "desc" } : sort === "kategori" ? [{ category: "asc" }, { name: "asc" }] : { name: "asc" },
    });

    const items = rows
      .filter((m) => tierIdx < 0 || TIER_ORDER.indexOf(m.minTier) >= tierIdx)
      .map((m) => ({
        id: m.id,
        name: m.name,
        category: m.category,
        discountText: m.discountText,
        city: m.city,
        address: m.address,
        phone: m.phone,
        minTier: m.minTier,
        validUntil: m.validUntil ? m.validUntil.toISOString() : null,
        description: m.description,
      }));

    const all = await db.merchantPartner.findMany({
      where: { active: true },
      select: { city: true, category: true },
    });
    const cities = [...new Set(all.map((m) => m.city).filter(Boolean))].sort();
    const categories = [...new Set(all.map((m) => m.category))].sort();

    return ok({ total: items.length, items, facets: { cities, categories, tiers: TIER_ORDER } });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat directory B2B.", 500);
  }
}
