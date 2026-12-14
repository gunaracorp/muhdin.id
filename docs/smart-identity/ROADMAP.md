# ROADMAP — MUHDIN SMART IDENTITY (10 Fase)

> Sesuai brief §28. Setiap fase berakhir dengan 4 gate hijau + uji T-*, lalu komit di branch `feature/muhdin-smart-identity` dan laporan A–J ke owner. Tidak ada fase yang memulai sebelum fase sebelumnya lulus.

| Fase | Isi | Keluaran kunci | Acceptance (ringkas) |
|---|---|---|---|
| **0 — Audit** (SELESAI) | Audit repo, DB, dependency, risiko; blueprint | 12 dokumen `docs/smart-identity/` + branch | temuan K-1..K-6 terdokumentasi + bukti |
| **1 — Core Identity Foundation** | Company, Person, CompanyPerson, Membership, CompanyLicense, sequencer aman, RBAC tambahan, endpoint `/api/identity/**`, backfill adapter | M1+M2+M3 (MIGRATION-PLAN) | T-01..T-09; anggota lama tak berubah |
| **2 — Multi-Card Engine** | `Credential/Token/Event` + backfill bayangan kartu lama, kartu BPW/PPIU/PIHK, template berversi, PDF front/back, bulk+ZIP, notifikasi email/WA | M4+M6 | T-10..T-18; KTA lama tetap valid |
| **3 — Authorized Person** | Profil person, afiliasi + approval penugasan, kartu AUTH_PERSON/PROFESSIONAL, revocation/reissue, akun member (login Company/Person) | RBAC 2.2 | T-02k, T-06..T-08 |
| **4 — QR Verification** | Token opak+hash, rotasi/revocation, halaman `/verify/c|p|e/[token]`, rate limit, verification history | M5 | T-12b/T-23/T-25; QR lama tetap jalan |
| **5 — Trust Passport 360°** | Profil publik `#/company/<slug>`, level verifikasi (Self Declared→Verified by MUHDIN), privacy settings, taut Pindai Izin 360° | halaman publik | status terpisah keanggotaan vs izin |
| **6 — Digital Wallet** | `#/wallet` carousel, QR show, PDF, renewal/reissue/lost report, Add to Home Screen, notifikasi | wallet premium mobile | semua kartu holder tampil; redeem tetap jalan |
| **7 — Compliance Intelligence** | Compliance center (RegistryDoc + reminder 90/60/30/14/7/hari + lewat), laporan, pengingat | integrasi engine existing | pengingat hanya utk dokumen bertanggal |
| **8 — Benefit & Business Network** | Loyalty taut Credential, partner discount, directory B2B dengan filter, Academy↔Certificate verification | integrasi benefit/merchant existing | ledger tetap audit-friendly; poin ≠ izin |
| **9 — Event & Travel Ops** | Trip Operator Pass (masa penugasan), Event Pass + QR check-in (tipe B), Pilgrim Card digital (privasi ketat) | QR dinamis | T-24; tidak ada data sensitif di QR publik |
| **10 — Security & Production** | MFA wajib peran sensitif, hardening checklist, Postgres (keputusan owner), monitoring, backup test, dokumentasi+training | siap skala nasional | checklist SECURITY-PLAN §6 penuh |

> **STATUS: 11/11 FASE SELESAI** (0 → 10). Fase 10 ditutup 2026-12-14 — bukti
> lengkap di PHASE10-REPORT.md; Postgres (M7) menunggu keputusan owner sesuai
> MIGRATION-PLAN. Branch tunggal `main` sejak merge `f9c8c90`.

## Urutan Migrasi Terkait
M1 (sequencer) → M2 (tabel identitas) → M3 (backfill) → M4 (credential) → M5 (token QR) → M6 (fitur) → M7 (Postgres, opsional). Detail: MIGRATION-PLAN.md.

## Yang Tidak Diubah
Main branch (perubahan via PR dari feature branch), framework, desain global, model & API lama, KTA terbit lama.

## Estimasi Bentuk Pekerjaan (bukan tanggal kalender — sesuai ritme owner)
- PHASE 1: 1 sesi kerja (skema + endpoint + backfill + uji).
- PHASE 2: 1–2 sesi (credential + kartu + PDF + bulk).
- PHASE 3–4: 1–2 sesi.
- PHASE 5–7: 1 sesi per fase.
- PHASE 8–10: sesuai kesiapan integrasi eksternal.
