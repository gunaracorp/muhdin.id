# PHASE 4 REPORT — Token QR & Halaman Verifikasi Publik M5 (DIEKSEKUSI & TERVERIFIKASI)

> Laporan format brief §32 (A–J). Basis: commit `1bbedb6` (PHASE 3) + blueprint
> MIGRATION-PLAN M5, ARCHITECTURE opsi A, ROADMAP PHASE 4, TEST-PLAN T-12/T-25/T-23.
> Branch `feature/muhdin-smart-identity`. Main tetap `b873183`. Lingkungan:
> sandbox ter-recycle — repo diklon ulang, DB demo dibangun ulang (backfill +
> fixture + lisensi rehearsal) tanpa insiden.

## A. Nama Tahap
PHASE 4 — Token QR & Halaman Verifikasi Publik (M5): `/verify/c/[token]` SSR,
rotasi/revocation token, rate limit + audit pemindaian, anti-enumerasi.
**Tanpa tabel baru** (memakai `CredentialToken` dari PHASE 2).

## B. Tujuan
QR kartu memuat URL verifikasi ber-token opak (bukan nomor berurutan); halaman
publik menampilkan **hanya field aman**; token lama mati seketika saat rotasi/
revocation; jalur nomor lama (KTA & MUH-) tetap berfungsi — dual verification.

## C. Yang Dibangun
1. **Lib `verify-public.ts`** (DI, murni): hash SHA-256 → lookup token; peta
   status lengkap VALID/ACTIVE/PENDING/EXPIRED/SUSPENDED/REVOKED/VERIFICATION
   REQUIRED/NOT FOUND; **anti-enumerasi**: token tak dikenal, format salah,
   dicabut, kedaluwarsa, dan kartu SUPERSEDED → objek NOT FOUND yang PERSIS sama.
   Field aman: jenis kartu, nomor bertopeng (`MUH-PPIU-2026-••0042`),
   nama ORGANISASI (bukan person), tahun terbit, berlaku s.d., templat + blok
   **Keanggotaan ≠ blok Izin** (verifyStatus izin tampil terpisah). Tanpa nama
   person, kontak, poin. Riwayat pemindaian: `useCount`+`lastUsedAt` per token.
2. **Halaman publik SSR** `src/app/verify/c/[token]/page.tsx`: rate limit 30/menit
   per IP (melewati batas → halaman "Terlalu banyak permintaan" + audit), status
   berwarna per state, noindex (URL token unik & rahasia).
3. **API publik** `/api/verify/token` (GET/POST): 200 field aman; gagal token →
   **404 dengan body seragam** `{error:"NOT FOUND",status:"NOT_FOUND"}` (T-23);
   melewati batas → 429; setiap pemindaian → `VERIFY_TOKEN_SCAN` teraudit,
   **token mentah tidak pernah dicatat**.
4. **API CMS** `/api/credentials/[id]/token`: GET metadata token (tanpa raw/hash);
   POST rotate (raw **SEKALI-LIHAT** + verifikasi event `TOKEN_ROTATED` byUser) dan
   revoke (`TOKEN_REVOKED`). Peran: SUPER_ADMIN/ADMIN/CARD_ISSUER. Token lama MATI
   seketika (dihitung per-request dari `revokedAt` — pola T-02k PHASE 3).
5. **Konsistensi reissue (T-25)**: `reissueCredential` kini mematikan token kartu
   lama (SUPERSEDED bukan dokumen valid — QR-nya ikut berhenti).
6. **UI CMS**: dialog "QR Token" di panel Kartu Digital & tab Kartu Portal
   Perusahaan — metadata riwayat (dipakai N×, dicabut), Rotasi → tampil raw sekali
   + **QR dirender klien** + unduh PNG + salin tautan; Cabut dengan konfirmasi.
7. **Dual verification tetap**: QR PDF memakai URL nomor (`/#/verifikasi-kta/<no>`)
   dan `/api/cards/verify` — KTA lama & MUH- tetap 200 (M5 blueprint: URL lama
   tetap berfungsi; QR ber-token disebarkan via regenerasi per kartu dari CMS).

## D. File yang Dibuat/Diubah
- Dibuat: `verify-public.ts`, halaman `/verify/c/[token]`, 2 API baru, dialog
  `admin-token-dialog.tsx`, 2 skrip uji (test-token-integration, smoke-verify).
- Diubah (aditif): `credential.ts` (reissue → revokeTokens + import), 2 panel CMS
  (tombol QR Token).
