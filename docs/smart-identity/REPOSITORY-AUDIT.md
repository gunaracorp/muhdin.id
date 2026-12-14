# REPOSITORY AUDIT — MUHDIN SMART IDENTITY (PHASE 0)

> **Status: AUDIT SELESAI — READ-ONLY.** Tidak satu baris kode pun diubah.
> Basis audit: commit `b873183` (v15.8.0 «KUN»), branch `main`, tanggal audit 13 Desember 2026.
> Auditor: Chief Architect MUHDIN Smart Identity (PHASE 0, sesuai brief §3 & §33).

---

## 1. Gambaran Umum Repository

| Aspek | Fakta terverifikasi |
|---|---|
| Stack | Next.js (App Router + standalone export), React 19, TypeScript, Tailwind, Prisma ORM |
| Database | **SQLite** (`provider = "sqlite"`), `DATABASE_URL=file:db/custom.db`; jalur produksi Vercel + Prisma Postgres sudah didokumentasikan di `.env.example` + `scripts/migrate-sqlite-to-postgres.mjs` |
| Hosting | Shared hosting cPanel/CloudLinux (binaryTargets `debian-openssl-3.0.x` + `rhel-openssl-3.0.x`) |
| Skala skema | **101 model Prisma, 0 enum** (semua status = kolom string + komentar) |
| API | **±170 file `route.ts`** di `src/app/api/**` |
| Portal | 73 route hash SPA (`src/components/muhdin-app.tsx`) + landing SSR (`/artikel/[slug]`, `/kampanye/[slug]`) |
| QA gates yang berjalan | `tsc` 0 · `eslint` 0 · `build` 0 · crawl Playwright **73/73** · backup DB (`backup-db.ts`, `make-backup.sh`, snapshot FTP «Dua Rumah») |
| Versi | v15.8.0 — komit `b873183`, terpush ke `origin/main` |

**Bahasa data:** seluruh UI trilingual (ID/EN/AR + RTL). Seluruh konten statis via kamus i18n di `src/lib/i18n/locales/`.

## 2. Jawaban 10 Pemeriksaan Khusus (brief §3)

| # | Pertanyaan brief | Jawaban audit |
|---|---|---|
| 1 | DB development vs production berbeda? | **Belum.** Produksi saat ini memakai SQLite file yang sama polanya dengan dev (`file:` URL). Jalur Postgres sudah disiapkan (doc + script migrasi) tetapi **belum aktif**. |
| 2 | Adapter Prisma sesuai deployment? | Ya untuk hosting sekarang (SQLite + binaryTargets cPanel). Untuk skala nasional → perlu pindah Prisma Postgres (rencana di MIGRATION-PLAN.md §6). |
| 3 | SQLite terpakai di production? | **Ya.** Ini terdokumentasi disengaja (shared hosting). Risiko: kunci tulis tunggal, tanpa koneksi konkuren; mitigasi ada di SECURITY-PLAN §5. |
| 4 | Semua model punya relasi benar? | Mayoritas ya (`onDelete` eksplisit, indeks status). **Celah:** `Member` dan `RegistryCompany` adalah **dua model perusahaan yang tidak saling terhubung FK** (lihat Temuan K-5). |
| 5 | Semua pemakaian `memberId` / `cardNo` | `memberId`: ±40 titik (API + lib + views); `cardNo`: 12 titik — peta lengkap di DEPENDENCY-MAP.md. |
| 6 | Halaman yang bergantung `MemberCard` | `#/kartu-anggota`, `#/verifikasi-kta`, CMS `cards`, `benefits`, `dashboard` (kartu terbit). Detail DEPENDENCY-MAP.md §3. |
| 7 | API yang bergantung nomor KTA lama | `/api/cards` (GET lookup by `no`), `/api/cards/verify`, `/api/benefits/redeem` (via `cardId`), leaderboard, dashboard stats. |
| 8 | Proses penerbitan & verifikasi QR | Penerbitan: `POST /api/cards` (batch, idempoten) → `issueMissingCards()`. QR: gambar/URL yang mengandung **nomor berurutan** → halaman publik `/verifikasi-kta`, `/verifikasi-paspor/<no>`, `/verifikasi-sertifikat/<code>`. **Tanpa token opak / rotasi / revocation** (Temuan K-3). |
| 9 | Audit PointLedger & reward | Ledger sehat: `awardPoints()` pakai `$transaction` + `balanceAfter` (audit-friendly). Kelemahan: baca-saldo lalu update **di luar transaksi yang sama** → risiko lost-update saat konkuren (Temuan K-6). |
| 10 | Integrasi yang tidak boleh rusak | 10 titik — daftar wajib-jaga di DEPENDENCY-MAP.md §5 (approve→Member, KTA batch, benefit redeem, leaderboard, dashboard, crawl QA 73 route, backup, Nusuk sync, WA bot, public API v1). |

