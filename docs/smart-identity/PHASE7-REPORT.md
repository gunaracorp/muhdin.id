# PHASE 7 REPORT — Compliance Intelligence (DIEKSEKUSI & TERVERIFIKASI)

> Laporan format brief §32 (A–J). Basis: commit `081c727` (PHASE 6) + blueprint
> ROADMAP fase 7: *Compliance center (RegistryDoc + reminder 90/60/30/14/7/hari
> + lewat), laporan, pengingat — integrasi engine existing — guardrail: pengingat
> hanya utk dokumen bertanggal*. Branch `feature/muhdin-smart-identity`. Main
> tetap `b873183`.

## A. Nama Tahap
PHASE 7 — Compliance Intelligence: pengingat berjenjang kepatuhan di atas
engine existing (Pindai Izin 360° v12.1 / `compliance-engine` + panel Compliance
Checker yang sudah ada) + laporan kepatuhan CSV + pengingat sekretariat.
**Nol perubahan skema** — pengingat & laporan memakai RegistryDoc + AuditLog.

## B. Tujuan
Sekretariat tahu dokumen mana yang segera berakhir (90/60/30/14/7 hari) atau
sudah lewat, dapat mengirim/menjadwalkan pengingat yang teraudit, dan mengunduh
laporan kepatuhan perusahaan — tanpa membangun ulang engine penilaian yang sudah
ada dan tanpa memperingatkan dokumen tanpa tanggal.

## C. Yang Dibangun
1. **Lib `compliance-reminders.ts`** — pemetaan `validUntil` RegistryDoc ke tier
   **LEWAT / ≤7 / ≤14 / ≤30 / ≤60 / ≤90 / AMAN**; agregat per tier & per
   perusahaan (tier terburuk, jumlah dokumen perlu perhatian, jumlah tanpa
   tanggal). GUARDRAIL dienforcement di kode: dokumen tanpa tanggal
   (`validUntil = null`) **tidak pernah masuk tier** — hanya dilaporkan
   sebagai "tidak diperingatkan".
2. **API `GET/POST /api/compliance/reminders`** (SUPER_ADMIN/ADMIN/VERIFIKATOR):
   - GET: agregat tier + daftar dokumen perlu perhatian + ringkasan perusahaan
     (terburuk dulu); view teraudit (`COMPLIANCE_REMINDERS_VIEW`).
   - POST `{action:"send", companyId}`: pengingat manual satu perusahaan →
     AuditLog `COMPLIANCE_REMINDER` (detail JSON: worstTier, jumlah, daftar
     dokumen, pelaksana) — rate limit 20/jam; tanpa sasaran → 404.
   - POST `{action:"sweep"}`: **pengingat harian idempoten** untuk semua
     perusahaan perlu perhatian — perusahaan dengan pengingat <24 jam untuk
     tier terburuk yang sama dilewati (aman dipasang sebagai cron Vercel nanti).
3. **API `GET /api/compliance/export`** — **laporan CSV** (BOM UTF-8, Excel-safe):
   header ringkasan (jumlah perusahaan, dokumen bertanggal, tanpa tanggal,
   ringkasan tier) + satu baris per perusahaan: NIB, nama, kota, **skor/grade/
   risk live** dari engine Pindai Izin 360°, jumlah dokumen per tier, tanpa
   tanggal, dan total perlu perhatian; diunduh teraudit
   (`COMPLIANCE_REPORT`). Dipisah dari `/api/compliance/report` (dossier JSON
   publik v12.1 yang sudah ada — tidak disentuh).
4. **UI "Pengingat Berjenjang"** di panel Compliance Checker existing
   (`ComplianceReminders`, disisipkan di atas panel audit — struktur panel lama
   tak berubah): kartu angka per tier (klik = filter), tombol **Jalankan
   Pengingat Harian**, **Unduh Laporan CSV**, tabel perusahaan (tier terburuk +
   tombol kirim per baris), daftar dokumen dengan badge tier & sisa hari,
   filter tier + pencarian (perusahaan/NIB/jenis/nomor), teks guardrail.

## D. File yang Dibuat/Diubah
- Dibuat: `src/lib/compliance-reminders.ts`, API reminders + export,
  `admin-compliance-reminders.tsx`, `seed-compliance-uji.ts` (fixture tier
  self-contained), `smoke-compliance.sh`.
