# PHASE 10 REPORT — Security & Production (DIEKSEKUSI & TERVERIFIKASI)

> Laporan format brief §32 (A–J). Basis: merge `f9c8c90` (PHASE 1–9 di `main`)
> + blueprint ROADMAP fase 10: *MFA wajib peran sensitif, hardening checklist,
> Postgres (keputusan owner), monitoring, backup test, dokumentasi + training —
> siap skala nasional; checklist SECURITY-PLAN §6 penuh*. Branch tunggal `main`.

## A. Nama Tahap
PHASE 10 — Security & Production: penutupan seluruh butir checklist
SECURITY-PLAN §6 kecuali Postgres (M7 — menunggu keputusan owner, jalur sudah
didokumentasikan).

## B. Tujuan
Menjadikan hasil PHASE 1–9 layak produksi nasional: kontrol akses berlapis
(MFA), pengawasan error ter-sanitasi, pemulihan bencana teruji, dan prosedur
insiden tertulis — tanpa mengubah perilaku API/UX yang sudah stabil.

## C. Yang Dibangun

### 1. MFA wajib peran sensitif (SECURITY-PLAN §2: TOTP penerbit/pemeriksa)
- `SENSITIVE_ROLES` = SUPER_ADMIN, ADMIN, VERIFIKATOR, MEMBERSHIP_ADMIN,
  MEMBERSHIP_REVIEWER, CARD_ISSUER (roles.ts). EDITOR (konten) &
  COMPANY_STAFF (terbatas perusahaan) sukarela.
- **Masa tenggang**: login pertama tanpa TOTP membuka tenggang
  `MFA_GRACE_DAYS` (bawaan 7 hari, env). Tenggat TIDAK diputar ulang saat
  login berikutnya (tak bisa di-reset logout/login).
- **Enforcement tunggal** di `guardRole()`/`guardSuperAdmin()` — lewat tenggat
  → `403 MFA_REQUIRED` untuk SEMUA aksi ber-guard; jalur pendaftaran
  `/api/auth/2fa` tetap terbuka (tidak lewat guard) → tidak ada deadlock.
- `disable` 2FA peran sensitif → tenggang ulang 1 hari + audit; `enable` →
  `mfaEnrolledAt` dicatat, tenggat dibersihkan.
- UI: banner CMS amber (tenggang) / merah (terkunci) dengan tombol langsung ke
  menu Keamanan; panel Keamanan menampilkan batas pendaftaran; refresh status
  otomatis saat menu Keamanan dibuka.

### 2. Error monitoring tanpa data sensitif
- `src/lib/monitor.ts` `captureError(scope, err, opts)` → tabel **ErrorLog**
  (baru): redaksi kunci sensitif (password/token/secret/nik/paspor/…), pesan
  maks 2KB, meta maks 1KB, path tanpa query (token QR tak pernah masuk log),
  best-effort (gagal log tak pernah menggagalkan permintaan).
- Terpasang di 6 titik: auth.login, credentials.list/issue, pass.checkin,
  verify.token (balasan tetap 404 seragam — anti-enumerasi tak boleh bocor via
  error), jamaah-docs.list/create.
- `GET /api/monitor/errors` — 100 error terbaru + rekap per-scope 24 jam,
  khusus SUPER_ADMIN (teruji: admin biasa 403).

### 3. Backup & restore test terjadwal («Dua Rumah», retensi 14)
- `scripts/backup-db.ts` di-upgrade: snapshot **`VACUUM INTO`** (transaksional
  konsisten saat WAL aktif; bukan salin file mentah) + drill integrity +
  retensi 14 generasi. Contoh cron sudah di header script.
- `scripts/restore-test.ts` (baru): pulihkan backup terbaru → `PRAGMA
  integrity_check` + cocokkan jumlah baris 7 tabel inti vs DB hidup.

### 4. Rotasi kunci vault
- `scripts/rotate-vault-key.ts` (baru): re-encrypt field `enc:v1:` (JamaahDoc:
  docNo/fileUrl/note) kunci lama → baru dalam satu transaksi, verifikasi
  terdekripsi dgn kunci baru, mode `--dry-run`, laporan jumlah field.

### 5. Penetration test ringan (enumerasi, authz, upload)
- `scripts/test-pentest-basic.ts` (baru): sweep 7 endpoint tanpa sesi → 401;
  authz lintas peran (EDITOR & COMPANY_STAFF akun uji) → 403; anti-enumerasi
  token (404 seragam); check-in token asing → NOT_FOUND teraudit (publik
  by-design); burst rate limit verify/check-in → 429.
- Melengkapi `scripts/pentest-berkala.mts` (R-080) yang sudah ada.
- **Upload**: tidak ada endpoint upload file di repo (dokumen via URL
  terenkripsi AES-256-GCM, input zod) — permukaan upload kosong.

### 6. Dependency audit & dokumentasi
- `scripts/audit-deps.sh` (R-083, sudah ada) dipertahankan — di sandbox lari
  tanpa jaringan registry npm sehingga *dilewati dengan catatan*; wajib
  dijalankan berkala di env owner (mingguan, cron).
- `docs/smart-identity/INCIDENT-RESPONSE.md` (baru): prosedur satu halaman
  deteksi → kurangi akses → notifikasi → laporan + templat pesan.

## D. File yang Dibuat/Diubah
- Baru: `src/lib/monitor.ts`, `src/app/api/monitor/errors/route.ts`,
  `scripts/restore-test.ts`, `scripts/rotate-vault-key.ts`,
  `scripts/test-mfa-integration.ts`, `scripts/test-pentest-basic.ts`,
  `docs/smart-identity/INCIDENT-RESPONSE.md`, `docs/smart-identity/PHASE9-REPORT.md`
  (mengisi laporan fase 9 yang belum tertulis), laporan ini.
