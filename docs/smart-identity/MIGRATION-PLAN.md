# MIGRATION PLAN — Multi-Card Architecture (Aman & Bertahap)

> Aturan induk (brief §3): **tidak ada destructive migration, tidak ada force push, tidak mengubah main langsung.** Semua di branch `feature/muhdin-smart-identity`. Data existing tidak pernah diubah bentuknya — hanya **ditambah** tabel/FK baru, lalu di-backfill.

## 0. Persiapan (wajib sebelum migrasi pertama)
1. Cadangkan: `bash scripts/make-backup.sh` (snapshot lokal) + verifikasi `backup-snapshot.mjs` (FTP «Dua Rumah») berjalan.
2. Catat jumlah baris baseline (untuk rekonsiliasi pasca-migrasi):
   `Member, MemberCard, PointLedger, BenefitRedemption, MembershipApplication, RegistryCompany, RegistryDoc, HajjPassport, PilgrimCard, Certificate`.
3. Pastikan 4 gate hijau: `tsc` / `eslint` / `build` / crawl 73/73.
4. Setiap langkah = satu commit kecil + satu migrasi bernama jelas (`prisma migrate dev --name identity_001_…`).

## 1. Urutan Fase Migrasi (aditif murni)

### M1 — Sequencer Nomor Aman (menutup K-1) — tanpa perubahan UI
- Tabel baru: `IdSequence(scope, year, last, @@id([scope,year]))`.
- `src/lib/identity/numbering.ts`: `nextNumber(scope)` — `upsert` + `increment` dalam `$transaction`, dengan **retry P2002** (maks 3).
- `generateSerial()` (BKG/BNF/SERT) ikut memakai sequencer ini.
- **Rollback**: hapus tabel + kembalikan fungsi lama (fitur tidak pernah memakai tabel di jalur lama).
- Risiko: nol (tabel baru, kode baru, jalur lama tidak disentuh sampai PHASE berikut).

### M2 — Tabel Identitas Baru (PHASE 1) — semua tabel baru, tanpa menyentuh lama
- `Company, Person, CompanyPerson, Membership, CompanyLicense` (+ `CompanyDoc` bila perlu) sesuai ERD.md.
- Kolom adapter **opsional** (nullable FK): `Company.legacyMemberId → Member.id`, `Company.registryCompanyId → RegistryCompany.id`, `Membership.legacyMemberId`, `Membership.legacyCardId → MemberCard.id`.
- Endpoint baru `src/app/api/identity/**` + lib `src/lib/identity/*`. Endpoint & view lama **tidak diubah sama sekali**.
- **Rollback**: drop tabel baru (belum ada pemanggil produksi).

### M3 — Backfill Adapter (data existing dipetakan, tidak dipindah)
- Script satu arah `scripts/backfill-identity.ts` (idempoten, bisa dijalankan berulang):
  1. Setiap `Member` → pastikan ada `Company` (slug unik dari nama; skip kalau sudah ada) + taut `legacyMemberId`.
  2. `Member.type` (BPW/PPIU/PIHK/…) → `Membership` kategori sesuai, `legacyCardId` = kartu member bila ada, status ikut `Member.status`.
  3. `RegistryDoc` per perusahaan → `CompanyLicense` (`legacyRegistryDocId`, `verifyStatus` dari engine 360°, `lastCheckedAt`).
  4. **Rekonsiliasi cetak**: jumlah Company = jumlah Member unik; jumlah Membership = jumlah Member berstatus anggota; selisih = laporan, bukan asumsi.
- **Rollback**: tidak perlu (baris baru bertanda `legacy*Id`; bisa dihapus aman karena tidak dirujuk produksi).

### M4 — Credential Generik (PHASE 2) — kartu lama jadi "bayangan" aktif
- Tabel: `Credential, CredentialToken, CredentialEvent, IdSequence` scope baru `MUH-*`.
- Backfill: setiap `MemberCard` aktif → 1 baris `Credential` `holderKind=COMPANY, typeCode` dari `Member.type`, `cardNo` = **nomor lama (KTA-…)**, `status` = ACTIVE/SUSPENDED ikut lama, `membershipId` ke Membership hasil M3, `CredentialEvent ISSUED` berisi `issuedAt` lama. **MemberCard tetap sumber poin/tier** (dual-run).
- Nomor baru hanya untuk kartu yang diterbitkan lewat jalur baru (format `MUH-<TYPE>-YYYY-######`).
- **Rollback**: tabel baru dihapus; sistem lama tidak pernah berhenti bekerja selama proses ini.

### M5 — Token QR (PHASE 4)
- `CredentialToken` aktif; halaman baru `verify/c/[token]` (SSR, tanpa data pribadi); QR regenerasi tersedia per kartu (URL lama KTA-… tetap berfungsi — dual verification).
- Rate limit + audit scan + rotasi token (kumpulkan token lama `revokedAt`).
- **Rollback**: halaman baru dihapus; QR lama tetap jalan.

### M6 — Wallet, PDF, Bulk, Notification (PHASE 2/6) — fitur murni baru
- `#/wallet`, PDF pdfkit (front/back, ID-1 85,6×53,98 mm), ZIP bulk, email/WA notifikasi, template berversi. Tidak ada perubahan skema lama.

### M7 — Postgres (PHASE 10, opsional saat sudah siap produksi permanen)
- Jalur yang sudah didokumentasikan repo: Vercel + Prisma Postgres + `scripts/migrate-sqlite-to-postgres.mjs` + `DEPLOYMENT.md` Jalur A2. Skema migrasi Prisma yang sama; hanya `provider` berubah. **Tidak dilakukan sampai owner memutuskan.**

## 2. Uji Wajib Tiap Fase (gate)
| Gate | Cara | Lulus jika |
|---|---|---|
| Skema | `prisma migrate dev` + `prisma validate` | tanpa error; tidak ada DROP pada tabel lama |
| Kompabilitas | `tsc`, `eslint`, `build` | 0 error |
| regresi | crawl 73/73 + curl `/api/cards/verify?no=KTA-…` lama | KTA lama masih terverifikasi |
| Rekonsiliasi | output backfill | angka sama dengan baseline §0.2 |
| data | spot-check 5 member lama di halaman `#/kartu-anggota` | poin/tier/ledger tampil sama |

## 3. Skenario Kegagalan & Pemulihan
- **Migrasi gagal di tengah**: SQLite journal → `prisma migrate resolve --rolled-back` + restore `db/custom.db` dari backup terbaru; ulangi setelah diperbaiki.
- **Backfill salah petakan**: script idempoten — perbaiki aturan, hapus baris `legacy*-tagged`, jalankan ulang; data lama tak pernah tersentuh.
- **Double issuance saat transisi**: penerbitan produksi **dibekukan** (CMS card issuance) selama jendela M4–M5; setelah aktif, dibuka via jalur baru.
- **Kunci tulis SQLite ramai** saat bulk issue: proses batch berurutan (loop) seperti `issueMissingCards()` existing — bukan Promise paralel.

## 4. Komitmen Kompatibilitas
1. Format nomor lama `KTA-YYYY-#####` valid selamanya (verify regex diperluas: `^(KTA-|MUH-)\S+` per tipe).
2. Respons API lama tidak berubah: `/api/cards/verify`, leaderboard, public v1, widget.
3. `MemberCard` tetap satu-satunya sumber poin/tier sampai PHASE 6 — tidak ada migrasi poin sebelum itu.
4. QR tercetak di kartu fisik lama tetap terverifikasi (dual verification minimal 12 bulan).