## 3. Audit Modul per Modul

### 3.1 Keanggotaan & KTA Digital (yang sudah ada)
- **`Member`** (`prisma/schema.prisma:153`) = **badan usaha anggota** (bukan orang): `name, type, city, province, licenseNo (satu string!), status TERVERIFIKASI|PENDING|…, memberSince, qualityScore/Grade`, relasi ke `NusukPermit, TourPackage, PilgrimCard, ComplianceDoc, SeatListing, Muthowif, HajjPassport, TrackingDevice`, plus **`card MemberCard?` (1:1) dan `benefits Benefit[]`**.
- **`MembershipApplication`** (`:187`): status `PENDING|APPROVED|REJECTED`, `ticketCode @unique`, `queueNumber @unique` (atomik, Task 53), `reviewNote/reviewedBy/reviewedAt`, `referralCode`, `pdpConsent` (UU 27/2022). Approve → buat `Member` dalam `$transaction` dengan pengaman duplikat (`applications/[id]/route.ts`).
- **`MemberCard`** (`:1050`): `cardNo @unique "KTA-2026-00001"`, **`memberId @unique`** → *hard 1:1* (satu member satu kartu — inilah keterbatasan yang akan dipecah), `tier KLASIK|VERIFIED|PLATINUM` (dari poin: 300/800), `points`, `referralCode @unique MHD-REF-8HEX`, `status ACTIVE|SUSPENDED` (**tidak ada EXPIRED/REVOKED, tanpa expiresAt**), `verificationCount/lastVerifiedAt`.
- **Penerbitan** (`src/lib/membership.ts:95-122`): `issueCardForMember()` idempoten (findUnique by memberId), nomor via `generateCardNo()` = **`count()+1`** → Temuan K-1. Batch: `issueMissingCards()` untuk semua `Member status=TERVERIFIKASI` tanpa kartu, dipicu `POST /api/cards` (role SUPER_ADMIN/ADMIN) + `logAudit`.
- **Poin & tier**: `awardPoints()` (transaction + ledger + recalc tier) — desain bagus; dipakai REGISTER(+50), REFERRAL(+100), ACADEMY(dinamis), REDEEM(-), ADMIN(±).
- **Verifikasi publik**: `GET /api/cards/verify?no=KTA-…` — regex format, rate limit 30/menit/IP, increment `verificationCount`, mengembalikan `cardNo, tier, status, issuedAt` + member `{name,type,city,province,licenseNo,status,memberSince}`. UI: `kta-verify-view.tsx` di route `#/verifikasi-kta`.

### 3.2 License Engine & Pindai Izin 360°
- **`license-catalog.ts`**: katalog syarat **a–l** (`NIB, AKTA, NPWP, BPW, PPIU, PPIU_AKREDITASI, PIHK, PIHK_ESCROW, IATA, MUTHOWIF_SDM, ASURANSI, DIGITAL`) + `CLASS_RANK` BPW→PPIU→PIHK.
- **`license-engine.ts`**: **fungsi murni** (tanpa DB/React) — menerima perusahaan + dokumen → dossier: kelas terdeteksi, checklist a–l, skor, rekomendasi berprioritas (kedaluwarsa → ≤90 hari → kelas hilang → jalur naik kelas → nilai tambah). Status `VALID|EXPIRING|EXPIRED|MISSING`.
- **Data izin**: `RegistryCompany` (NIB @unique) + `RegistryDoc` (per requirementKey) + hasil audit `ComplianceAudit/ComplianceFinding/ComplianceScore` (skor A–E, riwayat tren). API: `/api/license-registry`, `/api/license-scan`, `/api/compliance/audit|report|scoreboard`.
- **Catatan arsitektur**: engine ini **sudah sesuai filosofi brief** (keputusan tetap petugas, AI/otomasi tidak mengubah status resmi). Yang lemah: pemisahan dari keanggotaan (K-5) dan keterkaitan ke kartu (belum ada).