- Ubah: `prisma/schema.prisma`, `src/lib/roles.ts`, `src/lib/api-helpers.ts`,
  `src/lib/credential/credential.ts`, routes auth (login/me/2fa),
  `src/app/api/{credentials,passes/checkin,verify/token,jamaah-docs}/route.ts`,
  `src/components/admin/{admin-view,admin-security}.tsx`, `src/lib/types.ts`,
  `scripts/backup-db.ts`, `docs/smart-identity/{ROADMAP,SECURITY-PLAN,README}.md`.

## E. Perubahan Database
Aditif murni (`prisma db push` — tanpa DROP, gate migrasi lulus):
- `User.mfaGraceUntil DateTime?`, `User.mfaEnrolledAt DateTime?`
- Model `ErrorLog` (scope, message, path, userId, meta, createdAt + 2 index).

## F. Hasil Pengujian (semua lulus)
| Gate | Hasil |
|---|---|
| `prisma validate` + `db push` | hijau, aditif |
| `tsc --noEmit` / `eslint` | 0 error (2 warning lama P9, non-blokir) |
| Build `VERCEL=1` | hijau (catatan: butuh bersihkan proses lama + heap 2048 — OOM SIGKILL saat percobaan pertama) |
| Regresi 9 smoke | **ALL HIJAU**: portal 16, identity 10, credential **14**, profile 21, verify 18, wallet 21, compliance 16, benefit 27, tripops 23 |
| Regresi KTA lama | `KTA-2026-00001` → 200 (dual verification utuh) |
| **T-30 MFA** (`test-mfa-integration.ts`) | **11/11**: tenggang sekali-buka, kunci setelah tenggat, pendaftaran tetap terbuka, unlock setelah enable, mfaEnrolledAt, tenggang ulang 1 hari setelah disable, blok /me |
| Monitor | captureError tervalidasi end-to-end (login malformed → ErrorLog terisi, pesan aman); RBAC 200/403 |
| Backup + restore | backup drill `ok`; restore-test **9/9** (integritas + 7 tabel cocok vs hidup) |
| Rotasi vault | dry-run 3 field → rotasi A → verifikasi kunci baru → rotasi balik → plaintext asli pulih (`PENTEST-ROTASI-999`) |
| Pentest R-080 | **31/31** (header, gerbang auth, webhook, injeksi, IDOR, rate limit) |
| Pentest P10 baru | **20/20** (sweep 401, authz 403, 404 seragam, 429) |
| Dependency audit | dilewati dengan catatan (tanpa akses registry npm di sandbox) — jalankan di env owner |

## G. Error yang Ditemukan & Diperbaiki
1. **T-G9 backfill 500** — `Unique constraint cardNo`: Credential smart-issued
   (`KTA-2026-90010`, tanpa legacyCardId) bentrok MemberCard lama bernomor sama.
   Skip backfill hanya cek `legacyCardId`. **Fix**: idempotensi ganda di
   `shadowFromLegacyCard` — skip juga bila Credential dgn `cardNo` sama ada;
   smoke-credential kembali 14/14 (robust sejak kondisi data apa pun).
2. **429 massal saat regresi beruntun** — blocklist adaptif per-IP (R-062)
   menghukum burst smoke beruntun dari IP sama (bukan regresi kode). Mitigasi
   prosedur QA: smoke dengan burst dijalankan terpisah / server di-restart.
3. **Script uji password plaintext** — akun uji dibuat langsung via Prisma
   tanpa format `salt:hash` → login 401; diperbaiki (scrypt inline dgn format
   lib/auth).
4. **Pentest P-1 salah asumsi** — `/api/passes/checkin` publik by-design
   (petugas gate, keputusan teraudit); asersi diubah ke "NOT_FOUND teraudit",
   bukan 401.
5. **OOM build** — worker TypeScript di-SIGKILL saat build dengan server lama
   masih hidup; diatasi `NODE_OPTIONS=--max-old-space-size=2048` + bersihkan
   proses (prosedur dicatat di sini, bukan perubahan kode).

## H. Status Penyelesaihan
SELESAI — checklist SECURITY-PLAN §6: 6 dari 7 butir dieksekusi & terverifikasi;
Postgres (M7) sengaja TIDAK dieksekusi sesuai MIGRATION-PLAN («tidak dilakukan
sampai owner memutuskan»; jalur Vercel + Prisma Postgres + skrip migrasi sudah
didokumentasikan). Commit di `main` (branch tunggal).

## I. Risiko yang Masih Ada
- SQLite produksi: satu penulis — bulk besar tetap antrean berurutan; Postgres
  menunggu keputusan owner (M7).
- MFA: pemulihan akun kehilangan authenticator masih via SUPER_ADMIN
  (reset secret) — SOP di INCIDENT-RESPONSE.md.
- Dependency audit & penetration test eksternal: perlu env owner/jadwal berkala.

## J. Langkah Berikutnya
1. Owner: putuskan Postgres (M7) + isi `VAULT_KEY` & `MFA_GRACE_DAYS` produksi.
2. Jadwalkan cron: backup 6 jam (`backup-db.ts`), restore test mingguan,
   `audit-deps.sh` mingguan, `pentest-berkala.mts` bulanan.
3. Edukasi staf: aktifkan 2FA sebelum tenggat (banner CMS sudah memandu);
   baca INCIDENT-RESPONSE.md sekali bersama.
4. ROADMAP SMART IDENTITY: 11/11 fase selesai — pemeliharaan + umpan balik
   pengguna jadi fokus berikutnya.
