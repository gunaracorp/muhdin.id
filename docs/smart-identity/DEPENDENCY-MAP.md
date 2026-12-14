# DEPENDENCY MAP — Sistem Keanggotaan & Kartu MUHDIN

> Basis: commit `b873183` (v15.8.0). Semua path relatif ke root repo.

## 1. Model Database Inti (domain keanggotaan/kartu)

| Model | Baris (schema.prisma) | Peran | Disentuh oleh |
|---|---|---|---|
| `Member` | 153 | Badan usaha anggota (punya `licenseNo`, status, skor kualitas) | ±40 titik — lihat §2 |
| `MembershipApplication` | 187 | Permohonan bergabung (PENDING/APPROVED/REJECTED, ticket, antrean atomik, PDP consent) | applications API, CMS, track publik |
| `MemberCard` | 1050 | **KTA Digital** 1:1 (cardNo, tier, poin, referal, ACTIVE/SUSPENDED) | cards API, benefits, dashboard, kartu-anggota view |
| `PointLedger` | 1071 | Buku besar poin (delta, reason, balanceAfter) | awardPoints, redeem, leaderboard |
| `Benefit` / `BenefitRedemption` | 961 / 984 | Katalog benefit + tebusan (BNF-) per kartu | benefits API, merchant redeem |
| `HajjPassport` | 1027 | E-paspor jamaah (passporNo, expiry, REVOKED/LOST) | passport API+QR, verifikasi-paspor |
| `PilgrimCard` | 648 | Kartu jamaah/rombongan (scans) | pilgrim-cards API, jamaahops |
| `RegistryCompany` / `RegistryDoc` | 812 / 831 | Registri izin (NIB, requirementKey a–l) | license-registry, license-scan, compliance |
| `ComplianceAudit/Finding/Score` | 847/868/888 | Hasil Pindai Izin 360° + riwayat skor | compliance API, CMS compliance |
| `Certificate` | 1000 | Sertifikat akademi (SERT-) | certificates/verify, academy |
| `User` / `Session` / `AuditLog` | 15 / 31 / 534 | Admin 4 peran + sesi + jejak audit | auth.ts, semua API admin |

**Model lain yang memegang FK ke Member:** `NusukPermit, TourPackage, PilgrimCard, ComplianceDoc, SeatListing, Muthowif, HajjPassport, TrackingDevice, Benefit`.

## 2. Lib Engine (server)

| File | Peran | Dipakai di |
|---|---|---|
| `src/lib/membership.ts` | generateCardNo (⚠ count+1), referral MHD-REF, awardPoints+ledger+tier, issueCardForMember/issueMissingCards, findCardByReferral | `/api/cards`, `/api/applications/[id]` (poin perujuk), redeem, academy |
| `src/lib/license-engine.ts` | Fungsi murni Pindai Izin 360° (checklist a–l, skor, rekomendasi) | `/api/license-scan`, portal `#/pindai`, CMS compliance |
| `src/lib/license-catalog.ts` / `license-docs.ts` | Katalog syarat izin a–l + metadata dokumen | engine, registry UI |
| `src/lib/compliance-engine.ts` | Orkestrasi audit god-mode (semua perusahaan sekali eksekusi) | `/api/compliance/audit` |
| `src/lib/auth.ts` / `roles.ts` / `api-helpers.ts` (`guardRole`) | Sesi scrypt/TOTP + 4 peran + guard per endpoint | semua API admin |
| `src/lib/audit.ts` (`logAudit`) | Jejak mutasi ke `AuditLog` | cards PATCH/POST, dsb. |
| `src/lib/ratelimit.ts` | Rate limit per IP (cards-lookup 20/m, cards-verify 30/m) | verify & lookup |
| `src/lib/db.ts` | Klien Prisma tunggal | semua |

## 3. API Routes yang Menyentuh Kartu/Member (±25 dari ±170 endpoint)

