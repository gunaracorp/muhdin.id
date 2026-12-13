"use client";

/**
 * Task 56 (v15.8.0) — KUN «KAMPUNG UMROH NUSANTARA» — Halaman program.
 *
 * Bagian 1: KunView (hub #/kun) + KunMekkahView (#/kun-mekkah).
 * Bagian 2 (Madinah/Digital/Kemitraan) ada di kun-pages.tsx.
 *
 * Seluruh teks via kamus "kun" (id/en/ar) — sumber konten: papan konsep resmi
 * owner Desember 2026 (kawasan Ajyad–Jabal Umar 0–400 m, Madinah Pintu 338,
 * konectivitas/kolaborasi/integrasi digital). Angka ditandai KONSEP.
 * Shell bersama p0-shared — RTL-aman & dark-mode-aman.
 */
import { Icon } from "@/components/site/icon";
import { Reveal } from "@/components/site/reveal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { navigate } from "@/hooks/use-hash-route";
import { TrustCallout, TrustHero, TrustSection } from "@/components/views/p0-shared";
import { cn } from "@/lib/utils";

/* Papan konsep (galeri) — klik membuka gambar penuh. */
export function KunBoard({ src, captionKey, className }: { src: string; captionKey: string; className?: string }) {
  const { t } = useT();
  return (
    <Reveal className={cn("group relative overflow-hidden rounded-2xl border border-gold/30 bg-white/5 shadow-lg", className)}>
      <a href={src} target="_blank" rel="noopener noreferrer" aria-label={t(captionKey)}>
        <img
          src={src}
          alt={t(captionKey)}
          loading="lazy"
          className="max-w-full transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-forest-deep/95 to-transparent px-4 pb-3 pt-10 text-xs font-bold text-gold-soft">
          <Icon name="external-link" className="h-3.5 w-3.5" aria-hidden />
          {t(captionKey)}
        </span>
      </a>
    </Reveal>
  );
}

/* Kartu titik program kecil (ikon + label + poin + deskripsi). */
function KunPoint({
  icon,
  label,
  point,
  desc,
  to,
  cta,
}: {
  icon: string;
  label: string;
  point: string;
  desc: string;
  to?: string;
  cta?: string;
}) {
  const { t } = useT();
  return (
    <div className="flex h-full flex-col rounded-2xl border border-gold/30 bg-white/5 p-5 shadow-md transition-colors hover:border-gold/60">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold/15 text-gold">
          <Icon name={icon} className="h-4.5 w-4.5" strokeWidth={1.7} aria-hidden />
        </span>
        <span className="text-xs font-extrabold tracking-[0.22em] text-gold-soft">{label}</span>
      </div>
      <p className="mt-3 text-sm font-extrabold leading-snug text-white sm:text-base">{point}</p>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-emerald-100/80">{desc}</p>
      {to && cta && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => navigate(to)}
          className="mt-3 w-fit border border-gold/40 px-3 text-[11px] font-bold text-gold hover:bg-gold/10 hover:text-gold"
        >
          {cta}
          <Icon name="chevron-right" className="ms-1 h-3.5 w-3.5" aria-hidden />
        </Button>
      )}
    </div>
  );
}

/* Angka program besar. */
function KunStat({ icon, value, label }: { icon: string; value: string; label: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-gold/25 bg-forest-deep/60 p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold/15 text-gold">
        <Icon name={icon} className="h-5 w-5" strokeWidth={1.6} aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-extrabold text-gold-soft sm:text-base">{value}</p>
        <p className="text-xs text-emerald-100/70">{label}</p>
      </div>
    </div>
  );
}

/* Baris tahapan roadmap. */
export function KunPhases({ compact = false }: { compact?: boolean }) {
  const { t } = useT();
  const phases = ["f1", "f2", "f3", "f4", "f5"] as const;
  return (
    <div className="space-y-3">
      {phases.map((p, i) => (
        <Reveal key={p} delay={0.04 * i}>
          <div className="flex items-start gap-3 rounded-2xl border border-gold/25 bg-white/5 p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold text-sm font-black text-forest-deep shadow">
              {2026 + i}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-white sm:text-base">{t(`kun.roadmap.${p}t`)}</p>
              <p className="mt-1 text-sm leading-relaxed text-emerald-100/75">{t(`kun.roadmap.${p}d`)}</p>
            </div>
          </div>
        </Reveal>
      ))}
      {!compact && <p className="mt-1 text-xs italic text-emerald-100/60">{t("kun.roadmap.fNote")}</p>}
    </div>
  );
}

