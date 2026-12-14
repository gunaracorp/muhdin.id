# PHASE 3 REPORT — Company Portal & Person Identity UI (DIEKSEKUSI & TERVERIFIKASI)

> Laporan format brief §32 (A–J). Basis: commit `9801709` (PHASE 2) + blueprint
> RBAC-MATRIX §2.2/§2.3, TEST-PLAN T-02k/T-19, REPOSITORY-AUDIT D-3. Branch:
> `feature/muhdin-smart-identity`, commit `462a629`. Main tetap `b873183`.
> Lingkungan: sandbox ter-recycle lagi di awal sesi — repo diklon ulang dari GitHub,
> DB demo dibangun ulang (backfill identitas 12→12→12, 11 kartu KTA → 11 bayangan,
> selisih 0), + 1 lisensi rehearsal.

## A. Nama Tahap
PHASE 3 — Company Portal & Person Identity UI (portal perusahaan, penanggung jawab
+ kewenangan T-02k, UI CMS kartu). **Tanpa tabel baru** sesuai instruksi owner.

## B. Tujuan
Akun staf/perusahaan memakai CMS dengan kewenangan yang mengikuti penugasan
AKTIF; admin mengelola identitas (person/penugasan/izin/keanggotaan/kartu) dan
kartu digital dari UI — bukan lagi hanya API/skrip.

## C. Yang Dibangun
1. **Kewenangan perusahaan (T-02k) — tanpa tabel baru**:
   - Kolom aditif `User.personId` (FK → Person) — akun CMS staf memakai identitas
     person; `CompanyPerson.createdBy` (pengusul, untuk SoD).
   - Lib `src/lib/identity/authority.ts`: kewenangan **DIHITUNG PER-REQUEST**
     dari baris CompanyPerson AKTIF (status ACTIVE, endDate null). Penugasan
     ENDED → akses hilang **SEKETIKA** (tidak ada cache/sesi yang perlu dibersihkan).
   - Peran baru `COMPANY_STAFF` (RBAC-MATRIX §2.2) — hanya berakses lewat penugasan;
     peran lama tak berubah hak.
2. **API baru**: `/api/identity/company-persons` (GET/POST usulkan penugasan;
   PATCH approve — **SoD: pengusul ≠ penyetuju**, eksepsi SUPER_ADMIN/ADMIN tetap
   teraudit; PATCH end — memicu T-02k), `/api/identity/users/[id]/link-person`
   (taut akun, SUPER_ADMIN/ADMIN), `/api/portal/companies/[id]/overview`
   (profil + person + izin + keanggotaan + kartu dalam SATU respons; isolasi
   server-side T-19: perusahaan lain → 403 + `PORTAL_ACCESS_DENIED` teraudit).
3. **UI CMS** (dua panel baru, terwiring RBAC `SECTION_ROLES`):
   - **Portal Perusahaan** (`admin-identity.tsx`): grid perusahaan → detail dengan
     tab Person & Penugasan (tambah person, usulkan penugasan, setujui/akhiri),
     Izin, Keanggotaan, Kartu (terbit/reissue/suspend/revoke/PDF/ZIP).
   - **Kartu Digital** (`admin-cards.tsx`): daftar semua kartu (filter status/tipe/
     cari nomor; kartu bayangan KTA diberi label + menampilkan tier/poin kartu lama),
     terbit kartu baru, aksi per kartu, unduh PDF depan/belakang, ZIP halaman ini.
4. **Fixture akun uji**: admin, issuer (CARD_ISSUER), memadmin (MEMBERSHIP_ADMIN),
   super (SUPER_ADMIN — pembaca audit), staff (COMPANY_STAFF tertaut Person +
   penugasan ACTIVE).

## D. File yang Dibuat/Diubah
- Dibuat: `authority.ts`, 4 route API, `admin-identity.tsx`, `admin-cards.tsx`,
  2 skrip uji (test-portal-integration, smoke-portal).
- Diubah (aditif): schema (2 kolom), `roles.ts` (peran + 2 seksi), `admin-view.tsx`
  (2 menu), fixture.
- **Tidak diubah**: tabel lama, jalur poin/KTA, halaman publik, API PHASE 1–2.

## E. Perubahan Database
`db push` aditif: `User.personId` (nullable FK, onDelete SetNull) +
`CompanyPerson.createdBy` (nullable). **Tanpa tabel baru, tanpa perubahan kolom
lama, tanpa data loss** — sesuai instruksi owner.

