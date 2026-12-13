/**
 * Task 19 (R-057) → Task 55 (v15.7.0 «SEO GOD MODE») — sitemap.xml dinamis.
 *
 * Konten portal memakai hash routing (#/…) sehingga SPA hanya punya satu URL
 * kanonik; setiap paket & artikel punya landing page SSR nyata (/paket/[slug],
 * /artikel/[slug]) yang ikut diindeks — ditambah anchor utama portal sebagai
 * referensi navigasi (kini 25 anchor inti, sebelumnya 6).
 *
 * Base kini dari SITE_URL (muhdin.id) — fallback lama salah arah ke
 * muhdin.web.id (domain internal, melanggar kaidah dua domain).
 *
 * Query DB dilakukan saat build (force-static, kompatibel output "export")
 * dengan fallback aman bila DB tak tersedia — sitemap tetap valid.
 */
import type { MetadataRoute } from "next";
import { PrismaClient } from "@prisma/client";
import { SITE_URL } from "@/lib/constants";

export const dynamic = "force-static";

const db = new PrismaClient();

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = SITE_URL.replace(/\/+$/, "");
  const now = new Date();

  // Anchor SPA inti — prioritas mengikuti bobot bisnis & SEO.
  const anchors: Array<[string, MetadataRoute.Sitemap[number]["changeFrequency"], number]> = [
    ["", "daily", 1],
    ["#/paket", "daily", 0.9],
    ["#/daftar", "weekly", 0.9],
    ["#/verifikasi", "weekly", 0.9],
    ["#/anggota", "daily", 0.9],
    ["#/akademi", "weekly", 0.8],
    ["#/berita", "daily", 0.8],
    ["#/kemitraan", "weekly", 0.8],
    ["#/kalkulator", "weekly", 0.8],
    ["#/nusuk", "daily", 0.8],
    ["#/komunitas", "weekly", 0.7],
    ["#/pengurus", "monthly", 0.7],
    ["#/tentang", "monthly", 0.7],
    ["#/layanan", "weekly", 0.7],
    ["#/kalender", "weekly", 0.7],
    ["#/galeri", "weekly", 0.6],
    ["#/unduhan", "weekly", 0.6],
    ["#/latihan", "weekly", 0.6],
    ["#/doa", "weekly", 0.6],
    ["#/keamanan", "monthly", 0.6],
    ["#/pembayaran", "monthly", 0.6],
    ["#/biaya", "monthly", 0.6],
    ["#/transparansi", "monthly", 0.6],
    ["#/faq", "monthly", 0.6],
    ["#/kontak", "monthly", 0.6],
    ["#/bantuan", "weekly", 0.6],
    ["#/status", "daily", 0.5],
    ["#/lacak", "weekly", 0.5],
    ["#/peta-situs", "monthly", 0.5],
    ["#/pdp", "monthly", 0.4],
    ["#/privasi", "monthly", 0.4],
    ["#/syarat", "monthly", 0.4],
    ["#/regulasi", "monthly", 0.4],
    ["#/tur-virtual", "monthly", 0.5],
    ["#/tracking", "weekly", 0.5],
    ["#/masjid", "weekly", 0.5],
    // Task 56 (v15.8.0) — KUN «Kampung Umroh Nusantara»
    ["#/kun", "weekly", 0.9],
    ["#/kun-mekkah", "weekly", 0.8],
    ["#/kun-madinah", "weekly", 0.8],
    ["#/kun-digital", "weekly", 0.8],
    ["#/kun-kemitraan", "weekly", 0.8],
  ];

  const entries: MetadataRoute.Sitemap = anchors.map(([path, changeFrequency, priority]) => ({
    url: path ? `${base}/${path}` : base,
    lastModified: now,
    changeFrequency,
    priority,
  }));

  try {
    const packages = await db.tourPackage.findMany({
      where: { status: "PUBLISHED", slug: { not: null } },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 200,
    });
    for (const p of packages) {
      entries.push({ url: `${base}/paket/${p.slug}`, lastModified: p.updatedAt, changeFrequency: "weekly", priority: 0.9 });
    }
    const articles = await db.article.findMany({
      where: { status: "PUBLISHED" },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 300,
    });
    for (const a of articles) {
      entries.push({ url: `${base}/artikel/${a.slug}`, lastModified: a.updatedAt, changeFrequency: "monthly", priority: 0.7 });
    }
    // R-089 — landing kampanye musiman aktif ikut terindeks.
    const campaigns = await db.campaign.findMany({
      where: { active: true },
      select: { slug: true, updatedAt: true },
      take: 50,
    });
    for (const c of campaigns) {
      entries.push({ url: `${base}/kampanye/${c.slug}`, lastModified: c.updatedAt, changeFrequency: "weekly", priority: 0.8 });
    }
  } catch {
    // DB tidak tersedia saat build (mis. CI) — sitemap tetap terbit dengan URL inti.
  } finally {
    await db.$disconnect().catch(() => undefined);
  }

  return entries;
}