### 3.3 Benefit, Loyalty & Merchant
- `Benefit` (memberId?, kategori HOTEL|TRANSPORT|VAKSIN|UMRAH_PAKET|EDUKASI|LAINNYA, pointsCost, quota) → `BenefitRedemption` (`BNF-XXXXXX @unique`, **cardId → MemberCard**, ISSUED|USED|EXPIRED).
- Poin: `PointLedger` (delta, reason, `balanceAfter`, indeks cardId+createdAt). Saldo sumber kebenaran = `MemberCard.points` (denormalisasi yang dijaga transaksi).
- Merchant terpisah: `MerchantPartner/Store/Product/Redemption`; voucher: `Coupon/CouponRedemption`. API redeem pakai role admin/petugas — **tidak ada QR transaksional tipe B** (temuan D-2).

### 3.4 Kredensial "Kartu" Lain yang Sudah Ada (pola reusable)
- **`HajjPassport`** (e-paspor jamaah): `passportNo @unique`, HAJI|UMRAH, `expiresAt`, ACTIVE|EXPIRED|REVOKED|LOST, `verificationCount`; QR PNG server-side (`/api/passport/[no]/qr`, qrcode@1.5.4, cache 24 jam) → `/verifikasi-paspor/<no>`.
- **`PilgrimCard`** (kartu rombongan): `cardNo @unique`, JAMAAH|PENDAMPING|PETUGAS, `groupName`, `scans/lastScanAt`.
- **`Certificate`** (akademi): `SERT-2026-00001`, snapshot kursus, skor, `verificationCount`.
- **`MuthawwifCert`**, **`ApiPartner`** (rotasi kunci), **`NusukConnection/Permit/SyncLog`** (integrasi resmi Nusuk).
→ **Kesimpulan**: pola "kartu + nomor unik + verifikasi" sudah 5 kali diimplementasikan secara terpisah. Blueprint multi-credential (ARCHITECTURE.md) menyatukan pola ini **tanpa memusnahkan** model lama.

### 3.5 Auth, RBAC & Keamanan Existing
- **`auth.ts`**: scrypt+salt (64 byte), sesi token opak 32 byte random (Bukti aman), cookie httpOnly/sameSite/secure(prod), revocation per sesi, denyut `lastSeenAt`, TOTP 2FA (RFC 6238) per akun, lockout password (`password-lockout.ts`), kebijakan sandi (`password-policy.ts`), rate limit global (`ratelimit.ts`), `vault-crypto.ts` (enkripsi at-rest AES-256-GCM untuk kredensial pihak ketiga).
- **`roles.ts`**: 4 peran — `SUPER_ADMIN | ADMIN | VERIFIKATOR | EDITOR`; gating 46 modul CMS via `SECTION_ROLES` (UI) + `guardRole()` per endpoint (server) + `logAudit` untuk mutasi sensitif. `AuditLog` tersimpan DB (`/api/audit`, tampil hanya SUPER_ADMIN).
- **Celah vs target brief**: belum ada akun Company/Person (anggota masuk lewat petugas, bukan akun sendiri), belum ada isolasi data antar perusahaan, belum ada separation-of-duties penerbit vs verifikator izin.

### 3.6 Dashboard Administrator
- Statistik **dihitung dari database asli** (`/api/stats` = `db.*.count()`; `/api/cards` stats = count/aggregate PointLedger) — **tidak ada angka dummy** pada modul keanggotaan. Angka kampanye/hitam-belakang lain punya sumber DB masing-masing.

## 4. Register Temuan (Risk Register)

Kode: **K** = kritis (harus sebelum multi-card), **D** = desain (PHASE terkait), **N** = catatan.

