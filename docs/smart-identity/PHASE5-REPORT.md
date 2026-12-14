# PHASE 5 REPORT — Trust Passport 360° (DIEKSEKUSI & TERVERIFIKASI)

> Laporan format brief §32 (A–J). Basis: commit `da7c214` (PHASE 4) + blueprint
> ARCHITECTURE §7 (`#/company/<slug>`, tingkat transparansi terkontrol, status
> verifikasi data dengan sumber/waktu/metode/petugas), ROADMAP fase 5, USER-GUIDE
> checklist "tingkat transparansi profil publik". Branch
> `feature/muhdin-smart-identity`. Main tetap `b873183`.

## A. Nama Tahap
PHASE 5 — Trust Passport 360°: profil publik perusahaan dengan tingkat
transparansi terkontrol + level verifikasi dari data nyata (Self Declared →
Verified by MUHDIN) + privacy settings + taut Pindai Izin 360°. **Satu kolom
aditif** (`Company.publicProfile Json?`) — tanpa tabel baru.

## B. Tujuan
Setiap perusahaan punya halaman publik kredibel yang menunjukkan apa yang sudah
diverifikasi (bukan klaim), dengan data minimum (UU PDP): nomor bertopeng,
personil hanya inisial, field sensitif ikut privacy settings.

## C. Yang Dibangun
1. **Lib `identity/public-profile.ts`** (DI): level verifikasi **dihitung dari
   data nyata** — identitas: jejak sistem lama (`legacyMemberId`) → VERIFIED
   (sumber: database keanggotaan lama, metode: rekonsiliasi migrasi PHASE 3);
   keanggotaan ACTIVE → VERIFIED (registri keanggotaan); izin: `verifyStatus`
   VERIFIED → Verified by MUHDIN **dengan petugas/waktu/pemindai nyata**
   (`checkedBy`/`lastCheckedAt`/`source` dari Pindai Izin 360°); PENDING →
   Self Declared; tanpa data → Unverified. Overall = gabungan terbaik per blok.
   **Privacy filter** sebelum render: `show.{address,licenses,membership,
   persons,stats}` (default aman: address & persons MATI). Person hanya inisial.
   Nomor lisensi/keanggotaan bertopeng. ARCHIVED → tidak tampil.
2. **Halaman publik SSR `/company/[slug]`** + `generateMetadata` (SEO — profil
   publik BOLEH terindeks, berbeda dari `/verify/c` noindex): hero + badge level
   + jejak verifikasi (sumber/metode/petugas/waktu), tentang, kontak resmi,
   **blok Keanggotaan ≠ blok Izin** (terpisah, masing-masing dengan badge level
   sendiri), tautan "Periksa via Pindai Izin 360°", statistik kartu aktif.
   Blueprint menyebut `#/company/<slug>` (konvensi shell lama); di codebase Next
   tidak ada hash-router → implementasi memakai route nyata `/company/[slug]`
   (lebih SEO & shareable — dicatat sebagai keputusan implementasi).
3. **API** `/api/company/[slug]/profile`: GET publik (JSON sama dengan SSR) +
   PATCH admin (SUPER_ADMIN/ADMIN) — **PATCH parsial**: kunci yang tidak dikirim
   TIDAK menghapus nilai lama; audit `PROFILE_UPDATED` dengan rincian transparansi.
4. **Panel CMS "Profil Publik"** (menu baru): daftar perusahaan, editor tentang/
   kontak, toggle transparansi per blok, badge level per blok (terbaca dari data
   nyata), taut "Lihat profil publik".

## D. File yang Dibuat/Diubah
- Dibuat: `public-profile.ts`, halaman `/company/[slug]`, API profile, panel
  `admin-public-profile.tsx`, 2 skrip uji (test-public-profile, smoke-profile).
- Diubah: `schema.prisma` (1 kolom aditif `publicProfile Json?`),
  `admin-view.tsx` (menu + render), docs README.
- **Tidak diubah**: MemberCard, Credential, token QR (PHASE 4), halaman lama.

