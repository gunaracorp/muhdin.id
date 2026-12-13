# PHASE 1 REPORT — Core Identity Foundation (DIEKSEKUSI & TERVERIFIKASI)

> Laporan sesuai format brief §32 (A–J). Basis: commit `b873183` + blueprint PHASE 0.
> Branch: `feature/muhdin-smart-identity`. Main tidak disentuh. Cadangan pra-migrasi:
> `download/backups/custom-identity-pre-phase1-<timestamp>.db`.

## A. Nama Tahap
PHASE 1 — Core Identity Foundation (MIGRATION-PLAN.md M1–M3).

## B. Tujuan
Meletakkan lima lapis identitas (Company, Person, CompanyPerson, Membership≠License) + penghitung nomor aman (menutup Temuan K-1) + RBAC tambahan — **tanpa mengubah perilaku sistem existing**.

## C. Yang Dibangun
1. **Skema aditif** — 6 tabel baru: `IdSequence`, `Company`, `Person`, `CompanyPerson`, `Membership`, `CompanyLicense` + 3 back-relation adapter di `Member`, `MemberCard`, `RegistryCompany` (FK hidup di tabel baru — tabel lama tidak berubah kolom).
2. **Lib domain** `src/lib/identity/` (7 file, murni DI): `numbering.ts` (upsert+increment dalam transaksi, retry P2002), `company.ts`, `membership.ts` (kategori+status adapter), `license.ts` (sinkron RegistryDoc, status jujur VERIFIED/PENDING/EXPIRED), `relationship.ts` (buka/setujui/akhiri — berakhir ≠ terhapus), `backfill.ts` (idempoten + rekonsiliasi), `index.ts`.
3. **API** `/api/identity/**` (7 route, semua `guardRole` + `logAudit`): companies (+detail), persons, relationships, memberships, licenses, backfill.
4. **RBAC tambahan (murni penambahan)**: peran `MEMBERSHIP_ADMIN`, `MEMBERSHIP_REVIEWER`, `CARD_ISSUER` + hak baca/tulis per modul; **separation of duties ditegakkan server-side**: PATCH licenses hanya SUPER_ADMIN/ADMIN/VERIFIKATOR.
5. **Skrip**: `backfill-identity.ts` (CLI), `baseline-counts.ts`, `test-sequence-race.ts` (+child), `test-identity-integration.ts`, `test-license-sync.ts`, `test-user-fixture.ts`, `smoke-identity.sh`.

## D. File yang Dibuat/Diubah
- Dibuat: `prisma` (tabel baru via db push), 7 file `src/lib/identity/*`, 7 route `/api/identity/*`, 8 skrip uji, dokumen ini.
- Diubah (aditif): `prisma/schema.prisma` (blok SMART IDENTITY + 3 baris back-relation), `src/lib/roles.ts` (peran & label & section grants baru).
- **Tidak diubah**: semua API lama, view lama, `membership.ts` lama (KTA v11 tetap utuh), `license-engine.ts`, crawler.

## E. Perubahan Database
- `prisma db push` (konvensi repo — repo tidak memakai riwayat `prisma migrate`; konfirmasi dari `setup-db.mjs`) → **6 tabel baru + indeks, tanpa perubahan kolom tabel lama, tanpa data loss** (push menolak otomatis bila destruktif).
- Backfill rehearsal di dev DB: 12 Member → 12 Company + 12 Membership (`legacy*Id` terisi), rekonsiliasi selisih 0.
- Angka produksi tidak tersentuh (migrasi produksi mengikuti M3 saat owner siap: cadangkan → jalankan backfill CLI/endpoint → baca rekonsiliasi).

