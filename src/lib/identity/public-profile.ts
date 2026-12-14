/**
 * SMART IDENTITY PHASE 5 — Trust Passport 360° (ARCHITECTURE §7).
 *
 * Profil publik perusahaan dengan TINGKAT TRANSPARANSI TERKONTROL
 * (USER-GUIDE: "data mana yang boleh tampil") + STATUS VERIFIKASI DATA:
 * Self Declared → Verified by MUHDIN, dengan sumber/waktu/metode/petugas —
 * dihitung dari data nyata (bukan klaim): keanggotaan, lisensi, jejak sistem lama.
 * Status keanggotaan dan izin TETAP TERPISAH (blok berbeda).
 *
 * Murni DI — menerima PrismaClient. Halaman publik: /company/[slug] (SSR).
 */
import type { PrismaClient } from "@prisma/client";

export type VerifyLevel = "VERIFIED" | "SELF_DECLARED" | "UNVERIFIED";

export interface VerifyInfo {
  level: VerifyLevel;
  label: string;
  source: string;
  method: string;
  officer: string;
  at: string | null;
}

export interface PublicProfileData {
  slug: string;
  name: string;
  legalEntity: string;
  city: string;
  province: string;
  about: string | null;
  logoUrl: string | null;
  contacts: { web: string; phone: string; email: string };
  // Tingkat transparansi (privacy settings) — field yang BOLEH tampil.
  show: { address: boolean; licenses: boolean; membership: boolean; persons: boolean; stats: boolean };
  publishedAt: string | null;
  // Status verifikasi per blok (terpisah — keanggotaan ≠ izin).
  verification: {
    identity: VerifyInfo; // nama/legal entity/kota
    membership: VerifyInfo | null; // null = tidak ikut keanggotaan / disembunyikan
    licenses: VerifyInfo | null; // level TERBAIK di antara lisensi tampil
    overall: VerifyInfo;
  };
  membership: { category: string; status: string; numberMasked: string } | null;
  licenses: Array<{ type: string; numberMasked: string; verifyStatus: string; validUntil: string | null; issuedBy: string }>;
  stats: { activeCards: number; personsShown: number };
  persons: Array<{ position: string; category: string; initials: string }>;
}

/** Label tampil per level verifikasi. */
export const VERIFY_LABELS: Record<VerifyLevel, string> = {
  VERIFIED: "Verified by MUHDIN",
  SELF_DECLARED: "Self Declared",
  UNVERIFIED: "Belum Terverifikasi",
};

/** Topeng nomor: sisakan 4 digit terakhir (konsisten verify-public). */
export function maskNumber(no: string): string {
  if (!no) return "";
  const clean = no.trim();
  if (clean.length <= 4) return "••" + clean;
  return clean.slice(0, Math.max(4, clean.length - 4)).replace(/[A-Za-z0-9]/g, "•") + clean.slice(-4);
}

function info(level: VerifyLevel, source: string, method: string, officer: string, at: Date | null): VerifyInfo {
  return { level, label: VERIFY_LABELS[level], source, method, officer, at: at ? at.toISOString().slice(0, 10) : null };
}

/** Verifikasi identitas dasar: jejak sistem lama = terverifikasi sistem; selain itu Self Declared. */
function identityInfo(c: { legacyMemberId: string | null; createdAt: Date }): VerifyInfo {
  if (c.legacyMemberId) {
    return info("VERIFIED", "Database keanggotaan lama MUHDIN", "Rekonsiliasi migrasi (PHASE 3, rekonsiliasi otomatis)", "Sistem (backfill)", c.createdAt);
  }
  return info("SELF_DECLARED", "Diisi sendiri oleh perusahaan", "Pengajuan mandiri tanpa pemeriksaan dokumen", "—", c.createdAt);
}

function bestLicenseInfo(
  ls: Array<{ verifyStatus: string; lastCheckedAt: Date | null; checkedBy: string; source: string; issuedBy: string; type: string }>
): VerifyInfo | null {
  if (!ls.length) return null;
  const order: Record<string, number> = { VERIFIED: 2, PENDING: 1, EXPIRED: 1, UNAVAILABLE: 0 };
  const best = [...ls].sort((a, b) => (order[b.verifyStatus] ?? 0) - (order[a.verifyStatus] ?? 0))[0];
  if (best.verifyStatus === "VERIFIED") {
    return info(
      "VERIFIED",
      best.source ? `Pemeriksaan berkala (${best.source})` : "Pemeriksaan berkala MUHDIN",
      "Pindai Izin 360° — dokumen & tanggal diperiksa",
      best.checkedBy || best.issuedBy || "Petugas MUHDIN",
      best.lastCheckedAt
    );
  }
  if (best.verifyStatus === "PENDING" || best.verifyStatus === "EXPIRED") {
    return info("SELF_DECLARED", "Data lisensi diisi perusahaan", "Menunggu pemeriksaan dokumen", "—", best.lastCheckedAt);
  }
  return info("UNVERIFIED", "Tidak ada data lisensi", "—", "—", null);
}

