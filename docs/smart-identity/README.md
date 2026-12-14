# MUHDIN SMART IDENTITY — Dokumen Blueprint (PHASE 0)

> «ONE ECOSYSTEM · MULTIPLE CREDENTIALS · ONE TRUSTED IDENTITY»
> Basis: repository commit `b873183` (v15.8.0) · Audit read-only 13 Desember 2026 · Branch `feature/muhdin-smart-identity`

## Indeks Dokumen

| # | Dokumen | Isi |
|---|---|---|
| 1 | [REPOSITORY-AUDIT.md](REPOSITORY-AUDIT.md) | **Mulai di sini** — audit lengkap: arsitektur, 10 pemeriksaan khusus brief, audit per modul, register temuan K-1..K-6/D/N, wajib-jaga |
| 2 | [DEPENDENCY-MAP.md](DEPENDENCY-MAP.md) | Peta semua file/model/API/halaman yang menyentuh Member/MemberCard/license/benefit/QR + titik patah yang wajib dijaga |
| 3 | [ARCHITECTURE.md](ARCHITECTURE.md) | Blueprint 5 lapis identitas, model Credential generik, 3 tipe QR, penempatan kode dalam repo existing |
| 4 | [ERD.md](ERD.md) | ERD target (Mermaid) + adaptasi model existing + indeks/konstraint + aturan data pribadi |
| 5 | [RBAC-MATRIX.md](RBAC-MATRIX.md) | Peran existing (4) → target (23), aturan isolasi perusahaan & separation of duties |
| 6 | [MIGRATION-PLAN.md](MIGRATION-PLAN.md) | Rencana migrasi aman M1–M7 (aditif, dual-run, rollback, rekonsiliasi, kompatibilitas KTA lama) |
| 7 | [SECURITY-PLAN.md](SECURITY-PLAN.md) | Token QR ber-hash, privasi UU 27/2022, checklist hardening, batas platform yang diakui jujur |
| 8 | [TEST-PLAN.md](TEST-PLAN.md) | Gate otomatis + 25 kasus uji brief dipetakan ke fase + definisi selesai per fase |
| 9 | [ROADMAP.md](ROADMAP.md) | 10 fase pembangunan + acceptance criteria per fase |
| 10 | [USER-GUIDE.md](USER-GUIDE.md) | Panduan bahasa sederhana untuk pemilik proyek + daftar keputusan yang perlu pengesahan pengurus |
| 11 | [PHASE1-PROPOSAL.md](PHASE1-PROPOSAL.md) | Paket kerja PHASE 1 (skema, file, urutan, uji) — **sudah dieksekusi, lihat laporan** |
| 12 | [PHASE1-REPORT.md](PHASE1-REPORT.md) | **Laporan PHASE 1 (A–J)** — hasil eksekusi + semua bukti uji (T-01..T-09, T-17, smoke 10/10) |
| 13 | [PHASE2-REPORT.md](PHASE2-REPORT.md) | **Laporan PHASE 2 (A–J)** — Multi-Card Engine: kartu generik + bayangan KTA + PDF ID-1 + bulk/ZIP + token ber-hash (uji 22/22 + smoke 14/14) |
| 14 | [PHASE3-REPORT.md](PHASE3-REPORT.md) | **Laporan PHASE 3 (A–J)** — Portal Perusahaan + kewenangan T-02k (ENDED → akses hilang seketika) + SoD penugasan + UI kartu (integrasi 9/9 + smoke 16/16, tanpa tabel baru) |
| 15 | [PHASE4-REPORT.md](PHASE4-REPORT.md) | **Laporan PHASE 4 (A–J)** — Token QR opak ber-hash + halaman `/verify/c/[token]` SSR tanpa PII + rotasi/revoke (token lama mati seketika) + anti-enumerasi 404 seragam + rate limit (uji 18/18 + smoke 18/18, nol migrasi DB) |
| 16 | [PHASE5-REPORT.md](PHASE5-REPORT.md) | **Laporan PHASE 5 (A–J)** — Trust Passport 360°: profil publik `/company/[slug]` SEO + level verifikasi dari data nyata (sumber/waktu/metode/petugas) + privacy settings (uji 21/21 + smoke 21/21, satu kolom aditif) |
| 17 | [PHASE6-REPORT.md](PHASE6-REPORT.md) | **Laporan PHASE 6 (A–J)** — Digital Wallet: carousel semua kartu holder + pengajuan renewal/reissue/hilang (antrian audit, kewenangan tepat) + QR verifikasi + PDF + notifikasi + A2HS (smoke 21/21, nol migrasi, perbaikan gating menu PHASE 5) |
| 18 | [PHASE7-REPORT.md](PHASE7-REPORT.md) | **Laporan PHASE 7 (A–J)** — Compliance Intelligence: pengingat berjenjang 90/60/30/14/7/lewat di atas engine Pindai Izin 360° + laporan CSV + pengingat idempoten teraudit (smoke 16/16, nol migrasi, guardrail dokumen-bertanggal dienforcement) |
| 19 | [PHASE8-REPORT.md](PHASE8-REPORT.md) | **Laporan PHASE 8 (A–J)** — Benefit & Business Network: loyalty taut Credential (email/legacyCard, read-only), partner discount via credential (tier gate, SUSPENDED 403), directory B2B publik /bisnis dengan filter, verifikasi silang Academy↔Certificate + pindai integritas (smoke 27/27, nol migrasi, guardrail ledger audit-friendly & poin ≠ izin) |
| 20 | [PHASE9-REPORT.md](PHASE9-REPORT.md) | **Laporan PHASE 9 (A–J)** — Event & Travel Ops: EventPass + QR check-in gate teraudit (token ber-hash, 7 keputusan), TripOperatorPass masa penugasan, guardrail poin ≠ izin real-time (smoke 23/23; fix guardRole async, setScans, ops-checkin guard) |
| 21 | [PHASE10-REPORT.md](PHASE10-REPORT.md) | **Laporan PHASE 10 (A–J)** — Security & Production: MFA wajib peran sensitif (tenggang 7 hari + kunci otomatis, enforcement di guardRole), ErrorLog monitoring ter-sanitasi + `/api/monitor/errors`, backup `VACUUM INTO` + restore-test 9/9, rotasi kunci vault teruji bolak-balik, pentest 31/31 + 20/20, INCIDENT-RESPONSE.md (MFA 11/11, regresi 9 smoke hijau, Postgres M7 menunggu owner) |
| 22 | [INCIDENT-RESPONSE.md](INCIDENT-RESPONSE.md) | Prosedur insiden satu halaman: deteksi → kurangi akses → notifikasi → laporan + SOP 2FA hilang + kebiasaan harian |