## F. Hasil Pengujian (semua lulus)
| Gate / Uji | Hasil |
|---|---|
| `tsc --noEmit` | **0 error** |
| `eslint .` | **0 error, 0 warning** |
| `next build` (mode penuh: kompilasi + lint + 145 halaman + post-build) | **LULUS** — 6 route `/api/identity/*` terdaftar di manifest |
| **T-17 race nomor** (3 proses nyata × 200, koneksi terpisah) | **600/600 unik, duplikat 0, seq.last=600** ✅ (K-1 tertutup) |
| **T-01..T-09 integrasi** (DB sekali-pakai) | **11/11 lulus** — satu perusahaan 3 kategori (T-04/T-05), person 2 afiliasi (T-06), berakhir relasi tersimpan (T-07), penggantian PJ (T-08), backfill idempoten + rekonsiliasi (T-09) |
| **Sinkron izin** (fixture 3 dokumen) | **6/6 lulus** — VERIFIED/PENDING/EXPIRED jujur, idempoten |
| **Smoke hidup HTTP** (server dev + curl, 10 kasus) | **10/10 lulus** — 401 tanpa login; PATCH izin ADMIN 200; **SoD: CARD_ISSUER ubah izin → 403**, buat company → 403, baca → 200; membership baru → `MUM-2026-000013`; backfill endpoint 200 |
| Backfill dev DB (rehearsal M3) | 12→12→12, **selisih 0** ✅ |

Catatan jujur: penyalinan artefak standalone (paket hosting ±6,5 GB) sempat ENOSPC di disk sandbox — itu langkah *packaging deploy*, bukan bagian gate kode; build penuh dinyatakan lulus lewat mode bawaan `VERCEL=1` (kompilasi/lint/static-gen identik). Packaging `hosting:pack` tetap tersedia untuk saat deploy di lingkungan berdisk memadai.

## G. Error yang Ditemukan & Diperbaiki
1. `slug` hilang pada create manual (route companies) → diperbaiki + retry suffix.
2. Tipe `DbClient` union tanpa `$transaction` → disederhanakan `PrismaClient`.
3. Import salah modul (`ensureMembershipFromMember`) + `ensureCompanyFromRegistry` di skrip uji → diperbaiki.
4. Ternary-as-statement (2 warning lint) → diganti `if/else`.
5. Race test dalam satu proses Bun crash (runtime Tokio) → **desain uji diganti: 3 proses nyata** (lebih sesuai skenario brief).
6. Rekonsiliasi v1 salah metodologi (membandingkan total tabel) → diperbaiki: membandingkan baris adapter `legacy*`.
7. ENOSPC build → pembersihan `.next` usang 6,6 GB + build via mode VERCEL=1.

## H. Status Penyelesaian
**PHASE 1: 100% SELESAI & TERVERIFIKASI.** Acceptance criteria fase (ROADMAP.md): Company/Person/Relationship/Membership/License bekerja; anggota lama tak berubah; nomor konkurensi aman; SoD hidup; T-01..T-09 + T-17 hijau.

## I. Risiko yang Masih Ada
1. UI CMS untuk tabel baru **belum ada** (PHASE 1 sengaja API+fondasi saja) — pengelolaan sementara via endpoint/skrip; UI menyusul di PHASE 2/3.
2. Penautan Registry↔Member di produksi memakai pencocokan nama (heuristic) — baris ragu masuk laporan "unmatched", keputusan manual petugas (tidak diasumsikan).
3. Produksi masih SQLite (brief memakai pola ini disengaja); jalur Postgres tetap tersedia di PHASE 10.
4. Nomor `MUM-…` baru belum tampil di UI portal publik (by design sampai PHASE 2 Credential).

## J. Langkah Berikutnya
**PHASE 2 — Multi-Card Engine**: model `Credential/CredentialToken/CredentialEvent` + backfill kartu lama jadi "bayangan" aktif, penerbitan kartu BPW/PPIU/PIHK dengan nomor `MUH-<TYPE>-YYYY-######` via sequencer, template berversi + PDF front/back (pdfkit), bulk issuance + ZIP, notifikasi email/WA. Migrasi M4 (MIGRATION-PLAN.md).