## E. Perubahan Database
**1 kolom aditif** `Company.publicProfile Json?` (nullable — perusahaan tanpa
profil publik = default transparansi aman). Nol tabel baru, nol migrasi merusak;
`prisma db push` 42 ms, client regenerate OK. `schema.postgres.prisma` tidak
disentuh (belum mencakup domain identitas — migrasi Postgres memang dijadwal
PHASE 10; konsisten dengan PHASE 1–4).

## F. Hasil Pengujian (semua lulus)
| Uji | Hasil |
|---|---|
| `tsc --noEmit` / `eslint .` / `next build` (VERCEL=1) | **0 / 0 / LULUS** (2 route baru terdaftar) |
| Integrasi lib (DB sekali-pakai) | **21/21** — level dari data nyata (legacy/keanggotaan/lizin + petugas tercatat), privacy filter per blok, ARCHIVED→null, slug case-insensitive, default transparansi aman, person hanya inisial |
| **Smoke hidup profil (21 kasus HTTP)** | **21/21** — API+SSR VERIFIED dengan petugas nyata; dua blok terpisah; PATCH menyembunyikan izin → blok hilang; PATCH parsial tidak menghapus about; publishedAt; audit PROFILE_UPDATED; tanpa login 401; 404 seragam; nomor lisensi tak pernah tampil penuh |
| Regresi PHASE 1/2/3/4 | **10/10 · 14/14 · 16/16 · 18/18** |
| QA visual (headless) | Profil render benar (badge, jejak verifikasi, topeng, blok terpisah) — **0 error halaman** |

## G. Error yang Ditemukan & Diperbaiki
1. FK violation pada uji legacy (butuh Member nyata, bukan id fiktif) → dibuat
   member uji.
2. Uji person gagal karena default privasi memang menyembunyikan personil —
   test diubah mengaktifkan `show.persons` dahulu ( perilaku default terbukti).
3. TS: tipe kembalian `normalizeSettings` masih opsional → dibuat tipe konkret
   `NormalizedSettings`.
4. Smoke: `/api/audit` hanya Super Admin (jar super), endpoint lisensi tidak punya
   POST (setup lisensi via DB dev), asersi "izin disembunyikan" salah harapan
   (blok hilang total, bukan pesan) — smoke diperbaiki.
5. **Insiden operasional**: menjalankan smoke portal dua kali beruntun → ≥3
   pelanggaran rate-limit → IP masuk blocklist adaptif 5 menit (R-062) → login
   429 di seluruh smoke. **Bukan regresi** — restart dev server (blocklist di
   memori) mengembalikan 16/16. Pelajaran: smoke beruntun butuh jeda/XFF.

## H. Status Penyelesaian
**PHASE 5: 100% SELESAI & TERVERIFIKASI.** Trust Passport 360° hidup: halaman
publik SEO dengan level verifikasi dari data nyata, transparansi terkontrol dari
CMS, teraudit — dengan satu kolom aditif dan seluruh regresi hijau.

## I. Risiko yang Masih Ada
1. Privacy settings diset **admin CMS**; self-service perusahaan (edit sendiri
   via portal PHASE 3) menyusul — perlu review kewenangan (siapa boleh klaim
   data apa).
2. Level "VERIFIED" untuk keanggotaan memakai status registri, belum menyertakan
   nama petugas per keanggotaan (bisa ditambah dari event APPROVED bila perlu).
3. Tautan "Pindai Izin 360°" masih ke anchor situs lama (`/#pindai-izin`);
   halaman publiknya (scan lisensi tanpa login) adalah kandidat fase berikut.
4. Profil publik belum menyimpan logo (kolom `logoUrl` tersedia di settings;
   upload file menyusul).

## J. Langkah Berikutnya
**PHASE 6 — Digital Wallet (ROADMAP fase 6 / MIGRATION-PLAN M6)**: `#/wallet`
carousel semua kartu holder, QR show, PDF, ajukan renewal/reissue/laporan
hilang, Add to Home Screen, notifikasi — memakai credential & token QR PHASE 4.
