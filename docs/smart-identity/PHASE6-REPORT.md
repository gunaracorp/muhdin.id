# PHASE 6 REPORT — Digital Wallet (DIEKSEKUSI & TERVERIFIKASI)

> Laporan format brief §32 (A–J). Basis: commit `5a05363` (PHASE 5) + blueprint
> ROADMAP fase 6 (`#/wallet` carousel, QR show, PDF, renewal/reissue/lost
> report, Add to Home Screen, notifikasi — guardrail: semua kartu holder tampil;
> redeem tetap jalan), ARCHITECTURE §7, MIGRATION-PLAN M6. Branch
> `feature/muhdin-smart-identity`. Main tetap `b873183`.

## A. Nama Tahap
PHASE 6 — Digital Wallet: wallet holder (semua kartu perusahaan + personil
dalam satu tampilan), pengajuan renewal/reissue/lapor hilang, QR verifikasi,
PDF, notifikasi, Add to Home Screen. **Nol perubahan skema** (antrian permintaan
dari AuditLog; PDF/ZIP/manifest dari M6 sudah ada sejak PHASE 2/4).

## B. Tujuan
Holder melihat & mengelola semua kartunya di satu tempat dengan kewenangan
tepat: mengajukan (bukan mengubah) renewal/reissue/hilang, mendapatkan
notifikasi peristiwa kartu, dan membagikan QR verifikasi — tanpa membuka
kewenangan penerbit.

## C. Yang Dibangun
1. **API `GET /api/wallet/[companyId]`** — SEMUA kartu holder: kartu perusahaan
   (KTA BPW/PPIU/PIHK) + kartu personil (Authorized/Professional/Pass/…),
   status, masa berlaku, binding keanggotaan/izin, **histori per kartu** dari
   AuditLog (entity=Credential, entityId=cardNo), **antrean pengajuan menunggu**
   (heuristik: dianggap diproses bila setelah pengajuan ada tindakan admin pada
   kartu yang sama — CREDENTIAL_STATUS/CREDENTIAL_REISSUE/TOKEN_ROTATED/
   TOKEN_REVOKED), feed **notifikasi** peristiwa terbaru. Isolasi COMPANY_STAFF
   server-side (`checkCompanyAccess` — T-19/T-02k), semua akses teraudit
   (WALLET_VIEW / PORTAL_DENIED).
2. **API `POST /api/wallet/[companyId]/requests`** — pengajuan holder
   RENEWAL/REISSUE/LOST + catatan; validasi: jenis dikenal, kartu ada, kartu
   **milik holder ini** (perusahaan atau personil perusahaannya → 403 bila
   bukan), kartu REVOKED/SUPERSEDED hanya boleh LOST. Pengajuan = antrian
   (AuditLog `WALLET_REQUEST`, tanpa tabel baru); admin memproses via panel
   kartu existing (status/terbit ulang). Rate limit 10/jam (anti-spam).
3. **Panel CMS "Wallet"** (menu baru): picker perusahaan, **carousel kartu
   ID-1** (rasio 85,6×53,98 mm, tema warna per jenis, snap-scroll), detail
   status/masa berlaku/templat/binding, histori, aksi: **QR Verifikasi** (URL
   `/verifikasi-kta/<cardNo>` — dual verification PHASE 4, redeem tetap jalan),
   **QR Token sekali-lihat** (TokenDialog PHASE 4 — sesuai kewenangan penerbit),
   **Unduh PDF** (endpoint PHASE 2), **Ajukan Perpanjangan / Terbit Ulang /
   Lapor Hilang** (dialog + catatan), antrean pengajuan menunggu, feed
   notifikasi, tombol **"Tambahkan ke Layar Utama"** (beforeinstallprompt —
   manifest.webmanifest sudah ada).
4. **Perbaikan gating menu (temuan QA)**: `SECTION_ROLES` di `roles.ts` belum
   mencantumkan id `profil-publik` (PHASE 5) — menu tak pernah tampil di CMS
   meski panel berfungsi. Kini terdaftar: profil-publik (SUPER_ADMIN/ADMIN),
   wallet (sekumpulan peran portal, sama dengan endpoint).

## D. File yang Dibuat/Diubah
- Dibuat: API wallet (2 route), panel `admin-wallet.tsx`, `smoke-wallet.sh`.
- Diubah: `admin-view.tsx` (menu+render), `roles.ts` (SECTION_ROLES — perbaikan
  gating), docs README.
