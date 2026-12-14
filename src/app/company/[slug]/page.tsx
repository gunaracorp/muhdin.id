import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getPublicProfile, VERIFY_LABELS } from "@/lib/identity/public-profile";

/**
 * SMART IDENTITY PHASE 5 — Trust Passport 360°: profil publik perusahaan
 * (ARCHITECTURE §7). SSR + SEO (profil publik BOLEH terindeks — berbeda dari
 * /verify/c yang noindex). Tingkat transparansi diatur privacy settings;
 * status verifikasi (Self Declared → Verified by MUHDIN) ditampilkan per blok
 * dengan sumber/waktu/metode/petugas. Keanggotaan ≠ izin tetap blok terpisah.
 */
export const dynamic = "force-dynamic";

const LEVEL_STYLE: Record<string, string> = {
  VERIFIED: "bg-emerald-600",
  SELF_DECLARED: "bg-blue-600",
  UNVERIFIED: "bg-slate-500",
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = await getPublicProfile(db, slug);
  if (!p) return { title: "Perusahaan tidak ditemukan — MUHDIN Indonesia" };
  return {
    title: `${p.name} — Trust Passport | MUHDIN Indonesia`,
    description: p.about?.slice(0, 150) || `Profil resmi ${p.name} (${p.legalEntity}) di MUHDIN Indonesia — status keanggotaan & verifikasi izin ${VERIFY_LABELS[p.verification.overall.level]}.`,
  };
}

export default async function CompanyPublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await getPublicProfile(db, slug);
  if (!p) notFound();
  const ov = p.verification.overall;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      {/* HERO + LEVEL VERIFIKASI KESELURUHAN */}
      <header className="rounded-xl border bg-gradient-to-br from-emerald-50 to-white p-6 dark:from-emerald-950/40 dark:to-transparent">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs uppercase tracking-wide text-muted-foreground">Trust Passport 360° · MUHDIN INDONESIA</div>
            <h1 className="mt-1 text-2xl font-extrabold">{p.name}</h1>
            <div className="mt-1 text-sm text-muted-foreground">
              {p.legalEntity} {p.city ? `· ${p.city}` : ""}{p.province ? `, ${p.province}` : ""}
            </div>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold text-white ${LEVEL_STYLE[ov.level]}`}>{ov.label}</span>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <Trace t="Sumber" v={ov.source} />
          <Trace t="Metode" v={ov.method} />
          <Trace t="Petugas" v={ov.officer} />
          <Trace t="Waktu" v={ov.at ?? "—"} />
        </dl>
      </header>

      {p.about && <section className="mt-6 rounded-xl border p-5 text-sm leading-relaxed">{p.about}</section>}

      {/* KONTAK */}
      {(p.contacts.web || p.contacts.phone || p.contacts.email) && (
        <section className="mt-4 rounded-xl border p-5">
          <h2 className="text-sm font-bold">Kontak Resmi</h2>
          <div className="mt-2 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
            {p.contacts.web && <div>🌐 <a className="underline" href={p.contacts.web} rel="nofollow">{p.contacts.web}</a></div>}
            {p.contacts.phone && <div>📞 {p.contacts.phone}</div>}
            {p.contacts.email && <div>✉️ {p.contacts.email}</div>}
          </div>
        </section>
      )}

      {/* BLOK KEANGGOTAAN — TERPISAH DARI IZIN */}
      {p.verification.membership && (
        <section className="mt-4 rounded-xl border p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">Keanggotaan</h2>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold text-white ${LEVEL_STYLE[p.verification.membership.level]}`}>{p.verification.membership.label}</span>
          </div>
          {p.membership ? (
            <>
              <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                <Field label="Kategori" value={p.membership.category} />
                <Field label="Status" value={p.membership.status} />
                <Field label="Nomor" value={p.membership.numberMasked} mono />
              </div>
              <Trace className="mt-3" t="Sumber/waktu" v={`${p.verification.membership.source} · ${p.verification.membership.at ?? "—"} · ${p.verification.membership.method}`} />
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Data keanggotaan disembunyikan pengaturan privasi perusahaan.</p>
          )}
        </section>
      )}

      {/* BLOK IZIN — TERPISAH DARI KEANGGOTAAN + TAUT PINDAI IZIN 360° */}
      {p.verification.licenses && (
        <section className="mt-4 rounded-xl border p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">Izin Usaha</h2>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold text-white ${LEVEL_STYLE[p.verification.licenses.level]}`}>{p.verification.licenses.label}</span>
          </div>
          {p.licenses.length ? (
            <ul className="mt-3 space-y-2">
              {p.licenses.map((l) => (
                <li key={l.type} className="grid grid-cols-4 gap-2 rounded-lg border p-2 text-xs">
                  <span className="font-bold">{l.type}</span>
                  <span className="font-mono">{l.numberMasked || "—"}</span>
                  <span>{l.verifyStatus}</span>
                  <span className="text-muted-foreground">{l.validUntil ? `s.d. ${l.validUntil}` : "tanpa tanggal"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Data izin disembunyikan pengaturan privasi perusahaan.</p>
          )}
          <div className="mt-3 flex items-center justify-between text-xs">
            <Trace t="Sumber/waktu" v={`${p.verification.licenses.source} · ${p.verification.licenses.at ?? "—"} · ${p.verification.licenses.method}`} />
            <a className="font-semibold text-emerald-700 underline dark:text-emerald-300" href="/#pindai-izin">Periksa via Pindai Izin 360° →</a>
          </div>
        </section>
      )}

      {/* STATS + PERSON (sesuai transparansi) */}
      {p.show.stats && (p.stats.activeCards > 0 || p.persons.length > 0) && (
        <section className="mt-4 grid grid-cols-2 gap-4">
          {p.stats.activeCards > 0 && (
            <div className="rounded-xl border p-5 text-center">
              <div className="text-2xl font-extrabold">{p.stats.activeCards}</div>
              <div className="text-xs text-muted-foreground">kartu keanggotaan aktif</div>
            </div>
          )}
          {p.persons.length > 0 && (
            <div className="rounded-xl border p-5">
              <div className="text-2xl font-extrabold">{p.persons.length}</div>
              <div className="text-xs text-muted-foreground">personil terdaftar (inisial)</div>
              <div className="mt-2 flex flex-wrap gap-1">
                {p.persons.slice(0, 8).map((per, i) => (
                  <span key={`${per.initials}-${i}`} className="rounded bg-muted px-2 py-0.5 text-[11px]" title={`${per.position} · ${per.category}`}>{per.initials}</span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <footer className="mt-8 text-center text-xs text-muted-foreground">
        Profil ini menampilkan data sesuai pengaturan transparansi perusahaan ·
        Verifikasi data disajikan dengan sumber, waktu, metode, dan petugas · MUHDIN INDONESIA — Trusted Pilgrim Ecosystem
      </footer>
    </main>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={mono ? "font-mono text-sm" : "text-sm font-semibold"}>{value || "—"}</div>
    </div>
  );
}

function Trace({ t, v, className }: { t: string; v: string; className?: string }) {
  return (
    <div className={className}>
      <span className="text-muted-foreground">{t}: </span>
      <span>{v || "—"}</span>
    </div>
  );
}
