# PHASE 8 REPORT — Benefit & Business Network (DIEKSEKUSI & TERVERIFIKASI)

> Laporan format brief §32 (A–J). Basis: commit `743f582` (PHASE 7) + blueprint
> ROADMAP fase 8: *Loyalty taut Credential, partner discount, directory B2B
> dengan filter, Academy↔Certificate verification — integrasi benefit/merchant
> existing — guardrail: ledger tetap audit-friendly; poin ≠ izin*. Branch
> `feature/muhdin-smart-identity`. Main tetap `b873183`.

## A. Nama Tahap
PHASE 8 — Benefit & Business Network: jaringan benefit yang menautkan sistem
poin/loyalty dan mitra bisnis yang SUDAH ADA (PointLedger + awardPoints + tier
KTA, Benefit + BenefitRedemption, MerchantPartner + MerchantRedemption,
Academy + Certificate) ke identitas baru Credential — **nol tabel baru**.

## B. Tujuan
Pemegang Credential (person maupun perusahaan) dapat memakai poin & benefit
mitra tanpa kartu baru; sekretariat dapat memeriksa taut loyalty dan integritas
sertifikat Academy; publik dapat menelusuri directory mitra B2B dengan filter.
Seluruh pergerakan poin tetap lewat ledger append-only; poin tidak pernah
berubah fungsi menjadi izin.

## C. Yang Dibangun
1. **Lib `benefit-network.ts`** — tiga fungsi inti:
   - `resolveLoyaltyByCredential` — titik poin dari nomor credential via dua
     jalur taut: `legacyCardId` (adapter kartu lama) dan email person → member
     → kartu KTA. **Read-only** — tautan yang belum ada TIDAK dibuat otomatis
     (poin ≠ izin).
   - `crossCheckCertificate` — verifikasi silang Academy↔Certificate: jejak
     enrollment COMPLETED, skor ≥ passScore kursus, skor konsisten; verdict
     `VALID_MANIFEST` / `ANOMALI`.
   - `scanCertificateIntegrity` — pindai seluruh sertifikat: TANPA_ENROLLMENT
     (indikasi tidak sah), BELUM_SELESAI, SKOR_DI_BAWAH_AMBANG,
     SKOR_TIDAK_KONSISTEN.
2. **API baru** — `GET /api/benefit/loyalty` (publik, rate limit 30/menit,
   read-only: saldo, tier, 15 entri ledger terakhir + balanceAfter, jumlah
   tebusan); `GET /api/b2b/directory` (publik, filter q/category/city/tier/
   sort + facets kota & kategori); `GET /api/certificates/integrity`
   (admin/verifikator, teraudit `CERT_INTEGRITY_SCAN`).
3. **Integrasi ke engine existing** — `POST /api/merchants/redeem` dan
   `POST /api/benefits/redeem` kini menerima nomor Credential (MUH-…):
   diresolve ke kartu poin tertaut; **credential harus AKTIF untuk memakai**
   (non-AKTIF → 403); tier gate merchant tetap dari poin kartu; tebusan
   benefit tetap memotong poin lewat PointLedger (`REDEEM`, balanceAfter).
   Payload lama (KTA-…) 100% kompatibel.
4. **`GET /api/certificates/verify` diperluas** — blok `crossCheck` ditambah
   pada respons verifikasi publik QR (field lama tak berubah).
5. **Halaman publik `/bisnis`** — Directory B2B SSR dengan filter kategori/
   kota/tier + pencarian + pengurutan (form GET, bekerja tanpa JS), kartu mitra
   (diskon, kota, kontak, tier minimal), responsif.
6. **UI CMS** — section `BenefitNetwork` di panel "Benefit & Poin KTA":
   pencarian taut loyalty via nomor credential (saldo/tier/riwayat ledger) dan
   pemindaian integritas Academy↔Certificate dengan daftar anomali.

## D. File yang Dibuat/Diubah
- Dibuat: `src/lib/benefit-network.ts`, API loyalty + directory + integrity,
  `src/app/bisnis/page.tsx`, `admin-benefit-network.tsx`,
  `seed-benefit-uji.ts` (fixture self-contained), `smoke-benefit.sh`.
- Diubah: `merchants/redeem`, `benefits/redeem`, `certificates/verify`
  (perluasan kompatibel), `admin-membership.tsx` (satu sisipan + import).
- **Tidak diubah**: schema/Prisma, `awardPoints`/`PointLedger`, tier, RBAC,
  halaman lama.