## Ringkasan 30 Detik
1. Fondasi MUHDIN bagus (auth solid, ledger poin audit-friendly, Pindai Izin 360° matang, QA otomatis) — **ditingkatkan, bukan ditulis ulang**.
2. Enam temuan kritis: nomor kartu `count()+1`, kartu 1:1, verifikasi QR berbasis nomor berurutan, izin satu-kolom, dua model perusahaan tak terhubung, atomisitas poin.
3. Solusi: **lima lapis identitas** (Company/Person/Relationship/Membership+License/Credential) dengan migrasi **aditif** — data lama tidak pernah diubah, KTA terbit tetap valid.
4. **PHASE 1 SELESAI** (PHASE1-REPORT.md): 6 tabel identitas + sequencer aman (600/600 unik) + backfill adapter (rekonsiliasi 0) + RBAC 3 peran + SoD 403 terbukti.
5. **PHASE 2 SELESAI** (PHASE2-REPORT.md): kartu generik satu-pemegang-banyak (K-2 tertutup) + KTA jadi bayangan aktif (rekonsiliasi 0) + nomor `MUH-…` + token QR ber-hash (K-3 di lapis data) + PDF ID-1 + bulk 50 & ZIP — verifikasi publik dua arah (KTA lama & MUH baru keduanya 200).
6. **PHASE 3 SELESAI** (PHASE3-REPORT.md): portal perusahaan di CMS + kewenangan staf mengikuti penugasan AKTIF (ENDED → hilang seketika, T-02k) + isolasi teraudit (T-19) + SoD pengusul≠penyetuju + UI kartu lengkap — **tanpa tabel baru** (kolom aditif User.personId).
7. **PHASE 4 SELESAI** (PHASE4-REPORT.md): QR ber-token opak ber-hash + halaman `/verify/c/[token]` (SSR, tanpa data pribadi, anti-enumerasi 404 seragam, rate limit 429) + rotasi/revoke dari CMS (token lama mati seketika, raw sekali-lihat) + audit pemindaian tanpa raw — **nol migrasi DB**; verifikasi nomor KTA lama tetap jalan (dual verification).
8. **PHASE 5 SELESAI** (PHASE5-REPORT.md): Trust Passport 360° — profil publik perusahaan `/company/[slug]` (SSR + SEO) dengan level verifikasi **dihitung dari data nyata** (jejak sistem lama, keanggotaan, Pindai Izin 360°: sumber/waktu/metode/petugas), privacy settings per blok dari CMS, data minimum UU PDP (nomor bertopeng, personil inisial) — **satu kolom aditif** `Company.publicProfile`.
9. **PHASE 6 SELESAI** (PHASE6-REPORT.md): Digital Wallet — panel holder: carousel semua kartu (perusahaan + personil), QR verifikasi nomor (redeem tetap jalan) + QR token sekali-lihat sesuai kewenangan, unduh PDF, **pengajuan renewal/reissue/lapor hilang** (antrian audit + rate limit 10/jam, kartu non-holder 403), notifikasi peristiwa, Add to Home Screen — **nol migrasi DB**; bonus: perbaikan gating menu CMS (`SECTION_ROLES`) sehingga menu Profil Publik kini tampil.
10. **PHASE 7 SELESAI** (PHASE7-REPORT.md): Compliance Intelligence — pengingat berjenjang **90/60/30/14/7 hari + lewat** di atas engine Pindai Izin 360° (hanya dokumen **bertanggal** — guardrail dienforcement), sweep harian idempoten (aman untuk cron Vercel), laporan CSV per perusahaan (skor/grade/risk live + tier), UI di panel Compliance Checker — **nol migrasi DB**.
11. **PHASE 8 SELESAI** (PHASE8-REPORT.md): Benefit & Business Network — loyalty taut Credential (2 jalur: kartu lama & email person; read-only), redeem merchant/benefit **via nomor credential** (credential AKTIF; tier gate; poin tetap lewat PointLedger append-only), **directory B2B publik `/bisnis`** dengan filter kategori/kota/tier+pencarian, verifikasi silang Academy↔Certificate (blok crossCheck di verify publik + pindai integritas admin, deteksi sertifikat tanpa jejak enrollment) — **nol migrasi DB**; guardrail **poin ≠ izin** teruji.
12. **PHASE 9 SELESAI** (PHASE9-REPORT.md): Event & Travel Ops — EventPass + QR check-in publik teraudit (token ber-hash SHA-256, 7 keputusan OK/DUPLICATE/EXPIRED/SUSPENDED/REVOKED/NOT_FOUND/WRONG_EVENT), TripOperatorPass masa penugasan, guardrail poin ≠ izin real-time (credential SUSPENDED ditolak di pintu) — smoke 23/23; branch feature di-merge ke `main` (f9c8c90) dan dihapus.
13. **PHASE 10 SELESAI** (PHASE10-REPORT.md): Security & Production — MFA wajib 6 peran sensitif (tenggang sekali-buka + kunci otomatis + tenggang ulang 1 hari setelah disable, enforcement tunggal di guardRole, banner CMS), ErrorLog monitoring ter-sanitasi (redaksi token/password/NIK) + `/api/monitor/errors` khusus SUPER_ADMIN, backup `VACUUM INTO` retensi 14 «Dua Rumah» + restore-test 9/9, rotasi kunci vault teruji bolak-balik, pentest 31/31 + 20/20, INCIDENT-RESPONSE.md; idempotensi ganda backfill (fix unique cardNo); **11/11 fase tuntas** — Postgres (M7) menunggu keputusan owner.
