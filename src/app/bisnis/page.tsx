import type { Metadata } from "next";
import { db } from "@/lib/db";

/**
 * SMART IDENTITY PHASE 8 — Directory B2B dengan filter (ROADMAP fase 8).
 * Halaman publik: katalog merchant partner aktif (sumber MerchantPartner
 * existing — integrasi benefit/merchant existing, tanpa tabel baru) dengan
 * filter kategori/kota/tier + pencarian. Filter bekerja tanpa JS (form GET),
 * responsif penuh.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Directory B2B & Benefit Mitra — MUHDIN Indonesia",
  description: "Katalog mitra bisnis dengan benefit/discount untuk pemegang credential & KTA Digital MUHDIN Indonesia.",
};

const TIER_LABEL: Record<string, string> = { KLASIK: "Klasik", VERIFIED: "Verified", PLATINUM: "Platinum" };

export default async function BisnisDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const val = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : "");
  const q = val("q");
  const category = val("category").toUpperCase();
  const city = val("city");
  const tier = val("tier").toUpperCase();
  const sort = val("sort") || "nama";

  const merchants = await db.merchantPartner.findMany({
    where: {
      active: true,
      OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }],
      ...(category ? { category } : {}),
      ...(city ? { city: { contains: city } } : {}),
      ...(q ? { OR: [{ name: { contains: q } }, { description: { contains: q } }] } : {}),
    },
    orderBy: sort === "terbaru" ? { createdAt: "desc" } : sort === "kategori" ? [{ category: "asc" }, { name: "asc" }] : { name: "asc" },
  });
  const TIER_ORDER = ["KLASIK", "VERIFIED", "PLATINUM"];
  const tierIdx = TIER_ORDER.indexOf(tier);
  const items = merchants.filter((m) => tierIdx < 0 || TIER_ORDER.indexOf(m.minTier) >= tierIdx);
  const all = await db.merchantPartner.findMany({ where: { active: true }, select: { city: true, category: true } });
  const cities = [...new Set(all.map((m) => m.city).filter(Boolean))].sort();
  const categories = [...new Set(all.map((m) => m.category))].sort();

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-xs font-semibold transition ${active ? "border-emerald-600 bg-emerald-600 text-white" : "border-border bg-card text-foreground hover:border-emerald-500"}`;

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <header className="rounded-xl border bg-gradient-to-br from-emerald-50 to-white p-6 dark:from-emerald-950/40 dark:to-transparent">
        <p className="text-xs font-extrabold uppercase tracking-[0.15em] text-emerald-700 dark:text-emerald-300">
          Benefit &amp; Business Network — PHASE 8
        </p>
        <h1 className="mt-1 text-2xl font-black sm:text-3xl">Directory B2B &amp; Benefit Mitra</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Mitra bisnis yang memberi benefit/discount khusus pemegang credential MUHDIN &amp; KTA Digital. Tebus dengan
          nomor credential (MUH-…) atau kartu KTA di mitra; tier kartu poin menentukan eligibility offer — poin tidak
          menggantikan izin usaha.
        </p>
      </header>

      {/* FILTER — form GET, tanpa JS */}
      <form method="get" className="mt-5 grid gap-2 sm:grid-cols-[1fr_auto]">
        <input
          name="q"
          defaultValue={q}
          placeholder="Cari mitra / deskripsi…"
          className="rounded-md border bg-card px-3 py-2 text-sm"
          aria-label="Cari mitra"
        />
        <input type="hidden" name="category" value={category} />
        <input type="hidden" name="city" value={city} />
        <input type="hidden" name="tier" value={tier} />
        <select name="sort" defaultValue={sort} className="rounded-md border bg-card px-3 py-2 text-sm" aria-label="Urutkan">
          <option value="nama">Urut: nama</option>
          <option value="kategori">Urut: kategori</option>
          <option value="terbaru">Urut: terbaru</option>
        </select>
        <button className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-bold text-white sm:col-span-2">Terapkan filter</button>
      </form>

      {/* CHIPS FILTER */}
      <div className="mt-4 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold uppercase text-muted-foreground">Kategori:</span>
          <a href={`/bisnis?q=${encodeURIComponent(q)}&city=${encodeURIComponent(city)}&tier=${tier}&sort=${sort}`} className={chip(!category)}>Semua</a>
          {categories.map((c) => (
            <a key={c} href={`/bisnis?q=${encodeURIComponent(q)}&category=${c}&city=${encodeURIComponent(city)}&tier=${tier}&sort=${sort}`} className={chip(category === c)}>{c}</a>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold uppercase text-muted-foreground">Kota:</span>
          <a href={`/bisnis?q=${encodeURIComponent(q)}&category=${category}&tier=${tier}&sort=${sort}`} className={chip(!city)}>Semua</a>
          {cities.map((c) => (
            <a key={c} href={`/bisnis?q=${encodeURIComponent(q)}&category=${category}&city=${encodeURIComponent(c)}&tier=${tier}&sort=${sort}`} className={chip(city === c)}>{c}</a>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold uppercase text-muted-foreground">Tier minimal kartu:</span>
          <a href={`/bisnis?q=${encodeURIComponent(q)}&category=${category}&city=${encodeURIComponent(city)}&sort=${sort}`} className={chip(!tier)}>Semua</a>
          {TIER_ORDER.map((t) => (
            <a key={t} href={`/bisnis?q=${encodeURIComponent(q)}&category=${category}&city=${encodeURIComponent(city)}&tier=${t}&sort=${sort}`} className={chip(tier === t)}>{TIER_LABEL[t]}+</a>
          ))}
        </div>
      </div>

      {/* HASIL */}
      <p className="mt-5 text-xs text-muted-foreground">{items.length} mitra ditemukan</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {items.map((m) => (
          <article key={m.id} className="flex flex-col rounded-xl border bg-card p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-base font-bold">{m.name}</h2>
              <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">{m.category}</span>
            </div>
            {m.discountText && <p className="mt-1.5 text-sm font-bold text-emerald-700 dark:text-emerald-300">{m.discountText}</p>}
            {m.description && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{m.description}</p>}
            <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
              {m.city && <div>📍 {m.city}{m.address ? ` — ${m.address}` : ""}</div>}
              {m.phone && <div>☎ {m.phone}</div>}
              <div>Tier minimal: <b>{TIER_LABEL[m.minTier] ?? m.minTier}</b></div>
            </dl>
          </article>
        ))}
      </div>
      {!items.length && (
        <p className="mt-6 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          Tidak ada mitra pada filter ini — coba longgarkan kategori/kota/tier.
        </p>
      )}
    </main>
  );
}