- **Tidak diubah**: Credential schema, token QR, halaman publik, sistem lama.

## E. Perubahan Database
**NOL.** Antrian permintaan & notifikasi memakai AuditLog yang ada; PDF, ZIP
bulk, manifest, dan pustaka (pdfkit, jszip, qrcode) sudah tersedia dari
blueprint/PHASE sebelumnya.

## F. Hasil Pengujian (semua lulus)
| Uji | Hasil |
|---|---|
| `tsc --noEmit` / `eslint .` / `next build` (VERCEL=1) | **0 / 0 / LULUS** (2 route baru terdaftar) |
| **Smoke hidup wallet (21 kasus HTTP)** | **21/21** — struktur wallet; staff penugasan 200 vs perusahaan lain **403 (T-19)**; tanpa login 401; pengajuan RENEWAL submitted & tampil di antrean; kind salah 400; kartu bogus 404; **kartu non-holder 403**; rate limit ke-11 **429**; admin memproses → antrean bersih; PDF 200 application/pdf; audit WALLET_VIEW + WALLET_REQUEST + PORTAL_DENIED |
| Regresi PHASE 1/2/3/4/5 | **10/10 · 14/14 · 16/16 · 18/18 · 21/21** (P1 sempat 429 login saat 6 smoke beruntun dalam ~2 menit — bucket IP, bukan regresi; rerun setelah jendela bucket → 10/10) |
| QA visual (headless) | Wallet render benar (carousel, detail, aksi, notifikasi, menu) — **0 error halaman** |

## G. Error yang Ditemukan & Diperbaiki
1. **QA menemukan cacat PHASE 5**: id `profil-publik` tidak ada di
   `SECTION_ROLES` → menu Profil Publik tak pernah tampil (panel berfungsi,
   tapi tak terjangkau dari UI). Diperbaiki + dicatat — pelajaran: QA visual
   PHASE 5 kemarin hanya mengecek halaman publik, bukan CMS.
2. Smoke salah asumsi perusahaan staff (endpoint daftar mengurutkan `desc`,
   fixture menugaskan perusahaan `asc` pertama) → perusahaan staff dicari via
   DB (`person-staff-uji` → CompanyPerson).
3. Heuristik "diproses": awalnya memuat `TOKEN_ISSUED` yang tidak pernah ada —
   diganti `TOKEN_REVOKED` (nama action nyata).
4. Regresi beruntun 6 smoke dalam ~2 menit memicu 429 login (bucket 10/menit
   per IP) — bukan regresi; smoke wallet memakai XFF unik per pengguna
   (pelajaran PHASE 5 dipermanenkan).

## H. Status Penyelesaian
**PHASE 6: 100% SELESAI & TERVERIFIKASI.** Wallet holder hidup: carousel semua
kartu, QR (nomor + token sekali-lihat), PDF, pengajuan renewal/reissue/hilang
dengan kewenangan benar, notifikasi, A2HS — nol migrasi, seluruh regresi hijau,
guardrail "semua kartu holder tampil; redeem tetap jalan" terpenuhi.

## I. Risiko yang Masih Ada
1. Pengajuan holder = antrian audit, belum ada UI khusus petugas untuk
   "menerima/menolak" pengajuan (petugas memproses via panel Kartu Digital;
   keterkaitan antrean↔aksi bersifat heuristik waktu). Kandidat penyempurnaan:
   status pengajuan eksplisit (kolom aditif atau tabel kecil).
2. Notifikasi = feed audit in-app; belum email/WA push (M6 menyebut email/WA —
   perlu keputusan provider & konten sebelum produksi).
3. A2HS mengandalkan beforeinstallprompt (Chrome/Android); iOS Safari butuh
   petunjuk manual (belum ada banner khusus iOS).
4. Nomor penuh kartu tampil untuk holder di wallet (sah — miliknya), tapi PDF
   yang dibagikan memuat nomor penuh: edukasi holder tetap perlu.

## J. Langkah Berikutnya
**PHASE 7 — Compliance Intelligence (ROADMAP fase 7)**: Compliance center
di atas RegistryDoc + **pengingat berjenjang 90/60/30/14/7 hari & lewat masa
berlaku**, laporan kepatuhan — integrasi engine existing; pengingat hanya untuk
dokumen bertanggal (guardrail).
