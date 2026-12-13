# PHASE 1 PROPOSAL — Core Identity Foundation (Siap Dieksekusi)

> Status: **DISIAPKAN, BELUM DIEKSEKUSI** — sesuai instruksi owner ("jangan ubah kode dulu"). Dokumen ini adalah paket kerja konkret PHASE 1: file apa dibuat, skema apa ditambah, uji apa dijalankan. Eksekusi dimulai begitu owner berkata "lanjut".

## 1. Lingkup PHASE 1 (brief §33)
Company identity · Person identity · Company relationship · Membership separation · License separation · Multiple credentials (fondasinya) — **plus** perbaikan sequencer nomor (K-1) yang menjadi prasyarat penerbitan multi-kartu.

## 2. Perubahan Skema (migrasi aditif — tidak menyentuh tabel lama)
Migrasi bernama `identity_001_core` menambahkan (ERD.md = acuan penuh):
1. `IdSequence(scope, year, last)` — penghitung nomor aman.
2. `Company` — kolom adapter `legacyMemberId?`, `registryCompanyId?` (nullable FK ke tabel existing), `slug @unique`, `status`.
3. `Person` — tanpa NIK wajib (UU PDP); `fullName, email, phone, photoPath?, status`.
4. `CompanyPerson` — `companyId, personId, position, category, startDate, endDate?, status, appointmentRef?, approvedBy?` + indeks pasangan.
5. `Membership` — `number @unique, holderKind, companyId?/personId?, category, status, approvedAt, legacyMemberId?, legacyCardId?`.
6. `CompanyLicense` — `companyId, type, number, issuedBy, validUntil?, verifyStatus, lastCheckedAt, checkedBy, source, legacyRegistryDocId?`.

## 3. File Baru (tidak ada file existing yang diubah pada PHASE 1 — kecuali 1 baris route list crawler)
```
prisma/migrations/<ts>_identity_001_core/migration.sql   (dari prisma migrate dev)
src/lib/identity/numbering.ts     nextNumber(scope) — transaksi + retry P2002
src/lib/identity/company.ts       getOrCreateFromMember(), fromRegistry(), slugify
src/lib/identity/person.ts        createPerson(), endRelationship()
src/lib/identity/relationship.ts  addRelationship(), endRelationship() + event
src/lib/identity/membership.ts    createFromMember(), status mapping
src/lib/identity/license.ts       syncFromRegistryDoc() + verifyStatus dari engine 360°
src/lib/identity/index.ts         barrel + validasi input (pola validation.ts)
src/app/api/identity/companies/route.ts      GET(list)/POST(create from member)
src/app/api/identity/companies/[id]/route.ts GET(detail)/PATCH
src/app/api/identity/persons/route.ts        CRUD
src/app/api/identity/relationships/route.ts  CRUD + approve penugasan
src/app/api/identity/memberships/route.ts    CRUD
src/app/api/identity/licenses/route.ts       CRUD + sync dari Registry
src/app/api/identity/backfill/route.ts       POST (admin) jalankan backfill idempoten
scripts/backfill-identity.ts                 versi CLI
scripts/test-sequence-race.ts                uji 2 proses → nomor unik
```
Satu-satunya sentuhan file existing: menambah route `#/identity*` (view shell kosong bertanda PHASE-1) ke `crawl-all-routes.mts` agar QA tetap total — tidak mengubah perilaku apa pun.

## 4. Backfill Adapter (idempoten, dua arah aman)
1. `Member` → `Company` (skip bila `legacyMemberId` sudah ada).
2. `Member.type/status` → `Membership` (kategori & status dipetakan; `legacyCardId` dari `MemberCard`).
3. `RegistryDoc` → `CompanyLicense` (per requirementKey; `verifyStatus` dari skor engine; `lastCheckedAt` dari audit terakhir).
4. Laporan rekonsiliasi dicetak (wajib nol selisih wajar terjelaskan).

## 5. RBAC PHASE 1
Tambah peran `MEMBERSHIP_ADMIN`, `MEMBERSHIP_REVIEWER`, `CARD_ISSUER` di `roles.ts` + `SECTION_ROLES` (penambahan murni; hak peran lama tak berubah). Semua endpoint identity memakai `guardRole` + `logAudit`.

## 6. Uji PHASE 1 (TEST-PLAN T-01..T-09)
Gate: tsc/lint/build/crawl + `test-sequence-race.ts` unik 100% + backfill rekonsiliasi + spot-check `#/kartu-anggota` member lama (poin/tier tak berubah).

## 7. Urutan Eksekusi (estimasi 1 sesi kerja)
1. Cadangkan DB + baseline hitung baris.
2. `prisma migrate dev --name identity_001_core`.
3. Lib identity + numbering + uji race.
4. Endpoint + guardRole + logAudit.
5. Backfill CLI + rekonsiliasi.
6. Peran baru RBAC.
7. Jalankan semua gate + T-01..T-09 → komit → laporan A–J.

## 8. Apa yang TIDAK dilakukan di PHASE 1
Tidak menyentuh `MemberCard`/`MemberCard` API, tidak membuat UI kartu, tidak mengubah format nomor terbitan (masih KTA- via jalur lama sampai PHASE 2), tidak membuat halaman publik, tidak migrasi Postgres.

## 9. Estimasi Ukuran Perubahan
±12 file baru · 1 migrasi (6 tabel) · ±0 baris diubah pada file existing (kecuali 1 baris crawler) · risiko regresi: sangat rendah (semua jalur lama utuh).