| ID | Temuan | Bukti | Dampak | Prioritas |
|---|---|---|---|---|
| **K-1** | Nomor kartu dari `count()+1` tanpa locking — race condition, duplikat saat penerbitan paralel, salah nomor setelah penghapusan data | `membership.ts:36-40` (juga pola sama di `generateSerial()` BKG/BNF/SERT) | P2002 unique violation → terbit gagal; nomor bolong/dobel | **P0 (PHASE 1)** |
| **K-2** | `MemberCard` 1:1 (`memberId @unique`) + hanya `ACTIVE|SUSPENDED` — tidak bisa satu perusahaan punya banyak kartu, tidak ada EXPIRED/REVOKED/expiresAt/reissue | `schema.prisma:1050-1069` | Fondasi brief §5 layer 5 tidak terpenuhi | **P0 (PHASE 1-2)** |
| **K-3** | Verifikasi publik memakai **nomor berurutan sebagai satu-satunya kredensial** — enumerable (100.000 kombinasi 5 digit), tanpa token opak/rotasi/revocation; QR lama tak bisa dimatikan tanpa ganti nomor | `cards/verify/route.ts`, `kta-verify-view.tsx`, `passport/[no]/qr/route.ts` | Penyalinan kartu; kebocoran data publik via enumerasi (nama, jenis, kota, provinsi, licenseNo, status) | **P0 (PHASE 4)** |
| **K-4** | `Member.licenseNo` satu string — tidak bisa merekam lebih dari satu izin (BPW+PPIU+PIHK) dan tidak ada tanggal/status/sumber pemeriksaan per izin | `schema.prisma:158` | Brief §2 (jangan satukan) & §5 layer 4 tidak terpenuhi di sisi Member | **P0 (PHASE 1)** |
| **K-5** | Dua model "perusahaan" tak terhubung: `Member` (anggota, punya kartu) vs `RegistryCompany` (izin/NIB, punya compliance) — tanpa FK | `schema.prisma:153, 812` | Data perusahaan dobel, skor kepatuhan tidak bisa menempel ke kartu | **P0 (PHASE 1)** |
| **K-6** | `awardPoints()` baca-saldo→update bukan satu transaksi atomik penuh | `membership.ts:78-90` | Lost-update poin saat konkuren (SQLite menyerahkan serialization; Postgres tidak) | P1 |
| D-1 | Tidak ada PDF KTA (hanya `invoice-pdf.ts` untuk invoice) — brief §8 minta PDF front/back | `kartu-anggota-view.tsx` (tanpa pdf/print) | Fitur cetak kartu belum ada | PHASE 2 |
| D-2 | Tidak ada QR tipe B (transaksional/expiry) untuk redeem benefit & check-in — redeem masih lewat panel petugas | `benefits/redeem/route.ts` | Pengalaman wallet modern belum ada | PHASE 6/9 |
| D-3 | Tidak ada akun member (Company/Person login) — semua transaksi keanggotaan lewat admin/verifikator | `roles.ts` | Self-service PHASE 3+ perlu fondasi | PHASE 1/3 |
| D-4 | Tidak ada template kartu berversi, bulk ZIP, notifikasi email penerbitan | — | Brief §8 item 16-20 | PHASE 2 |
| N-1 | SQLite produksi → batas konkurensi tulis | `.env.example` | Terdokumentasi, jalur Postgres siap | PHASE 10 |
| N-2 | `generateSerial()` menggabungkan acak 4 digit + count+1 | `membership.ts:49-57` | Konsisten diperbaiki saat K-1 | PHASE 1 |

## 5. Yang Harus TIDAK Rusak (wajib-jaga)
1. Alur approve aplikasi → `Member` (transaksi, anti-dobel) — `applications/[id]/route.ts`.
2. Penerbitan batch KTA + idempotensi `issueMissingCards()`.
3. Leaderboard publik poin (`GET /api/cards?leaderboard=1`) & halaman `#/kartu-anggota`.
4. Redeem benefit (BNF-) & kode booking (BKG-) & sertifikat (SERT-).
5. Pindai Izin 360° end-to-end (catalog a–l, engine murni, ComplianceScore riwayat).
6. Crawl QA 73 route (dashboard angka harus tetap jalan), backup DB + snapshot «Dua Rumah».
7. Nusuk sync (connection/permits/webhook/rotate) & WhatsApp bot & Public API v1 (kunci `ApiPartner`).
8. KTA yang SUDAH terbit tetap terverifikasi selama & sesudah migrasi (kompatibilitas nomor lama).

## 6. Kesimpulan
Fondasi MUHDIN **sangat layak ditingkatkan**, bukan ditulis ulang: auth solid, ledger poin audit-friendly, Pindai Izin 360° matang, QA otomatis berjalan, jalur Postgres sudah disiapkan. Enam temuan K adalah pekerjaan PHASE 1: **memisahkan identitas (Company/Person/Relationship), memisahkan membership dari license, dan meletakkan tabel `Credential` generik di atas `MemberCard` yang tetap hidup** — dengan migration additive-only yang tidak menyentuh data lama (MIGRATION-PLAN.md).

*Lampiran audit mentah: DEPENDENCY-MAP.md, ERD.md, ARCHITECTURE.md, RBAC-MATRIX.md, MIGRATION-PLAN.md, SECURITY-PLAN.md, TEST-PLAN.md, ROADMAP.md, USER-GUIDE.md, PHASE1-PROPOSAL.md.*