## F. Hasil Pengujian (semua lulus)
| Uji | Hasil |
|---|---|
| `tsc --noEmit` / `eslint .` / `next build` (VERCEL=1) | **0 / 0 / LULUS** |
| Integrasi T-02k/T-19/SoD (DB sekali-pakai) | **9/9** — PENDING tanpa kewenangan; ACTIVE → akses; **ENDED → akses hilang seketika (user object sama)**; staf A ke B ditolak; tanpa tautan Person ditolak; SoD 3 arah |
| **Smoke hidup portal (16 kasus HTTP)** | **16/16** — staff baca portal sendiri 200; perusahaan lain **403 + teraudit (dibaca SUPER_ADMIN dari /api/audit)**; SoD pengusul≠penyetuju 403; admin setujui pihak lain 200; penugasan diakhiri → akses 403 seketika; issuer tetap 200; verify KTA lama 200 |
| Regresi PHASE 1 (smoke 10 kasus) | **10/10** (termasuk PATCH izin & SoD izin tetap) |
| Regresi PHASE 2 (smoke 14 kasus) | **14/14** (terbit MUH-, bulk, ZIP, verify dua arah, backfill idempoten) |
| **QA visual UI** (headless browser) | Login → menu "Portal Perusahaan"/"Kartu Digital" tampil sesuai peran → grid 12 perusahaan → detail "2 penugasan · 3 keanggotaan · 3 kartu" → **0 error halaman** |

## G. Error yang Ditemukan & Diperbaiki
1. Skrip smoke mengasumsikan perusahaan pertama list = perusahaan staf (urutan
   list ≠ fixture) → berantai 308/id kosong. Diperbaiki: perusahaan staf diturunkan
   dari penugasan nyata (parse JSON).
2. Komentar JSX mentah di admin-view → lint error — dihapus.
3. **Temuan positif (bukan bug)**: saat 3 smoke dijalankan beruntun, login tiba-tiba
   401/429 — bukan regresi, melainkan **blocklist adaptif rate-limiter (R-062)
   memblokir IP yang melanggar berulang** (429 → strikes → blokir 5 menit, naik
   hingga 60 menit). Keamanan bekerja sebagaimana dirancang; smoke disusun ulang
   dengan jeda + restart server (map in-memory). Dipindai: lapisan blocklist
   berlaku SEBELUM bucket per-endpoint — perilaku terdokumentasi.
4. Dev DB hasil rebuild kosong lisensi → smoke PHASE 1 T-G3 400 (data, bukan kode) —
   diisi 1 lisensi rehearsal.

## H. Status Penyelesaian
**PHASE 3: 100% SELESAI & TERVERIFIKASI.** Portal perusahaan hidup di CMS dengan
kewenangan dinamis (T-02k), isolasi teraudit (T-19), SoD penugasan, dan UI kartu
lengkap — tanpa satu pun tabel baru. Semua uji regressi fase sebelumnya tetap hijau.

## I. Risiko yang Masih Ada
1. **Portal akun member mandiri** (COMPANY OWNER/PIC login di situs publik, bukan
   CMS) + tabel `PersonAccount`/middleware isolasi penuh = PHASE selanjutnya
   (RBAC-MATRIX §2.2 "akun member" — butuh tabel baru, sengaja ditunda agar
   PHASE 3 ini tetap tanpa tabel baru).
2. UI portal untuk staf menyembunyikan aksi tak berhak, namun keamanan tetap di
   server (checkCompanyAccess per-request) — UI bukan pengganti keamanan.
3. Rate-limit adaptif akan memblokir IP yang mencurigakan juga di lingkungan
   produksi — pastikan WAJIB memakai proxy yang meneruskan `x-forwarded-for`
   sebenarnya, bila tidak seluruh traffic dihitung satu IP.
4. Halaman verifikasi token QR (PHASE 4) belum ada — QR kartu baru tetap memakai
   URL verifikasi nomor yang aktif.

## J. Langkah Berikutnya
**PHASE 4 — Token QR & Halaman Verifikasi Publik (M5)**: `/verify/c/[token]` SSR
(tanpa data pribadi), rotasi token dari UI, rate limit halaman publik + audit scan,
uji T-12b/T-25/T-23 (token lama mati setelah rotasi, 429, anti-enumerasi 404 seragam).