| Endpoint | Method | Model | Auth | Catatan migrasi |
|---|---|---|---|---|
| `/api/cards` | GET | MemberCard+Member+PointLedger | publik (`?no=`, `?leaderboard=1`), admin penuh | ⚠ lookup by cardNo → jaga kompatibilitas |
| `/api/cards` | POST | (batch terbit) | SUPER_ADMIN, ADMIN | jaga idempotensi |
| `/api/cards` | PATCH | set-status / adjust-points | SUPER_ADMIN, ADMIN | status baru (EXPIRED/REVOKED) = additive |
| `/api/cards/verify` | GET | MemberCard+Member | publik + rate limit | ⚠ K-3: verifikasi by nomor berurutan |
| `/api/applications` | POST/GET | MembershipApplication | publik submit / admin | jaga `ticketCode`, `queueNumber` |
| `/api/applications/[id]` | PATCH | approve→Member (tx) | admin/verifikator | jaga anti-dobel |
| `/api/applications/track` | GET | by ticketCode | publik | jaga |
| `/api/members*` (5 route) | CRUD+lookup+verify+search | Member | admin/publik-terbatas | direktori & verifikasi anggota |
| `/api/benefits` + `/redeem` | GET/POST | Benefit+Redemption (cardId) | admin | redeem kunci ke `MemberCard.id` |
| `/api/passport*` (4) | CRUD+QR+verify | HajjPassport | admin+publik | pola QR PNG reusable |
| `/api/pilgrim-cards*` (3) | CRUD+verify | PilgrimCard | admin+publik | pola reusable |
| `/api/certificates/verify` | GET | Certificate | publik | pola reusable |
| `/api/license-registry`, `/api/license-scan` | CRUD/POST | RegistryCompany/Doc | admin | **sumber kebenaran izin** |
| `/api/compliance/*` (3) | POST/GET | Audit/Finding/Score | admin/verifikator | jaga riwayat skor |
| `/api/stats` | GET | semua count | admin | dashboard angka nyata |
| `/api/public/v1/members` | GET | Member | ApiPartner key | kontrak eksternal — jaga bentuk respons |
| `/api/widget/verify`, `/api/nusuk/verify` | GET | Member/Permit | publik/secret | widget & integrasi Nusuk |

## 4. Halaman (73 route hash) yang Bergantung

| Route hash | View | Sumber data |
|---|---|---|
| `#/kartu-anggota` | `kartu-anggota-view.tsx` (KTA + poin + leaderboard + referal) | `/api/cards?no=`, `?leaderboard=1` |
| `#/verifikasi-kta` | `kta-verify-view.tsx` | `/api/cards/verify?no=` |
| `#/verifikasi` (direktori) | direktori anggota + verifikasi PPIU/PIHK | `/api/members`, ppiu-pihk |
| `#/verifikasi-paspor` | paspor verify view | `/api/passport/verify` |
| `#/verifikasi-sertifikat` | `certificate-verify-view.tsx` | `/api/certificates/verify` |
| `#/dashboard` (CMS) | kartu terbit, member, benefit | `/api/stats`, cards |
| CMS `cards/benefits/passport/compliance/bisnis/jamaahops` | panel admin | API terkait |

## 5. Titik Patah Jika Skema Member/MemberCard Diubah Sembarangan (wajib-jaga)

1. **`memberId @unique` di MemberCard** — migrasi harus mengizinkan >1 kartu: jangan hapus constraint sebelum tabel `Credential` aktif; stratéginya **aditif** (tabel baru, FK baru), bukan destruktif.
2. **Format `KTA-YYYY-#####`** — regex di `cards/verify` (`^KTA-\d{4}-\d{5}$`) dan pengguna/QR lama; format baru harus punya prefix sendiri (mis. `MUH-BPW-…`) agar tidak bentrok.
3. **`cardId` di BenefitRedemption & PointLedger** — FK Cascade ke MemberCard; jika kartu diubah jadi Credential, ledger/redeem lama tetap harus terbaca (dual-read selama transisi).
4. **Leaderboard & dashboard** — query `points/tier/status` di MemberCard; tier dihitung dari poin (jangan dipindah tanpa adapter).
5. **Approve aplikasi** — membuat Member langsung; kartu TIDAK auto-terbit (batch terpisah). Perilaku ini jangan berubah diam-diam.
6. **`licenseNo` di respons publik** — `/api/cards/verify`, widget, public v1 menampilkan `licenseNo`; pemisahan izin (K-4) harus tetap mengisi field lama dari Registry agar kontrak API tak pecah.
7. **Backup/restore & crawl QA** — script `backup-db.ts`, `crawl-all-routes.mts` (73 route) harus tetap hijau setelah setiap fase.
8. **Referral GABUNG v11** — `referralCode @unique` + poin perujuk saat approve; alur ini menyentuh 3 API.

## 6. Aturan Emas Migrasi
1. **Aditif dulu, konversi kemudian, destruktif tidak sama sekali** (tanpa DROP kolom lama).
2. Setiap fase berakhir hijau di 4 gate: `tsc`, `eslint`, `build`, crawl 73/73 + uji spesifik TEST-PLAN.md.
3. Setiap perubahan skema lewat `prisma migrate dev --name <jelas>` + cadangan `make-backup.sh` sebelum dijalankan di data nyata.
4. Respons API lama **tidak boleh berubah bentuk** selama masih ada pemanggil (widget, ApiPartner, QR tercetak).