- **Tidak diubah**: skema DB (nol migrasi), MemberCard/KTA, halaman publik lama.

## E. Perubahan Database
**Tidak ada.** Semua memakai `CredentialToken` (PHASE 2: tokenHash unik, kind,
expiresAt, revokedAt, useCount, lastUsedAt) + `CredentialEvent` + `AuditLog`.

## F. Hasil Pengujian (semua lulus)
| Uji | Hasil |
|---|---|
| `tsc --noEmit` / `eslint .` / `next build` (VERCEL=1) | **0 / 0 / LULUS** (3 route baru terdaftar) |
| Integrasi token (DB sekali-pakai) | **18/18** — T-12 field aman+topeng+riwayat; T-25 rotasi/revoke/reissue/SUPERSEDED → token lama NOT FOUND; T-23 NOT FOUND seragam (unknown/format salah/bentuk sama); hash-only (raw tak tersimpan); mask MUH & KTA |
| **Smoke hidup verify (18 kasus HTTP)** | **18/18** — halaman VALID + topeng + dua blok; API 200; rotasi ulang → lama 404/halaman NOT FOUND; 404 body identik; **429 setelah 30/menit**; audit scan ada & **raw tidak bocor di audit**; PII bersih di konten; **verifikasi nomor KTA lama tetap 200** |
| Regresi PHASE 1/2/3 | **10/10, 14/14, 16/16** |
| QA visual (headless) | Halaman verifikasi render benar (status AKTIF, nomor bertopeng, blok terpisah) — **0 error halaman** |

## G. Error yang Ditemukan & Diperbaiki
1. Uji pertama: `issueCredential` butuh `withToken: true` untuk membuat token —
   test diperbaiki (bukan bug produksi).
2. JSX rusak setelah sisip tombol (dua child dalam satu ekspresi) → typecheck
   menangkap; tombol QR Token dipindah keluar kondisional.
3. `maskCardNo` tak menangani nomor KTA 5-digit → regex `(\d{5,6})`.
4. **False positive smoke**: (a) RAW1 kosong akibat V-0 gagal → `grep ""`
   mencocokkan semua baris → "bocor audit" palsu (uji terkendali membuktikan
   0 kecocokan); (b) V-8 mendeteksi `@`/`628…` di halaman — ternyata **JSON-LD
   SEO situs global** (schema.org contactPoint organisasi) dari layout root,
   bukan data pemegang kartu → pemeriksa PII kini membuang `<script>` dulu.
5. Desain smoke rate-limit memakai `X-Forwarded-For` unik agar IP nyata tidak
   terkena blocklist adaptif R-062 (pelajaran PHASE 3).

## H. Status Penyelesaian
**PHASE 4 (M5): 100% SELESAI & TERVERIFIKASI.** QR ber-token opak ber-hash hidup
end-to-end (terbit → rotasi dari CMS → halaman publik → mati seketika), tanpa
satu pun migrasi DB, seluruh regresi hijau.

## I. Risiko yang Masih Ada
1. `/verify/p/[token]` (person) & `/verify/e/[token]` (event) sesuai SECURITY-PLAN
   belum dibangun — jalur `/verify/c` siap diikuti pola yang sama.
2. QR PDF masih URL nomor (dual verification); kartu ber-token QR disebarkan via
   unduhan PNG dari CMS (raw sekali-lihat). Bila nanti PDF harus ber-token,
   perlu keputusan arsitektur (raw tak disimpan — PDF harus dirender saat
   terbit/rotasi, bukan diunduh ulang).
3. Rate limit halaman publik mengandalkan `x-forwarded-for` — produksi wajib
   proxy yang meneruskan IP sebenarnya (sama dengan catatan PHASE 3).
4. Halaman verifikasi belum menyimpan riwayat "siapa memindai" di luar
   useCount/audit — cukup untuk M5; analytics lanjutan bisa jadi M6.

## J. Langkah Berikutnya
**PHASE 5 — Trust Passport 360° (ROADMAP fase 5)**: profil publik perusahaan
`#/company/<slug>` dengan level verifikasi (Self Declared → Verified by MUHDIN),
privacy settings, tautan ke Pindai Izin 360° — status keanggotaan dan izin tetap
tampil terpisah (fondasi sudah ada di verify-public + portal overview). Panel
riwayat pemindaian token (useCount/lastUsedAt) bisa disisipkan di CMS kartu
sebagai bagian fase ini atau pendamping M6.
