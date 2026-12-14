# PHASE 9 REPORT — Event & Travel Ops (DIEKSEKUSI & TERVERIFIKASI)

> Laporan format brief §32 (A–J). Basis: commit `512012b` (PHASE 8) + blueprint
> ROADMAP fase 9: *Trip Operator Pass (masa penugasan), Event Pass + QR check-in
> (tipe B), Pilgrim Card digital (privasi ketat) — QR dinamis; T-24; tidak ada
> data sensitif di QR publik*. Branch `feature/muhdin-smart-identity`
> (kemudian di-merge ke `main` — f9c8c90).

## A. Nama Tahap
PHASE 9 — Event & Travel Ops: EventPass (kuota + QR check-in gate teraudit),
TripOperatorPass (pass penugasan operator, terikat lisensi + status credential),
dan pilarga privasi ketat (PilgrimCard tetap sumber data; tidak ada PII di QR).

## B. Tujuan
Menutup kebutuhan operasional perjalanan & acara (T-24) tanpa menyimpan data
sensitif di QR publik dan tanpa mengubah model/UX lama.

## C. Yang Dibangun
1. `src/lib/trip-ops.ts` — issue/check-in EventPass (keputusan OK | DUPLICATE |
   EXPIRED | SUSPENDED | REVOKED | NOT_FOUND | WRONG_EVENT), hash token opak
   SHA-256 (token mentah tak pernah disimpan), TripOperatorPass masa penugasan,
   guardrail poin ≠ izin (credential SUSPENDED menolak terbit/check-in real-time).
2. API `/api/passes/event` (CRUD kuota), `/api/passes/event/[id]`, `/api/passes/checkin`
   (publik, rate limit 30/menit, append-only PassScan), `/api/passes/scans`,
   `/api/passes/trip-operator` + `[id]` + `/verify`.
3. UI CMS `admin-trip-ops.tsx` (event, pass, kiosk check-in, scan log) +
   `ops-checkin-button.tsx` untuk halaman operasi.
4. Skema aditif: `Event`, `EventPass`, `PassScan`, `TripOperatorPass` (+ relasi
   `PassScan` dua arah eksplisit — pasangan relasi Prisma).

## D. File yang Dibuat/Diubah
- Baru: `src/lib/trip-ops.ts`, `src/app/api/passes/**` (6 route),
  `src/components/admin/admin-trip-ops.tsx`, `src/components/views/ops-checkin-button.tsx`,
  `scripts/smoke-tripops.sh`, `scripts/seed-tripops-uji.ts`, `scripts/p9-schema-fix.py`.
- Ubah: `prisma/schema.prisma` (4 model aditif), `admin-view.tsx`, `home-view.tsx`,
  `src/lib/roles.ts` (SECTION_ROLES), `docs/smart-identity/*`.

## E. Perubahan Database
Aditif murni (`prisma db push`, tanpa DROP): 4 model baru + index; tabel lama tak tersentuh.

## F. Hasil Pengujian (semua lulus)
- Smoke `scripts/smoke-tripops.sh` — **23/23 lulus** di server produksi
  (`next start`): T-1..T-15b mencakup terbit pass, dedup check-in (DUPLICATE),
  token acak → NOT_FOUND append-only, SUSPENDED ditolak di pintu, guardRole
  penerbit/pemeriksa, AuditLog penerbitan (T-15b).
- Build `VERCEL=1` hijau; tsc/eslint 0 error; regressi semua smoke fase lama hijau.

## G. Error yang Ditemukan & Diperbaiki
1. `guardRole` kini async (sesi dari cookie) — semua route passes menunggu
   `await guardRole(...)` (sempat 500 saat diuji; diperbaiki sebelum komit).
2. Panel trip-ops: `setScans(apiGet(...))` meng-set array Promise → crash
   `scans.map` (chunk lama tampak di browser karena cache dev) — diperbaiki ke
   `setScans((await apiGet(...)).rows)`.
3. `ops-checkin-button.tsx`: guard `dec` dipindah ke atas sebelum dipakai
   (TypeScript narrowing — `dec possibly null`).

## H. Status Penyelesaian
SELESAI — commit `77d4977` di `feature/muhdin-smart-identity`; 2026-12-14
branch di-merge ke `main` (merge commit `f9c8c90`), branch feature dihapus.

## I. Risiko yang Masih Ada
- Kiosk check-in bergantung jaringan; offline queue belum ada (opsi PHASE 10+).
- Pilgrim Card digital privasi ketat: data medis/kontak darurat tetap TIDAK
  pernah masuk QR/payload publik — wajib dijaga pada fitur lanjutan.

## J. Langkah Berikutnya
PHASE 10 — Security & Production (MFA wajib peran sensitif, hardening,
monitoring, backup test, dokumentasi incident response; Postgres menunggu
keputusan owner).
