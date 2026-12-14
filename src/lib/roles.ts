/**
 * roles.ts — model peran multi-admin (Task 15-c) + VERIFIKATOR (Task 17).
 * Dipakai bersama oleh API routes (server) dan UI CMS (client).
 *
 * SUPER_ADMIN       : seluruh akses + kelola admin (tambah/ubah/nonaktif/hapus).
 * ADMIN             : seluruh modul operasional, kecuali kelola admin.
 * VERIFIKATOR       : tim verifikasi keanggotaan — dashboard, pendaftaran,
 *                     direktori anggota (setujui/tolak, tanpa hapus data).
 * EDITOR            : fokus konten (berita, tutorial, FAQ, testimoni, dll).
 *
 * SMART IDENTITY PHASE 1 (docs/smart-identity/RBAC-MATRIX.md §2.4) — tambahan
 * murni; hak peran lama TIDAK berubah. Separation of duties (brief §17):
 *  MEMBERSHIP_ADMIN   : kelola keanggotaan + terbit keanggotaan (bukan pemeriksa izin).
 *  MEMBERSHIP_REVIEWER: pemeriksa berkas keanggotaan (usulkan, tanpa terbit).
 *  CARD_ISSUER        : penerbit kartu/KTA (bukan pengubah hasil pemeriksaan izin).
 *
 * SMART IDENTITY PHASE 3 (RBAC-MATRIX §2.2) — akun perusahaan:
 *  COMPANY_STAFF      : staf akun member di CMS portal — kewenangan perusahaan
 *                       HANYA dari CompanyPerson AKTIF (ENDED → akses hilang
 *                       seketika, T-02k); tidak bisa kelola admin/konten.
 */
export type Role =
  | "SUPER_ADMIN"
  | "ADMIN"
  | "VERIFIKATOR"
  | "EDITOR"
  | "MEMBERSHIP_ADMIN"
  | "MEMBERSHIP_REVIEWER"
  | "CARD_ISSUER"
  | "COMPANY_STAFF";

export const ROLES: Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "VERIFIKATOR",
  "EDITOR",
  "MEMBERSHIP_ADMIN",
  "MEMBERSHIP_REVIEWER",
  "CARD_ISSUER",
  "COMPANY_STAFF",
];

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  VERIFIKATOR: "Verifikator",
  EDITOR: "Editor",
  MEMBERSHIP_ADMIN: "Admin Keanggotaan",
  MEMBERSHIP_REVIEWER: "Pemeriksa Keanggotaan",
  CARD_ISSUER: "Penerbit Kartu",
  COMPANY_STAFF: "Staf Perusahaan",
};

export function isRole(value: string): value is Role {
  return (ROLES as string[]).includes(value);
}

/**
 * SMART IDENTITY PHASE 10 (SECURITY-PLAN §6) — MFA wajib peran sensitif.
 * Peran penerbit/pemeriksa/pengelola akses: TOTP wajib diaktifkan dalam masa
 * tenggang (MFA_GRACE_DAYS, bawaan 7 hari sejak login pertama setelah fitur).
 * EDITOR (konten) & COMPANY_STAFF (terbatas perusahaan) tidak dipaksa, tetap
 * bisa mengaktifkan 2FA sukarela.
 */
export const SENSITIVE_ROLES: Role[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "VERIFIKATOR",
  "MEMBERSHIP_ADMIN",
  "MEMBERSHIP_REVIEWER",
  "CARD_ISSUER",
];

export function isSensitiveRole(role: string): boolean {
  return (SENSITIVE_ROLES as string[]).includes(role);
}

/** Lama masa tenggang pendaftaran MFA (hari) — env MFA_GRACE_DAYS, bawaan 7. */
export function mfaGraceDays(): number {
  const n = Number(process.env.MFA_GRACE_DAYS);
  return Number.isFinite(n) && n >= 0 ? n : 7;
}

/** Bolehkah pendaftaran MFA ditunda (grace masih terbuka / bukan peran sensitif). */
export interface MfaState {
  role: string;
  totpEnabled: boolean;
  mfaGraceUntil?: Date | null;
}

/** Sudahkah tenggat lewat → semua aksi CMS dikunci sampai 2FA diaktifkan. */
export function mfaBlocked(user: MfaState): boolean {
  if (!isSensitiveRole(user.role) || user.totpEnabled) return false;
  return !!user.mfaGraceUntil && user.mfaGraceUntil.getTime() < Date.now();
}