- Diubah: `admin-compliance.tsx` (satu sisipan section + import),
  `smoke-profile.sh` (fixture P5 kini memperbarui lisensi uji bila sudah ada —
  perbaikan kerapuhan urutan smoke), docs README.
- **Tidak diubah**: schema, engine penilaian, dossier publik `/report`,
  halaman publik, sistem lama.

## E. Perubahan Database
**NOL.** Tier dihitung dari `RegistryDoc.validUntil` (nullable); pengingat =
AuditLog `COMPLIANCE_REMINDER` append-only; laporan = hitungan live.

## F. Hasil Pengujian (semua lulus)
| Uji | Hasil |
|---|---|
| `tsc --noEmit` / `eslint .` / `next build` (VERCEL=1) | **0 / 0 / LULUS** (2 route baru terdaftar) |
| **Smoke hidup compliance (16 kasus HTTP)** | **16/16** — tier mapping tepat dari fixture (Lewat=1, ≤7=1, ≤14=0, ≤30=1, ≤60=1, ≤90=1, Aman=1); guardrail tanpa-tanggal (tak masuk items, dilaporkan); sweep pertama sent=1 → sweep kedua segera **skipped (idempoten 24 jam)**; pengiriman manual worstTier LEWAT; tanpa sasaran 404; staff 403; anonim 401; CSV struktur lengkap; rate limit send ke-21 **429**; audit REMINDER/REPORT/REMINDERS_VIEW |
| Regresi PHASE 1–6 | **10/10 · 14/14 · 16/16 · 18/18 · 21/21 · 21/21** |
| QA visual (headless) | Section render benar (tier, tabel, filter, daftar, guardrail) — **0 error halaman** |

## G. Error yang Ditemukan & Diperbaiki
1. **Fixture smoke P5 rapuh terungkap oleh regresi**: P1 (identity) membuat/
   mengubah lisensi uji `checkedBy:"Smoke Test"`; T-1b P5 hanya membuat lisensi
   bila perusahaan belum punya → assertion petugas gagal pada urutan tertentu.
   Diperbaiki: T-1b kini **memperbarui** lisensi uji ke state yang dijanjikan.
2. Path tabrakan: `/api/compliance/report` ternyata sudah ada (dossier publik
   v12.1) → laporan CSV diarahkan ke `/api/compliance/export`.
3. Sweep smoke diuji setelah send manual → selalu skipped (idempoten bekerja
   seperti dirancang) → urutan smoke diubah: sweep "pertama" diuji sebelum send;
   fixture membersihkan jejak pengingat uji agar kondisi awal deterministik.
4. Assertion `totalDocs>=7` salah konteks (7 fixture − 1 tanpa tanggal = 6
   dokumen bertanggal) → diperbaiki ke ≥6.

## H. Status Penyelesaian
**PHASE 7: 100% SELESAI & TERVERIFIKASI.** Pengingat berjenjang 90/60/30/14/7 +
lewat hidup di atas engine existing, laporan CSV siap diunduh, pengingat
teraudit & idempoten — nol migrasi, seluruh regresi hijau, guardrail
"pengingat hanya utk dokumen bertanggal" terenforcement di kode & teruji.

## I. Risiko yang Masih Ada
1. Sweep harian belum terpasang sebagai cron terjadwal (endpoint siap; keputusan
   cron Vercel/ops menunggu persetujuan owner — ROADMAP fase 10).
2. Pengingat = jejak audit sekretariat (in-app); **email/WA belum dikirim**
   (engine audit existing sudah punya jalur email+WA untuk temuan KRITIS —
   pengingat berjenjang sengaja tidak mengirim massal tanpa keputusan owner).
3. Skor/grade/risk di CSV dihitung live per perusahaan (satu query perusahaan)
   — untuk registri puluhan ribu perlu batch/cache.
4. Dokumen tanpa tanggal tidak diperingatkan (guardrail) — perlu prosedur
   sekretariat untuk melengkapi tanggal dokumen wajib agar masuk pengingat.

## J. Langkah Berikutnya
**PHASE 8 — Benefit & Business Network (ROADMAP fase 8)**: loyalty taut
Credential, partner discount, directory B2B dengan filter, verifikasi
Academy↔Certificate; guardrail: ledger tetap audit-friendly, poin ≠ izin.