## E. Perubahan Database
**NOL migrasi.** Semua lewat tabel existing (PointLedger append-only,
MerchantRedemption, BenefitRedemption, Certificate/AcademyEnrollment).

## F. Hasil Pengujian (semua lulus)
| Uji | Hasil |
|---|---|
| `tsc --noEmit` / `eslint .` / `next build` (VERCEL=1) | **0 / 0 / LULUS** (3 route + halaman /bisnis terdaftar) |
| **Smoke hidup benefit (27 kasus HTTP)** | **27/27** — taut via email & legacyCardId; earn +50 → ledger `ADMIN` balanceAfter=550; tebus merchant via credential → poin utuh (diskon ≠ biaya poin); tebus benefit −100 → ledger `REDEEM` 450; tier gate KLASIK→PLATINUM 400; credential SUSPENDED → 403 tapi poin tetap terbaca; tanpa taut → linked:false + 404; status credential tetap ACTIVE setelah transaksi poin; filter directory kota/kategori/tier/q; `/bisnis` render; crossCheck VALID_MANIFEST & ANOMALI; integritas terdeteksi; staff 403; anonim 401; audit lengkap |
| Regresi PHASE 1–7 (db di-reset + fixture urutan) | **10/10 · 14/14 · 16/16 · 18/18 · 21/21 · 21/21 · 16/16** |
| QA visual (headless) | Halaman /bisnis + panel Benefit Network render benar — **0 error halaman** |

## G. Error yang Ditemukan & Diperbaiki
1. **Sandbox recycle menelan fixture db** — db dev baru tak punya lisensi
   (T-G3 P1 400) dan penomoran integration test bergeser. Diperbaiki dengan
   `prisma db push --force-reset` + pembangunan ulang fixture dalam URUTAN
   (users → backfill → integration test → seed P7 → seed P8), lalu seluruh
   regresi diulang hijau. Pelajaran: regresi bergantung state — urutan fixture
   harus deterministik.
2. Path `/api/benefits` ternyata berbentuk `{rows:[...]}` (bukan array) —
   parser smoke P8 dikoreksi.
3. Assertion saldo smoke tidak memperhitungkan kartu yang sama dipakai
   beberapa kasus (550/450) — dikoreksi dengan perhitungan eksplisit.
4. Grep halaman `/bisnis` gagal karena HTML meng-escape `&` → `&amp;` —
   asersi dikoreksi.
5. **Arkeologi fixture db fresh terungkap penuh**: `test-portal-integration`
   melakukan `deleteMany` person/company (menghapus fixture staf), dan fixture
   kepatuhan P7 menempel ke "company pertama" yang berubah-ubah. Diperbaiki:
   urutan fixture regresi didokumentasikan deterministik (identity → kartu via
   `seed-regresi-dev.ts` baru → backfill → portal-integration → user-fixture),
   dan `seed-compliance-uji.ts` kini SELALU upsert perusahaan UJI-NIB (bukan
   "company pertama"); asersi smoke P7 diubah netral per-fixture UJI-TIER-*
   (db dev boleh berisi dokumen demo lain).

## H. Status Penyelesaian
**PHASE 8: 100% SELESAI & TERVERIFIKASI.** Loyalty taut Credential, partner
discount via credential, directory B2B publik dengan filter, dan verifikasi
silang Academy↔Certificate hidup di atas engine existing; ledger tetap
append-only; guardrail **poin ≠ izin** teruji eksplisit (T-5, T-8, T-10).

## I. Risiko yang Masih Ada
1. Tautan loyalty via email person bergantung kualitas data email (duplikat
   email antar member masih memakai entri pertama) — perlu aturan dedup di
   masa depan.
2. Directory B2B baru meng-cover MerchantPartner; MosquePartner (kemitraan
   masjid) belum tampil di directory publik — menunggu keputusan presentasi.
3. Verifikasi keberlakuan discount di lokasi mitra masih manual (kode BNF /
   bukti petugas); integrasi POS mitra di luar scope ROADMAP fase 8.
4. `/bisnis` dan `/api/b2b/directory` publik — data mitra memang publik, tetapi
   bila nanti ada benefit khusus perusahaan tertentu, perlu lapisan hak akses.

## J. Langkah Berikutnya
**PHASE 9 — Event & Travel Ops (ROADMAP fase 9)**: Trip Operator Pass (masa
penugasan), Event Pass + QR check-in tipe B, Pilgrim Card digital (privasi
ketat); guardrail QR dinamis & tidak ada data sensitif di QR publik. Setelah
itu PHASE 10 — Security & Production (MFA peran sensitif, hardening, Postgres
+ cron — keputusan owner).