/** Semua modul CMS + peran yang boleh melihatnya (urutan = urutan menu). */
export const SECTION_ROLES: { id: string; roles: Role[] }[] = [
  { id: "dashboard", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "EDITOR"] },
  // SMART IDENTITY PHASE 3 — portal perusahaan & kartu digital MUH-
  { id: "identitas", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER", "COMPANY_STAFF"] },
  { id: "kartu-muh", roles: ["SUPER_ADMIN", "ADMIN", "CARD_ISSUER"] },
  // SMART IDENTITY PHASE 5 — Trust Passport 360° (pengaturan profil publik: admin)
  { id: "profil-publik", roles: ["SUPER_ADMIN", "ADMIN"] },
  // SMART IDENTITY PHASE 6 — Digital Wallet holder (sekumpulan peran portal)
  { id: "wallet", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER", "COMPANY_STAFF"] },
  { id: "ai-studio", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "nusuk", roles: ["SUPER_ADMIN", "ADMIN"] },
  { id: "articles", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "ecosystems", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "journey", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "roadmap", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "members", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER"] },
  { id: "applications", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER"] },
  // 2026-12-14 — Kotak Masuk Formulir: dashboard terpadu penerimaan formulir publik
  { id: "formulir", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER"] },
  // v5.0 — Marketplace paket + pipeline booking
  { id: "packages", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "bookings", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] },
  // v12.4 «LUNAS» — Pesanan & Invoice (checkout + payment gateway)
  { id: "orders", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] },
  // v13.0 «GERBANG» — Dashboard Omzet Manajemen (R-051)
  { id: "omzet", roles: ["SUPER_ADMIN", "ADMIN"] },
  // v13.2 — Analitik Funnel Pendaftaran (R-093)
  { id: "funnel", roles: ["SUPER_ADMIN", "ADMIN"] },
  // v13.2 — Web Push Pengumuman Keberangkatan (R-011)
  { id: "push", roles: ["SUPER_ADMIN", "ADMIN"] },
  // v13.0 «GERBANG» — Kampanye Musiman (R-089)
  { id: "kampanye", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  // v14.0 «KAMPANYE & KAWAL» — Voucher & Kupon Kampanye (R-042)
  { id: "coupons", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  // v14.1 «AKADEMI & MITRA» — kelas live, harga, refund, B2B, merchant, API, masjid
  { id: "liveclasses", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR", "VERIFIKATOR"] }, // R-024/R-026 dashboard mentor
  { id: "pricerules", roles: ["SUPER_ADMIN", "ADMIN"] }, // R-043 harga musiman & early bird
  { id: "refunds", roles: ["SUPER_ADMIN", "ADMIN"] }, // R-044 keputusan refund
  { id: "grouporders", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] }, // R-045 rombongan B2B
  { id: "merchants", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] }, // R-029 merchant mitra
  { id: "apipartners", roles: ["SUPER_ADMIN"] }, // R-065 kunci API mitra
  { id: "mosquepartners", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR", "VERIFIKATOR"] }, // R-090 kemitraan masjid
  { id: "syllabus", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] }, // R-027 kurikulum builder
  { id: "tutorials", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "messages", roles: ["SUPER_ADMIN", "ADMIN"] },
  { id: "complaints", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] },
  // v5.0 — Forum jamaah (moderasi) + kartu jamaah digital
  { id: "forum", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] },
  { id: "cards", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "CARD_ISSUER"] },
  // v6.0 — Pusat Bisnis B2B (hulu) + Operasi Jamaah (proses & hilir)
  { id: "bisnis", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "jamaahops", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] },
  // v13.3 R-012 — Grup Perjalanan Digital (ruang rombongan + jadwal/chat)
  { id: "groups", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] },
  { id: "groupops", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  // SMART IDENTITY PHASE 9 — Event & Travel Ops (pass + QR check-in teraudit)
  { id: "tripops", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "CARD_ISSUER"] },
  // v12.1 — God-Mode Izin Compliance Checker
  { id: "compliance", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] },
  // v12.2 — 99 Roadmap Upgrade
  { id: "roadmap99", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  // v12.3 «AMANAH» — Keamanan Akun (semua peran kelola 2FA akunnya sendiri)
  { id: "keamanan", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR", "VERIFIKATOR"] },
  // GABUNG v11 — Power Pack Layanan Digital
  { id: "passport", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] },
  { id: "academy", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "booking", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] },
  { id: "benefits", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] },
  { id: "tour", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "subscribers", roles: ["SUPER_ADMIN", "ADMIN"] },
  { id: "faqs", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "testimonials", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "management", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "branches", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "settings", roles: ["SUPER_ADMIN", "ADMIN"] },
  { id: "translator", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "gallery", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "agenda", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "resources", roles: ["SUPER_ADMIN", "ADMIN", "EDITOR"] },
  { id: "pdp", roles: ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR"] },
  { id: "sistem", roles: ["SUPER_ADMIN", "ADMIN"] },
  { id: "growth", roles: ["SUPER_ADMIN", "ADMIN"] },
  { id: "audit", roles: ["SUPER_ADMIN"] },
  { id: "users", roles: ["SUPER_ADMIN"] },
];

/** Daftar id modul yang boleh dilihat oleh suatu peran (untuk gating menu UI). */
export function visibleSections(role: string | null | undefined): Set<string> {
  const set = new Set<string>();
  for (const s of SECTION_ROLES) {
    if (role && (s.roles as string[]).includes(role)) set.add(s.id);
  }
  return set;
}

/** Boleh mengelola akun admin lain = hanya SUPER_ADMIN. */
export function canManageUsers(role: string | null | undefined): boolean {
  return role === "SUPER_ADMIN";
}
