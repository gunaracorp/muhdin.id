"use client";

import { useT, LOCALES, type Locale } from "@/lib/i18n";
import { Flag } from "@/components/site/flags";
import { Icon } from "@/components/site/icon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/**
 * v15.6.0 — Pemilih bahasa (Indonesia / English / العربية) dengan bendera SVG
 * inline (bukan emoji): tampil identik di Windows, Android, iOS, dan headless.
 *
 * Varian:
 *  - desktop : trigger pill + dropdown kaya (bendera + nama asli + subnama).
 *  - mobile  : grid 3 tombol besar (di dalam Sheet).
 *  - compact : bar bendera bulat ringkas, SELALU TERLIHAT — navbar < xl
 *              (beranda mobile) & footer. Satu klik langsung ganti bahasa.
 *
 * Semua varian dipakai di Navbar & Footer; a11y: role group + aria-pressed /
 * aria-current, label dari t("common.ariaLanguage").
 */
export function LocaleSwitcher({
  variant = "desktop",
  onDark = false,
}: {
  variant?: "desktop" | "mobile" | "compact";
  /** true = trigger di atas latar gelap (navbar transparan / footer) → teks terang */
  onDark?: boolean;
}) {
  const { locale, setLocale, t } = useT();
  const active = LOCALES.find((l) => l.code === locale) ?? LOCALES[0];

  /* ---------- compact: bar bendera selalu terlihat (navbar mobile + footer) ---------- */
  if (variant === "compact") {
    return (
      <div
        role="group"
        aria-label={t("common.language")}
        className={cn(
          "flex items-center gap-1 rounded-full border p-1 backdrop-blur-sm",
          onDark ? "border-white/20 bg-white/10" : "border-border bg-background/70 shadow-sm"
        )}
      >
        {LOCALES.map((l) => {
          const isActive = locale === l.code;
          return (
            <button
              key={l.code}
              type="button"
              onClick={() => setLocale(l.code as Locale)}
              aria-pressed={isActive}
              aria-label={l.native}
              title={l.native}
              className={cn(
                "grid place-items-center rounded-full transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                isActive
                  ? "h-8 w-8 ring-2 ring-gold shadow-[0_0_12px_-2px] shadow-gold/60 scale-100"
                  : "h-7 w-7 opacity-60 hover:opacity-100 hover:scale-110 active:scale-95"
              )}
            >
              <Flag code={l.code as Locale} size={isActive ? 22 : 18} />
            </button>
          );
        })}
      </div>
    );
  }

  /* ---------- mobile: grid besar di dalam Sheet ---------- */
  if (variant === "mobile") {
    // Label pendek agar tidak terpotong pada grid 3 kolom layar 320–375 px.
    const shortName: Record<Locale, string> = { id: "Indonesia", en: "English", ar: "العربية" };
    return (
      <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("common.language")}>
        {LOCALES.map((l) => {
          const isActive = locale === l.code;
          return (
            <button
              key={l.code}
              type="button"
              onClick={() => setLocale(l.code as Locale)}
              aria-pressed={isActive}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-semibold transition-colors",
                isActive
                  ? "border-gold/60 bg-gold/10 text-primary shadow-[0_0_16px_-6px] shadow-gold/50"
                  : "border-border text-muted-foreground hover:bg-muted"
              )}
            >
              <Flag code={l.code as Locale} size={40} />
              <span className="w-full text-center">{shortName[l.code as Locale]}</span>
            </button>
          );
        })}
      </div>
    );
  }

  /* ---------- desktop: pill + dropdown ---------- */
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          // Task 35-h addendum: id deterministik (bukan useId Radix) — imun race
          // TreeContext React 19 di dev; lihat catatan di theme-switcher.tsx.
          id="muhdin-locale-trigger"
          variant="ghost"
          size="sm"
          className={cn(
            "h-8 rounded-full gap-1.5 px-2.5",
            onDark ? "text-white/80 hover:text-white hover:bg-white/10" : "text-foreground/70 hover:text-primary"
          )}
          aria-label={t("common.ariaLanguage")}
        >
          <Flag code={active.code} size={20} />
          <span className="text-xs font-bold uppercase tracking-wide">{active.code}</span>
          <Icon name="chevron-down" className="h-3.5 w-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56 p-1.5">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{t("common.language")}</DropdownMenuLabel>
        {LOCALES.map((l) => {
          const isActive = locale === l.code;
          return (
            <DropdownMenuItem
              key={l.code}
              onClick={() => setLocale(l.code as Locale)}
              className={cn(
                "items-center gap-2.5 rounded-lg py-2.5",
                isActive && "bg-gold/10 text-primary font-semibold"
              )}
              aria-current={isActive}
            >
              <Flag code={l.code as Locale} size={26} />
              <span className="flex-1 leading-tight">
                <span className="block text-[13px]">{l.native}</span>
                <span className="block text-[10.5px] font-normal text-muted-foreground" dir="ltr">
                  {l.code === "id" ? "Indonesian" : l.code === "en" ? "English (UK)" : "Arabic"}
                </span>
              </span>
              {isActive && <Icon name="check-circle-2" className="h-4 w-4 text-gold-deep" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
