/**
 * Bendera SVG inline (v15.6.0) — pengganti emoji 🇮🇩🇬🇧🇸🇦.
 *
 * Masalah yang diperbaiki: emoji bendera TIDAK dirender oleh Windows
 * (Chrome/Edge/Firefox menampilkan kode "ID"/"GB"/"SA"), sebagian Android,
 * dan lingkungan headless. Bendera SVG inline 100% vektor tampil identik
 * (tajam di semua DPI), di semua device/browser, tanpa request jaringan.
 *
 * Digambar dari nol mengikuti konstruksi resmi tiap bendera:
 *  - ID  : dua pita merah–putih (UUD 1945, perbandingan 2:3).
 *  - GB  : Union Jack — St George cross + counterchange St Andrew/St Patrick.
 *  - SA  : hijau lamu + kaligrafi syahada bergaya + pedang salib (disederhanakan
 *          agar tetap terbaca pada ukuran 16–44 px).
 */
"use client";

import { useId } from "react";
import type { Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** viewBox seragam 60×30 (2:1) agar chip bulat/rounded konsisten antar bendera. */
const VB = "0 0 60 30";

/** Merah–putih Indonesia. */
export function FlagID({ className }: { className?: string }) {
  return (
    <svg viewBox={VB} className={className} aria-hidden focusable="false">
      <rect width="60" height="30" fill="#FFFFFF" />
      <rect width="60" height="15" fill="#E70011" />
    </svg>
  );
}

/** Union Jack (Britania Raya) — konstruksi resmi dengan clipPath unik per instansi. */
export function FlagGB({ className }: { className?: string }) {
  // useId → ID unik per instansi komponen (bisa ada beberapa bendera di satu halaman).
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const s = `uj-s${uid}`;
  const t = `uj-t${uid}`;
  return (
    <svg viewBox={VB} className={className} aria-hidden focusable="false">
      <defs>
        {/* bingkai bendera */}
        <clipPath id={s}>
          <rect width="60" height="30" />
        </clipPath>
        {/* empat segitiga diagonal di sekitar cross tengah (untuk offset St Patrick) */}
        <clipPath id={t}>
          <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${s})`}>
        <rect width="60" height="30" fill="#012169" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#FFFFFF" strokeWidth="6" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" strokeWidth="4" clipPath={`url(#${t})`} />
        <path d="M30,0 v30 M0,15 h60" stroke="#FFFFFF" strokeWidth="10" />
        <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
      </g>
    </svg>
  );
}

/** Arab Saudi (disederhanakan: kaligrafi bergaya + pedang). */
export function FlagSA({ className }: { className?: string }) {
  return (
    <svg viewBox={VB} className={className} aria-hidden focusable="false">
      <rect width="60" height="30" fill="#006C35" />
      <g
        fill="none"
        stroke="#FFFFFF"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* pita kaligrafi utama (gaya tulisan syahada) */}
        <path d="M8 12.2 C 12.5 6.8, 17.5 14.2, 23 10.6 C 26.2 8.6, 28.8 8.4, 31 10.2 C 33.4 12.2, 36.6 11.8, 39.4 9.4 C 42.4 6.9, 46.4 7.6, 48.9 10.8 C 50.3 12.6, 51.8 12.4, 52.6 11.4" strokeWidth="2.6" />
        {/* aksen diakritik / kluster huruf */}
        <path d="M13.5 7.2 l2.6 -1.9" strokeWidth="1.7" />
        <path d="M26.6 6.6 l2.7 -1.6" strokeWidth="1.7" />
        <path d="M42.6 6 l2.5 -1.7" strokeWidth="1.7" />
        {/* ekor huruf turun */}
        <path d="M34.6 12.4 c 0.7 1.7, 1.9 2.6, 3.6 2.8" strokeWidth="1.5" />
        {/* pedang: bilah + gagang (ujung kiri, gagang kanan) */}
        <path d="M7.2 21.7 H 45.2" strokeWidth="1.5" />
        <path d="M7.2 21.7 l3 -1 v2 z" fill="#FFFFFF" stroke="none" />
        {/* pelindung gagang */}
        <path d="M45.6 20.1 v3.2" strokeWidth="1.7" />
        {/* gagang + kepala gagang */}
        <path d="M46.5 21.7 h3.1" strokeWidth="1.2" />
        <circle cx="50.6" cy="21.7" r="1.05" fill="#FFFFFF" stroke="none" />
      </g>
    </svg>
  );
}

const FLAG_BY_CODE: Record<Locale, (p: { className?: string }) => React.JSX.Element> = {
  id: FlagID,
  en: FlagGB,
  ar: FlagSA,
};

/**
 * Chip bendera bulat siap pakai — dipakai trigger dropdown, bar switcher,
 * dan pilihan bahasa. Bentuk `circle` membulatkan + ring halus agar terlihat
 * di atas latar terang/gelap; bentuk `square` untuk sudut membulat 3px.
 */
export function Flag({
  code,
  size = 22,
  shape = "circle",
  className,
  ring = true,
}: {
  code: Locale;
  /** diameter dalam px */
  size?: number;
  shape?: "circle" | "square";
  className?: string;
  ring?: boolean;
}) {
  const Inner = FLAG_BY_CODE[code];
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block shrink-0 overflow-hidden align-middle",
        shape === "circle" ? "rounded-full" : "rounded-[3px]",
        ring && "ring-1 ring-inset ring-black/15 dark:ring-white/25",
        className
      )}
      style={{ width: size, height: size }}
    >
      <Inner className="h-full w-full" />
    </span>
  );
}