/* ================= KUN HUB — #/kun ================= */
export function KunView() {
  const { t } = useT();

  const stats = [
    { icon: "users", value: t("kun.hub.numJamaahVal"), label: t("kun.hub.numbersTitle") },
    { icon: "map", value: t("kun.hub.numKawasanVal"), label: t("kun.hub.numbersTitle") },
    { icon: "workflow", value: t("kun.hub.numLayananVal"), label: t("kun.hub.numbersTitle") },
    { icon: "smartphone", value: t("kun.hub.numDigitalVal"), label: t("kun.hub.numbersTitle") },
  ] as const;

  const pages = [
    { to: "kun-mekkah", icon: "building-2", title: t("kun.makkah.eyebrow"), desc: t("kun.hub.pageMakkaDesc"), cta: t("kun.hub.ctaMakka") },
    { to: "kun-madinah", icon: "map-pin", title: t("kun.madinah.eyebrow"), desc: t("kun.hub.pageMadinaDesc"), cta: t("kun.hub.ctaMadina") },
    { to: "kun-digital", icon: "wifi", title: t("kun.digital.eyebrow"), desc: t("kun.hub.pageDigitalDesc"), cta: t("kun.hub.ctaDigital") },
    { to: "kun-kemitraan", icon: "handshake", title: t("kun.kemitraan.eyebrow"), desc: t("kun.hub.pagePartnerDesc"), cta: t("kun.hub.ctaMitra") },
  ] as const;

  const stakeholders = ["stKmu", "stKemenag", "stBpkh", "stDanantara", "stBait", "stMuhdin", "stPpiu"] as const;
  const stIcons = ["landmark", "scale", "building-2", "trending-up", "home", "shield-check", "users"] as const;

  const boards = [
    { src: "/images/kun/kun-konsep-muhdin.jpg", key: "kun.gallery.g1" },
    { src: "/images/kun/kun-ekosistem-indonesia.jpg", key: "kun.gallery.g2" },
    { src: "/images/kun/kun-bpkh-limited-profil.jpg", key: "kun.gallery.g3" },
    { src: "/images/kun/kun-bait-jamaah-plan.jpg", key: "kun.gallery.g4" },
    { src: "/images/kun/kun-jarak-ajyad.jpg", key: "kun.gallery.g5" },
  ] as const;

  return (
    <div className="bg-forest-deep text-white">
      <TrustHero
        eyebrow={t("kun.hub.eyebrow")}
        title={t("kun.hub.title")}
        subtitle={t("kun.hub.subtitle")}
      />

      <div className="mx-auto max-w-5xl space-y-10 px-4 py-12 sm:px-6">
        {/* Kaligrafi KUN fa-yakun */}
        <Reveal>
          <div className="rounded-2xl border border-gold/40 bg-gold/10 p-6 text-center">
            <p className="font-amiri text-3xl font-bold text-gold sm:text-4xl" dir="rtl">
              كُنْ فَيَكُون
            </p>
            <p className="mx-auto mt-3 max-w-3xl text-sm leading-relaxed text-emerald-100/85 sm:text-base">
              {t("kun.hub.kunFaYakun")}
            </p>
          </div>
        </Reveal>

        {/* Tiga titik program — teks persis instruksi owner */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Reveal><KunPoint icon="map" label={t("kun.hub.makkaLabel")} point={t("kun.hub.makkaPoint")} desc={t("kun.hub.makkaDesc")} to="kun-mekkah" cta={t("kun.hub.ctaMakka")} /></Reveal>
          <Reveal delay={0.06}><KunPoint icon="map-pin" label={t("kun.hub.madinaLabel")} point={t("kun.hub.madinaPoint")} desc={t("kun.hub.madinaDesc")} to="kun-madinah" cta={t("kun.hub.ctaMadina")} /></Reveal>
          <Reveal delay={0.12}><KunPoint icon="wifi" label={t("kun.hub.digitalLabel")} point={t("kun.hub.digitalPoint")} desc={t("kun.hub.digitalDesc")} to="kun-digital" cta={t("kun.hub.ctaDigital")} /></Reveal>
        </div>

        {/* Angka program */}
        <TrustSection icon="bar-chart-3" title={t("kun.hub.numbersTitle")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {stats.map((s) => (
              <KunStat key={s.value} icon={s.icon} value={s.value} label={s.label} />
            ))}
          </div>
        </TrustSection>

        {/* Visi */}
        <TrustCallout tone="gold" icon="sparkles" title={t("kun.hub.visionTitle")}>
          {t("kun.hub.vision")}
        </TrustCallout>

        {/* Empat pilar halaman */}
        <TrustSection icon="grid-3x3" title={t("kun.hub.pagesTitle")}>
          <div className="grid gap-4 sm:grid-cols-2">
            {pages.map((p, i) => (
              <Reveal key={p.to} delay={0.05 * i}>
                <KunPoint icon={p.icon} label={p.title} point={p.cta} desc={p.desc} to={p.to} cta={p.cta} />
              </Reveal>
            ))}
          </div>
        </TrustSection>

        {/* Stakeholder */}
        <TrustSection icon="handshake" title={t("kun.hub.stakeholderTitle")}>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {stakeholders.map((k, i) => (
              <Reveal key={k} delay={0.04 * i} className="sm:col-span-1">
                <li className="flex h-full items-start gap-2.5 rounded-xl border border-gold/20 bg-white/5 p-3.5 text-sm text-emerald-100/85">
                  <Icon name={stIcons[i]} className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
                  <span>{t(`kun.hub.${k}`)}</span>
                </li>
              </Reveal>
            ))}
          </ul>
          <div className="mt-4">
            <Button size="lg" onClick={() => navigate("kun-kemitraan")} className="h-12 bg-gold px-6 text-xs font-extrabold tracking-widest text-forest-deep hover:bg-gold-soft sm:text-sm">
              {t("kun.hub.ctaMitra")}
              <Icon name="arrow-right" className="ms-2 h-4 w-4" aria-hidden />
            </Button>
          </div>
        </TrustSection>

        {/* Roadmap */}
        <TrustSection icon="target" title={t("kun.hub.roadmapTitle")} desc={t("kun.hub.roadmapDesc")}>
          <KunPhases compact />
        </TrustSection>

        {/* Galeri papan konsep */}
        <TrustSection icon="newspaper" title={t("kun.hub.galleryTitle")} desc={t("kun.hub.galleryDesc")}>
          <div className="grid gap-4 sm:grid-cols-2">
            {boards.map((b) => (
              <KunBoard key={b.src} src={b.src} captionKey={b.key} />
            ))}
          </div>
        </TrustSection>

        <TrustCallout tone="amber" icon="info" title={t("kun.gallery.concept")}>
          {t("kun.hub.disclaimer")}
        </TrustCallout>

        <div className="flex flex-wrap justify-center gap-3 pb-4">
          <Button size="lg" onClick={() => navigate("daftar")} className="h-12 bg-gold px-6 text-xs font-extrabold tracking-widest text-forest-deep hover:bg-gold-soft sm:text-sm">
            {t("kun.hub.ctaDaftar")}
          </Button>
          <Button size="lg" variant="ghost" onClick={() => navigate("kun-kemitraan")} className="h-12 border border-gold/50 px-6 text-xs font-extrabold tracking-widest text-gold hover:bg-gold/10 sm:text-sm">
            {t("kun.hub.ctaMitra")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ================= KUN MEKKAH — #/kun-mekkah ================= */
export function KunMekkahView() {
  const { t } = useT();

  const hotels = ["h1", "h2", "h3", "h4"] as const;
  const tupoksi = Array.from({ length: 17 }, (_, i) => `t${i + 1}`) as readonly string[];
  const menus = ["m1", "m2", "m3", "m4", "m5", "m6"] as const;
  const manfaat = ["mf1", "mf2", "mf3", "mf4", "mf5"] as const;
  const targetSteps = ["2026 · 50K", "2027 · 200K", "2028 · 400K", "2029 · 500K", "2030 · 600K"] as const;

  return (
    <div className="bg-forest-deep text-white">
      <TrustHero
        eyebrow={t("kun.makkah.eyebrow")}
        title={t("kun.makkah.title")}
        subtitle={t("kun.makkah.heroDesc")}
      />

      <div className="mx-auto max-w-5xl space-y-10 px-4 py-12 sm:px-6">
        {/* Lokasi */}
        <Reveal>
          <div className="rounded-2xl border border-gold/40 bg-gold/10 p-6 text-center">
            <Badge className="border border-gold/50 bg-gold/15 px-3 py-1 text-[10px] font-bold tracking-[0.25em] text-gold-soft">
              {t("kun.makkah.locBadge")}
            </Badge>
            <p className="mt-3 text-lg font-extrabold text-gold sm:text-xl">{t("kun.makkah.locPoint")}</p>
            <p className="mx-auto mt-2 max-w-3xl text-sm leading-relaxed text-emerald-100/85">{t("kun.makkah.locDesc")}</p>
          </div>
        </Reveal>

        <TrustCallout tone="amber" icon="info" title={t("kun.gallery.concept")}>
          {t("kun.makkah.locNote")}
        </TrustCallout>

        {/* Papan konsep utama */}
        <KunBoard src="/images/kun/kun-konsep-muhdin.jpg" captionKey="kun.gallery.g1" />
        <KunBoard src="/images/kun/kun-jarak-ajyad.jpg" captionKey="kun.gallery.g5" />

        {/* Klaster hotel */}
        <TrustSection icon="building-2" title={t("kun.makkah.hotelsTitle")} desc={t("kun.makkah.hotelsDesc")}>
          <div className="grid gap-4 sm:grid-cols-2">
            {hotels.map((h, i) => (
              <Reveal key={h} delay={0.05 * i}>
                <div className="h-full rounded-2xl border border-gold/30 bg-white/5 p-5">
                  <p className="text-sm font-extrabold text-gold sm:text-base">{t(`kun.makkah.${h}t`)}</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-emerald-100/80">{t(`kun.makkah.${h}d`)}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </TrustSection>

        {/* 17 tupoksi */}
        <TrustSection icon="workflow" title={t("kun.makkah.tupoksiTitle")} desc={t("kun.makkah.tupoksiDesc")}>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {tupoksi.map((k, i) => (
              <Reveal key={k} delay={Math.min(0.03 * i, 0.3)} className="sm:col-span-1">
                <li className="flex h-full items-start gap-2.5 rounded-xl border border-gold/20 bg-white/5 p-3.5 text-sm text-emerald-100/85">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gold/15 text-[11px] font-black text-gold">
                    {i + 1}
                  </span>
                  <span>{t(`kun.makkah.${k}`)}</span>
                </li>
              </Reveal>
            ))}
          </ul>
        </TrustSection>

        {/* Katering */}
        <TrustSection icon="utensils" title={t("kun.makkah.cateringTitle")} desc={t("kun.makkah.cateringDesc")}>
          <p className="text-xs font-bold tracking-[0.2em] text-gold-soft">{t("kun.makkah.menuTitle")} · {t("kun.makkah.menuDesc")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {menus.map((m) => (
              <span key={m} className="rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-sm font-bold text-gold-soft">
                {t(`kun.makkah.${m}`)}
              </span>
            ))}
          </div>
        </TrustSection>

        {/* Target jamaah */}
        <TrustSection icon="trending-up" title={t("kun.makkah.targetTitle")} desc={t("kun.makkah.targetDesc")}>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {targetSteps.map((s, i) => (
              <Reveal key={s} delay={0.04 * i}>
                <div className="rounded-xl border border-gold/25 bg-forest-deep/60 p-3 text-center">
                  <p className="text-[10px] font-bold tracking-widest text-emerald-100/60">{2026 + i}</p>
                  <p className="text-sm font-black text-gold sm:text-base">{s.split("· ")[1]}</p>
                </div>
              </Reveal>
            ))}
          </div>
          <p className="mt-2 text-xs italic text-emerald-100/60">{t("kun.roadmap.fNote")}</p>
        </TrustSection>

        {/* Tahapan */}
        <TrustSection icon="target" title={t("kun.makkah.phaseTitle")}>
          <KunPhases />
        </TrustSection>

        {/* Investasi + manfaat */}
        <TrustSection icon="wallet" title={t("kun.makkah.investTitle")}>
          <p className="text-sm leading-relaxed text-emerald-100/85">{t("kun.makkah.investDesc")}</p>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {manfaat.map((m, i) => (
              <Reveal key={m} delay={0.04 * i} className="sm:col-span-1">
                <div className="flex h-full items-center gap-2.5 rounded-xl border border-gold/20 bg-white/5 p-3.5 text-sm text-emerald-100/85">
                  <Icon name="check-circle-2" className="h-4 w-4 shrink-0 text-gold" aria-hidden />
                  {t(`kun.makkah.${m}`)}
                </div>
              </Reveal>
            ))}
          </div>
        </TrustSection>

        <div className="flex flex-wrap justify-center gap-3 pb-4">
          <Button size="lg" onClick={() => navigate("kun-madinah")} variant="ghost" className="h-12 border border-gold/50 px-6 text-xs font-extrabold tracking-widest text-gold hover:bg-gold/10 sm:text-sm">
            {t("kun.hub.ctaMadina")}
            <Icon name="arrow-right" className="ms-2 h-4 w-4" aria-hidden />
          </Button>
          <Button size="lg" onClick={() => navigate("kun-kemitraan")} className="h-12 bg-gold px-6 text-xs font-extrabold tracking-widest text-forest-deep hover:bg-gold-soft sm:text-sm">
            {t("kun.hub.ctaMitra")}
          </Button>
        </div>
      </div>
    </div>
  );
}