/** Gabungkan level blok → level keseluruhan profil. */
function overallOf(parts: VerifyInfo[]): VerifyInfo {
  if (parts.some((p) => p.level === "VERIFIED")) return info("VERIFIED", "Gabungan blok terverifikasi", "Lihat rincian per blok", "MUHDIN", null);
  if (parts.every((p) => p.level === "UNVERIFIED")) return info("UNVERIFIED", "Belum ada data terverifikasi", "—", "—", null);
  return info("SELF_DECLARED", "Data diisi sendiri, belum diperiksa", "Ajukan verifikasi via Pindai Izin 360°", "—", null);
}

export interface PublicProfileSettings {
  about?: string;
  logoUrl?: string;
  contacts?: { web?: string; phone?: string; email?: string };
  show?: Partial<PublicProfileData["show"]>;
}

const DEFAULT_SHOW: PublicProfileData["show"] = {
  address: false, licenses: true, membership: true, persons: false, stats: true,
};

/** Bentuk hasil normalisasi — semua field pasti ada (string kosong bila tak diisi). */
export interface NormalizedSettings {
  about: string;
  logoUrl: string;
  contacts: { web: string; phone: string; email: string };
  show: PublicProfileData["show"];
}

/** Normalisasi settings mentah dari DB (Json) → bentuk aman. */
export function normalizeSettings(raw: unknown): NormalizedSettings {
  const r = (raw ?? {}) as PublicProfileSettings & { show?: Partial<PublicProfileData["show"]>; publishedAt?: string };
  return {
    about: typeof r.about === "string" ? r.about.slice(0, 2000) : "",
    logoUrl: typeof r.logoUrl === "string" ? r.logoUrl.slice(0, 300) : "",
    contacts: {
      web: typeof r.contacts?.web === "string" ? r.contacts.web.slice(0, 200) : "",
      phone: typeof r.contacts?.phone === "string" ? r.contacts.phone.slice(0, 40) : "",
      email: typeof r.contacts?.email === "string" ? r.contacts.email.slice(0, 120) : "",
    },
    show: { ...DEFAULT_SHOW, ...(r.show ?? {}) },
  };
}

/** Inisial nama person untuk tampil tanpa nama penuh (data minimum, UU PDP). */
function initialsOf(fullName: string): string {
  return fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
}

/**
 * Bangun data profil publik per slug — SEMUA field melewati filter transparansi.
 * Perusahaan ARCHIVED → null (halaman 404).
 */
export async function getPublicProfile(db: PrismaClient, slug: string): Promise<PublicProfileData | null> {
  const c = await db.company.findUnique({
    where: { slug: slug.toLowerCase() },
    include: {
      memberships: { orderBy: { createdAt: "desc" }, take: 1 },
      licenses: { orderBy: { updatedAt: "desc" } },
      persons: { include: { person: { select: { fullName: true } } } },
      credentials: { where: { status: "ACTIVE" }, select: { id: true } },
    },
  });
  if (!c || c.status !== "ACTIVE") return null;

  const s = normalizeSettings(c.publicProfile);
  const m = c.memberships[0] ?? null;

  const identity = identityInfo(c);
  const membership = m ? info(m.status === "ACTIVE" ? "VERIFIED" : "UNVERIFIED", "Registri keanggotaan MUHDIN", "Verifikasi keanggotaan oleh petugas", "Petugas keanggotaan", m.approvedAt) : null;
  const licenses = bestLicenseInfo(c.licenses);
  const overall = overallOf([identity, ...(membership ? [membership] : []), ...(licenses ? [licenses] : [])]);

  return {
    slug: c.slug,
    name: c.name,
    legalEntity: c.legalEntity,
    city: c.city,
    province: s.show.address ? c.province : "",
    about: s.about || null,
    logoUrl: s.logoUrl || null,
    contacts: s.contacts,
    show: s.show,
    publishedAt: null,
    verification: {
      identity,
      membership: s.show.membership ? membership : null,
      licenses: s.show.licenses ? licenses : null,
      overall,
    },
    membership:
      s.show.membership && m
        ? { category: m.category, status: m.status, numberMasked: maskNumber(m.number) }
        : null,
    licenses: s.show.licenses
      ? c.licenses.map((l) => ({
          type: l.type,
          numberMasked: maskNumber(l.number),
          verifyStatus: l.verifyStatus,
          validUntil: l.validUntil ? l.validUntil.toISOString().slice(0, 10) : null,
          issuedBy: l.issuedBy,
        }))
      : [],
    stats: s.show.stats ? { activeCards: c.credentials.length, personsShown: s.show.persons ? c.persons.length : 0 } : { activeCards: 0, personsShown: 0 },
    persons: s.show.persons
      ? c.persons.map((cp) => ({ position: cp.position, category: cp.category, initials: initialsOf(cp.person.fullName) }))
      : [],
  };
}
