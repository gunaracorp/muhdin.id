"use client";

/**
 * Task 56 (v15.8.0) — KUN «KAMPUNG UMROH NUSANTARA» — Halaman program (bagian 2).
 *
 * KunMadinahView (#/kun-madinah) · KunDigitalView (#/kun-digital) ·
 * KunKemitraanView (#/kun-kemitraan). Shell p0-shared — RTL & dark-mode aman.
 * Konten persis instruksi owner: Madinah «Sekitar Pintu 338»; digital =
 * «Termasuk Menyiapkan Konectivitas, Kolaborasi dan Integrasi Digital».
 */
import { Icon } from "@/components/site/icon";
import { Reveal } from "@/components/site/reveal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { navigate } from "@/hooks/use-hash-route";
import { TrustCallout, TrustHero, TrustSection } from "@/components/views/p0-shared";
import { BRAND } from "@/lib/constants";
import { KunBoard } from "@/components/views/kun-view";

/* ================= KUN MADINAH — #/kun-madinah ================= */
export function KunMadinahView() {
  const { t } = useT();
  const whys = ["w1", "w2", "w3", "w4", "w5"] as const;
  const facs = ["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8"] as const;
  const facIcons = ["building-2", "utensils", "scroll-text", "download", "stethoscope", "graduation-cap", "bus", "users"] as const;

  return (
    <div className="bg-forest-deep text-white">
      <TrustHero eyebrow={t("kun.madinah.eyebrow")} title={t("kun.madinah.title")} subtitle={t("kun.madinah.heroDesc")} />

      <div className="mx-auto max-w-5xl space-y-10 px-4 py-12 sm:px-6">
        <Reveal>
          <div className="rounded-2xl border border-gold/40 bg-gold/10 p-6 text-center">
            <Badge className="border border-gold/50 bg-gold/15 px-3 py-1 text-[10px] font-bold tracking-[0.25em] text-gold-soft">
              {t("kun.madinah.locBadge")}
            </Badge>
            <p className="mt-3 text-lg font-extrabold text-gold sm:text-xl">{t("kun.madinah.locPoint")}</p>
            <p className="mx-auto mt-2 max-w-3xl text-sm leading-relaxed text-emerald-100/85">{t("kun.madinah.locDesc")}</p>
          </div>
        </Reveal>

        <TrustSection icon="target" title={t("kun.madinah.whyTitle")}>
          <ul className="space-y-2.5">
            {whys.map((w, i) => (
              <Reveal key={w} delay={0.04 * i}>
                <li className="flex items-start gap-2.5 rounded-xl border border-gold/20 bg-white/5 p-3.5 text-sm text-emerald-100/85">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gold/15 text-[11px] font-black text-gold">{i + 1}</span>
                  {t(`kun.madinah.${w}`)}
                </li>
              </Reveal>
            ))}
          </ul>
        </TrustSection>

        <TrustSection icon="building-2" title={t("kun.madinah.facTitle")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {facs.map((f, i) => (
              <Reveal key={f} delay={0.04 * i}>
                <div className="flex h-full items-center gap-2.5 rounded-xl border border-gold/25 bg-white/5 p-4 text-sm text-emerald-100/85">
                  <Icon name={facIcons[i]} className="h-4 w-4 shrink-0 text-gold" aria-hidden />
                  {t(`kun.madinah.${f}`)}
                </div>
              </Reveal>
            ))}
          </div>
        </TrustSection>

        <TrustSection icon="git-merge" title={t("kun.madinah.syncTitle")} desc={t("kun.madinah.syncDesc")}>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" onClick={() => navigate("kun-digital")} className="h-12 bg-gold px-6 text-xs font-extrabold tracking-widest text-forest-deep hover:bg-gold-soft sm:text-sm">
              {t("kun.madinah.ctaSync")}
              <Icon name="arrow-right" className="ms-2 h-4 w-4" aria-hidden />
            </Button>
          </div>
        </TrustSection>

        <TrustCallout tone="amber" icon="info" title={t("kun.madinah.noteTitle")}>
          {t("kun.madinah.note")}
        </TrustCallout>

        <div className="flex flex-wrap justify-center gap-3 pb-4">
          <Button size="lg" variant="ghost" onClick={() => navigate("kun")} className="h-12 border border-gold/50 px-6 text-xs font-extrabold tracking-widest text-gold hover:bg-gold/10 sm:text-sm">
            {t("kun.hub.title")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ================= KUN DIGITAL — #/kun-digital ================= */
export function KunDigitalView() {
  const { t } = useT();
  const pillars = [
    { key: "k", icon: "wifi", items: ["k1", "k2", "k3", "k4"] },
    { key: "c", icon: "git-merge", items: ["c1", "c2", "c3", "c4"] },
    { key: "i", icon: "database-zap", items: ["i1", "i2", "i3", "i4", "i5"] },
  ] as const;
  const itemIcons = ["cable", "gauge", "server", "satellite", "webhook", "handshake", "wallet", "landmark", "smartphone", "id-card", "brain-circuit", "message-circle", "shield-check"] as const;
  let iconCursor = 0;
  const nextIcon = () => itemIcons[iconCursor++ % itemIcons.length];

  const roadmap = ["rd1", "rd2", "rd3", "rd4"] as const;

  return (
    <div className="bg-forest-deep text-white">
      <TrustHero eyebrow={t("kun.digital.eyebrow")} title={t("kun.digital.title")} subtitle={t("kun.digital.heroDesc")} />

      <div className="mx-auto max-w-5xl space-y-10 px-4 py-12 sm:px-6">
        {pillars.map((p) => (
          <TrustSection key={p.key} icon={p.icon} title={t(`kun.digital.${p.key}Title`)} desc={t(`kun.digital.${p.key}Desc`)}>
            <ul className="space-y-2.5">
              {p.items.map((item, idx) => (
                <Reveal key={item} delay={0.04 * idx}>
                  <li className="flex items-start gap-2.5 rounded-xl border border-gold/20 bg-white/5 p-3.5 text-sm text-emerald-100/85">
                    <Icon name={nextIcon()} className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
                    {t(`kun.digital.${item}`)}
                  </li>
                </Reveal>
              ))}
            </ul>
          </TrustSection>
        ))}

        <TrustSection icon="gauge" title={t("kun.digital.rdTitle")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {roadmap.map((r, i) => (
              <Reveal key={r} delay={0.05 * i}>
                <div className="flex h-full items-center gap-3 rounded-xl border border-gold/25 bg-forest-deep/60 p-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gold text-sm font-black text-forest-deep">{i + 1}</span>
                  <p className="text-sm font-bold text-emerald-100/90">{t(`kun.digital.${r}`)}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </TrustSection>

        <TrustCallout tone="gold" icon="lock" title={t("kun.digital.secTitle")}>
          {t("kun.digital.secDesc")}
        </TrustCallout>

        <div className="flex flex-wrap justify-center gap-3 pb-4">
          <Button size="lg" onClick={() => navigate("daftar")} className="h-12 bg-gold px-6 text-xs font-extrabold tracking-widest text-forest-deep hover:bg-gold-soft sm:text-sm">
            {t("kun.digital.ctaDaftar")}
          </Button>
          <Button size="lg" variant="ghost" onClick={() => navigate("kun")} className="h-12 border border-gold/50 px-6 text-xs font-extrabold tracking-widest text-gold hover:bg-gold/10 sm:text-sm">
            {t("kun.hub.title")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ================= KUN KEMITRAAN — #/kun-kemitraan ================= */
export function KunKemitraanView() {
  const { t } = useT();
  const roles = [
    { key: "rKmu", icon: "landmark" },
    { key: "rKem", icon: "scale" },
    { key: "rBpkh", icon: "building-2" },
    { key: "rDan", icon: "trending-up" },
    { key: "rBait", icon: "home" },
    { key: "rMuhdin", icon: "shield-check" },
    { key: "rPpiu", icon: "users" },
  ] as const;
  const flows = ["flow1", "flow2", "flow3", "flow4", "flow5", "flow6"] as const;
  const targets = ["tg1", "tg2", "tg3", "tg4", "tg5", "tg6"] as const;
  const benefits = [
    { key: "bJamaah", icon: "heart-handshake" },
    { key: "bPpiu", icon: "handshake" },
    { key: "bMuhdin", icon: "shield-check" },
    { key: "bBpkh", icon: "banknote" },
    { key: "bNegara", icon: "landmark" },
    { key: "bUmkm", icon: "utensils" },
  ] as const;

  return (
    <div className="bg-forest-deep text-white">
      <TrustHero eyebrow={t("kun.kemitraan.eyebrow")} title={t("kun.kemitraan.title")} subtitle={t("kun.kemitraan.heroDesc")} />

      <div className="mx-auto max-w-5xl space-y-10 px-4 py-12 sm:px-6">
        {/* Papan sinergi ekosistem */}
        <KunBoard src="/images/kun/kun-ekosistem-indonesia.jpg" captionKey="kun.gallery.g2" />
        <div className="grid gap-4 sm:grid-cols-2">
          <KunBoard src="/images/kun/kun-bpkh-limited-profil.jpg" captionKey="kun.gallery.g3" />
          <KunBoard src="/images/kun/kun-bait-jamaah-plan.jpg" captionKey="kun.gallery.g4" />
        </div>

        {/* Peran stakeholder */}
        <TrustSection icon="handshake" title={t("kun.kemitraan.roleTitle")}>
          <div className="grid gap-4 sm:grid-cols-2">
            {roles.map((r, i) => (
              <Reveal key={r.key} delay={0.04 * i}>
                <div className="h-full rounded-2xl border border-gold/30 bg-white/5 p-5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold/15 text-gold">
                      <Icon name={r.icon} className="h-4.5 w-4.5" strokeWidth={1.7} aria-hidden />
                    </span>
                    <p className="text-sm font-extrabold text-gold sm:text-base">{t(`kun.kemitraan.${r.key}T`)}</p>
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-emerald-100/80">{t(`kun.kemitraan.${r.key}D`)}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </TrustSection>

        {/* Alur sinergi */}
        <TrustSection icon="workflow" title={t("kun.kemitraan.flowTitle")} desc={t("kun.kemitraan.flowDesc")}>
          <ol className="space-y-2.5">
            {flows.map((f, i) => (
              <Reveal key={f} delay={0.04 * i}>
                <li className="flex items-start gap-3 rounded-xl border border-gold/20 bg-white/5 p-3.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold text-xs font-black text-forest-deep">{i + 1}</span>
                  <span className="text-sm text-emerald-100/85">{t(`kun.kemitraan.${f}`)}</span>
                </li>
              </Reveal>
            ))}
          </ol>
        </TrustSection>

        {/* Pendanaan */}
        <TrustSection icon="banknote" title={t("kun.kemitraan.fundTitle")}>
          <p className="text-sm leading-relaxed text-emerald-100/85">{t("kun.kemitraan.fundDesc")}</p>
        </TrustSection>

        {/* Target ekosistem */}
        <TrustSection icon="bar-chart-3" title={t("kun.kemitraan.targetsTitle")} desc={t("kun.kemitraan.targetsDesc")}>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {targets.map((g, i) => (
              <Reveal key={g} delay={0.04 * i} className="sm:col-span-1">
                <li className="flex h-full items-center gap-2.5 rounded-xl border border-gold/20 bg-forest-deep/60 p-3.5 text-sm font-bold text-gold-soft">
                  <Icon name="trending-up" className="h-4 w-4 shrink-0 text-gold" aria-hidden />
                  {t(`kun.kemitraan.${g}`)}
                </li>
              </Reveal>
            ))}
          </ul>
          <p className="mt-2 text-xs italic text-emerald-100/60">{t("kun.roadmap.fNote")}</p>
        </TrustSection>

        {/* Konteks investasi */}
        <TrustSection icon="wallet" title={t("kun.kemitraan.investTitle")}>
          <p className="text-sm leading-relaxed text-emerald-100/85">{t("kun.kemitraan.investDesc")}</p>
        </TrustSection>

        {/* Manfaat */}
        <TrustSection icon="sparkles" title={t("kun.kemitraan.benefitTitle")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {benefits.map((b, i) => (
              <Reveal key={b.key} delay={0.04 * i}>
                <div className="flex h-full items-start gap-2.5 rounded-xl border border-gold/20 bg-white/5 p-4 text-sm text-emerald-100/85">
                  <Icon name={b.icon} className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
                  {t(`kun.kemitraan.${b.key}`)}
                </div>
              </Reveal>
            ))}
          </div>
        </TrustSection>

        {/* CTA */}
        <Reveal>
          <div className="rounded-2xl border border-gold/40 bg-gold/10 p-6 text-center">
            <p className="text-lg font-extrabold text-gold sm:text-xl">{t("kun.kemitraan.ctaTitle")}</p>
            <p className="mx-auto mt-2 max-w-3xl text-sm leading-relaxed text-emerald-100/85">{t("kun.kemitraan.ctaDesc")}</p>
            <p className="mt-1 text-xs italic text-emerald-100/60">{t("kun.kemitraan.docNote")}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <Button size="lg" asChild className="h-12 bg-gold px-6 text-xs font-extrabold tracking-widest text-forest-deep hover:bg-gold-soft sm:text-sm">
                <a href={`https://wa.me/${BRAND.whatsappIntl}`} target="_blank" rel="noopener noreferrer">
                  {t("kun.kemitraan.ctaWA")}
                  <Icon name="message-circle" className="ms-2 h-4 w-4" aria-hidden />
                </a>
              </Button>
              <Button size="lg" variant="ghost" onClick={() => navigate("daftar")} className="h-12 border border-gold/50 px-6 text-xs font-extrabold tracking-widest text-gold hover:bg-gold/10 sm:text-sm">
                {t("kun.kemitraan.ctaDaftar")}
              </Button>
            </div>
          </div>
        </Reveal>

        <div className="flex justify-center pb-4">
          <Badge className="border border-gold/40 bg-white/5 px-3 py-1 text-[10px] font-bold tracking-[0.2em] text-gold-soft">
            {t("kun.kemitraan.conceptBadge")}
          </Badge>
        </div>
      </div>
    </div>
  );
}
