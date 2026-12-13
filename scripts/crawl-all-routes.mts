/**
 * crawl-all-routes.mts — QA gate «klik semua bisa dibuka» (Task 55, v15.7.0).
 *
 * Crawls setiap route hash SPA + landing SSR + endpoint SEO pada server
 * produksi standalone. Mendeteksi: uncaught pageerror, console.error,
 * halaman blank, dan splash yang menggantung.
 *
 * Jalankan:
 *   DATABASE_URL="file:$(pwd)/db/custom.db" bun run build
 *   (node .next/standalone/server.js — PORT=3105)
 *   BASE_URL=http://127.0.0.1:3105 bunx tsx scripts/crawl-all-routes.mts
 */
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3105";

// 68 route hash resmi (sumber: switch-case src/components/muhdin-app.tsx).
const ROUTES = [
  "academy", "admin", "agenda", "alur", "anggota", "bantuan", "benefit",
  "beranda", "berita", "biaya", "bisnis", "booking", "compliance", "daftar",
  "darurat", "dashboard", "doa", "dpd", "ekosistem", "ekosistem-global",
  "etik", "faq", "forum", "gabung", "galeri", "grup", "kalender",
  "kalkulator", "kartu", "kartu-anggota", "keamanan", "kelas", "kemitraan",
  "komunitas", "kontak", "lacak", "lapor", "latihan", "layanan", "masjid",
  "nusuk", "paket", "paspor", "pdp", "pembayaran", "pengurus", "pesanan",
  "peta-situs", "pindai", "privasi", "regulasi", "rombongan", "sehat",
  "status", "syarat", "tentang", "tracking", "transparansi", "tur-virtual",
  "tutorial", "unduhan", "vault", "verifikasi", "verifikasi-kta",
  "verifikasi-paspor", "verifikasi-sertifikat", "whatsapp-ai", "widget",
  // Task 56 (v15.8.0) — KUN «Kampung Umroh Nusantara»
  "kun", "kun-mekkah", "kun-madinah", "kun-digital", "kun-kemitraan",
];

type Row = { route: string; ok: boolean; textLen: number; errors: string[] };

async function crawlHashRoutes(): Promise<Row[]> {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const rows: Row[] = [];

  for (const route of ROUTES) {
    const errors: string[] = [];
    const onPageError = (e: Error) => errors.push(`pageerror: ${e.message.slice(0, 160)}`);
    const onConsole = (m: import("playwright").ConsoleMessage) => {
      if (m.type() === "error") errors.push(`console: ${m.text().slice(0, 160)}`);
    };
    page.on("pageerror", onPageError);
    page.on("console", onConsole);
    try {
      await page.goto(`${BASE}/#/${route}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
      await page.waitForTimeout(1_200); // settle render SPA + fetch data
      const textLen = await page.evaluate(() => document.body.innerText.trim().length);
      // Halaman blank tanpa error juga dicatat (textLen kecil pada gate login wajar).
      rows.push({ route, ok: errors.length === 0 && textLen > 0, textLen, errors });
    } catch (e) {
      rows.push({ route, ok: false, textLen: -1, errors: [`goto: ${(e as Error).message.slice(0, 160)}`] });
    }
    page.off("pageerror", onPageError);
    page.off("console", onConsole);
  }
  await browser.close();
  return rows;
}

async function crawlLandingSSR(): Promise<void> {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const samples: Array<[string, string]> = [];
  for (const [api, kind] of [
    ["/api/packages?limit=1", "paket"],
    ["/api/articles?limit=1", "artikel"],
  ] as const) {
    try {
      const res = await fetch(`${BASE}${api}`);
      const j: unknown = await res.json();
      const arr = (j as { data?: Array<{ slug?: string }> }).data ?? (j as Array<{ slug?: string }>);
      const slug = Array.isArray(arr) ? arr[0]?.slug : undefined;
      if (slug) samples.push([`/${kind}/${slug}`, kind]);
    } catch { /* tanpa data — lewati */ }
  }
  console.log("\n— Landing SSR —");
  for (const [url, kind] of samples) {
    await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(600);
    // Evaluasi via string literal — helper esbuild (tsx) tidak boleh menyusup
    // ke dalam konteks halaman (ReferenceError __name).
    const meta = (await page.evaluate(`(() => {
      const q = (s) => document.querySelector(s)?.getAttribute("content") ?? null;
      return {
        title: document.title,
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null,
        jsonld: document.querySelectorAll('script[type="application/ld+json"]').length,
        ogImage: q('meta[property="og:image"]'),
        h1: (document.querySelector("h1")?.innerText || "").slice(0, 60),
      };
    })()`) as { title: string; canonical: string | null; jsonld: number; ogImage: string | null; h1: string });
    console.log(`${kind}: "${meta.title.slice(0, 60)}" canonical=${meta.canonical} jsonld=${meta.jsonld} h1="${meta.h1}" og=${meta.ogImage ? "ada" : "KOSONG"}`);
  }
  await browser.close();
}

async function seoEndpoints(): Promise<void> {
  console.log("\n— Endpoint SEO (HTTP) —");
  const checks: Array<[string, string | null]> = [
    ["/robots.txt", "Sitemap:"],
    ["/sitemap.xml", "<loc>"],
    ["/api/rss", "<rss"],
    ["/manifest.webmanifest", '"name"'],
    ["/sw.js", null],
    ["/llms.txt", "MUHDIN"],
    ["/llms-full.txt", null],
    ["/api/og", null],
    ["/api/status", '"ok":true'],
  ];
  for (const [path, marker] of checks) {
    try {
      const res = await fetch(`${BASE}${path}`);
      const body = await res.text();
      const hit = marker ? body.includes(marker) : body.length > 100;
      console.log(`${path} → ${res.status} ${hit ? "✓" : "✗ marker/isi tidak sesuai"} (${body.length} B)`);
    } catch (e) {
      console.log(`${path} → GAGAL ${(e as Error).message.slice(0, 80)}`);
    }
  }
}

const rows = await crawlHashRoutes();
const gagal = rows.filter((r) => !r.ok);
console.log(`\n=== CRAWL 68 ROUTE HASH: ${rows.length - gagal.length}/${rows.length} bersih ===`);
for (const r of rows.filter((r) => r.textLen < 60)) {
  console.log(`  [rendah] #/${r.route} textLen=${r.textLen}${r.errors.length ? " | " + r.errors.join(" | ") : ""}`);
}
for (const r of gagal) {
  console.log(`  [GAGAL] #/${r.route} — ${r.errors.join(" | ")}`);
}
await crawlLandingSSR();
await seoEndpoints();
writeFileSync("/tmp/crawl-report.json", JSON.stringify(rows, null, 2));
console.log("\nLaporan: /tmp/crawl-report.json");
