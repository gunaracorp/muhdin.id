# PHASE 2 REPORT — Multi-Card Engine (DIEKSEKUSI & TERVERIFIKASI)

> Laporan format brief §32 (A–J). Basis: commit `3dd5f30` (PHASE 1) + blueprint
> M4/M6 (MIGRATION-PLAN.md), ERD.md, TEST-PLAN.md T-10..T-18. Branch:
> `feature/muhdin-smart-identity`, commit `5a8e50a`. Main tetap `b873183`.
> Cadangan pra-migrasi: `download/backups/custom-identity-pre-phase2-<timestamp>.db`.
> Catatan lingkungan: sandbox ter-recycle saat mulai — repo diklon ulang bersih dari
> GitHub (bukti manfaat push PHASE 1), DB demo dibangun ulang, jszip ditambah.

## A. Nama Tahap
PHASE 2 — Multi-Card Engine (MIGRATION-PLAN.md M4 + M6 bagian PDF/ZIP/notifikasi).

## B. Tujuan
Satu pemegang boleh punya BANYAK kartu (BPW + PPIU + PIHK sekaligus); kartu lama
(KTA) menjadi "bayangan" aktif yang tetap terverifikasi; nomor baru aman; PDF
kartu standar ID-1; penerbitan massal; token QR ber-hash — **tanpa mengubah
perilaku sistem existing**.

## C. Yang Dibangun
1. **Skema aditif (M4)** — 3 tabel baru: `Credential` (kartu generik; cardNo unik
   MUH-… ATAU KTA-… bayangan; reissueOfId; templateVersion; adapter legacyCardId),
   `CredentialToken` (HANYA hash SHA-256 — token mentah tak pernah disimpan),
   `CredentialEvent` (ISSUED/RENEWED/REISSUED/SUSPENDED/REVOKED/TOKEN_ROTATED/NOTED)
   + 6 back-relation (Company, Person, Membership, CompanyLicense, MemberCard, self).
2. **Lib domain** `src/lib/credential/` (6 file + barrel, murni DI):
   - `credential.ts`: issue (nomor `MUH-<TYPE>-YYYY-######` dari sequencer; event
     ISSUED **dalam transaksi yang sama** — T-11/T-22), reissue (T-14: kartu baru +
     reissueOfId, lama → SUPERSEDED, keanggotaan tak bertambah), suspend/revoke
     (revocation mematikan semua token), renew, bayangan kartu lama.
   - `token.ts`: token opak `randomBytes(32)` base64url → disimpan sebagai hash
     (menutup K-3 di lapis data; halaman verifikasi token = PHASE 4/M5), rotasi.
   - `pdf.ts`: kartu **ID-1 persis 242,65 × 153,08 pt (85,6 × 53,98 mm)**, depan
     (band brand, nomor, holder, kategori, QR) + belakang (ketentuan + disclaimer
     **Keanggotaan ≠ Izin** + kontak). QR memuat URL verifikasi publik yang SUDAH
     berfungsi + nomor — tanpa data pribadi; template `TPL-2026-A` berversi.
   - `bulk.ts`: penerbitan massal **loop sekuensial** (kunci tulis SQLite, pola
     issueMissingCards — M4 §3), gagal per-baris tidak menghentikan batch; ZIP jszip.
   - `notify.ts`: interface pluggable + default "not-configured" — event NOTED
     mencatat status JUJUR (tidak ada klaim terkirim tanpa provider).
   - `backfill.ts`: kartu lama → bayangan (idempoten via legacyCardId) + rekonsiliasi.
3. **API** `/api/credentials/**` (7 route, semua `guardRole` + `logAudit`): list +
   issue, detail + status, reissue, PDF depan/belakang, bulk, bulk pdf-zip (hanya
   SUPER_ADMIN/ADMIN/CARD_ISSUER sesuai RBAC-MATRIX), backfill.
4. **Kompatibilitas verifikasi (M4 §4)** — `/api/cards/verify` diperluas aditif:
   jalur KTA lama tak berubah; nomor `MUH-…` diverifikasi dari Credential dengan
   respons bentuk SAMA; `licenseNo` sengaja kosong (kartu tak menyatakan izin).
5. **Dependensi baru**: `jszip` (ZIP bulk). Lainnya memakai yang sudah ada (pdfkit, qrcode).

## D. File yang Dibuat/Diubah
- Dibuat: 3 tabel baru, 7 file lib credential, 7 route API, 4 skrip (backfill-credentials,
  test-credential-integration, smoke-credential, fixture user dipakai ulang).
- Diubah (aditif): `prisma/schema.prisma`, `src/lib/identity/numbering.ts` (dukungan
  transaksi bersarang), `src/app/api/cards/verify/route.ts` (fallback MUH-), `package.json` (jszip).
- **Tidak diubah**: MemberCard/point/redeem, issueMissingCards, `/api/cards` lain,
  halaman publik, leaderboard, Pindai Izin, crawler. `MemberCard` tetap satu-satunya
  sumber poin/tier (dual-run M4).

## E. Perubahan Database
- `prisma db push` aditif — 3 tabel baru + indeks; **tanpa perubahan kolom tabel
  lama, tanpa data loss** (push menolak otomatis bila destruktif).
- Rehearsal dev DB: backfill identitas PHASE 1 (12→12→12, selisih 0) → terbit 11
  kartu KTA via **jalur lama** → backfill M4: 11 kartu → 11 bayangan, **selisih 0** ✅.

## F. Hasil Pengujian (semua lulus)
| Gate / Uji | Hasil |
|---|---|
| `tsc --noEmit` / `eslint .` / `next build` (VERCEL=1, penuh) | **0 error / 0 warning / LULUS** — route credentials terdaftar di manifest |
| T-10 nomor dari sequencer | `MUH-PPIU-2026-000001` (format benar) |
| T-11 terbit → ACTIVE + event ISSUED dalam transaksi | ✅ |
| K-2: satu perusahaan 3 kartu (BPW+PPIU+PIHK) | ✅ (PIHK PENDING jujur) |
| T-14 reissue: reissueOfId, lama SUPERSEDED, keanggotaan tetap 1, SUPERSEDED ditolak, tanpa baris liar | ✅ 5 asersi |
| Revocation mematikan token; rotasi: lama mati baru aktif | ✅ |
| T-18 bulk **50 kartu** sekuensial | 50 sukses, 50 nomor unik, 50 event ISSUED |
| T-22 invarian | 0 kartu tanpa event |
| M4 bayangan kartu lama | nomor KTA dipertahankan, idempoten, template LEGACY-KTA |
| PDF ID-1 | front 5.605B / back 2.290B; **pdfinfo: 242.65 × 153.08 pts persis**; QA visual: layout band/QR/footer rapi |
| ZIP bulk | 4 PDF (2 kartu × depan/belakang), header PK valid |
| **T-17 race** (3 proses × 200, scope MUH-BPW) | **600/600 unik, duplikat 0** ✅ |
| **Smoke hidup HTTP** (14 kasus) | **14/14** — 401 tanpa login; terbit `MUH-PPIU-2026-000002` + token sekali-lihat; daftar 12; PDF %PDF; bulk 2 kartu (CARD_ISSUER); ZIP PK (issuer & admin); verifikasi publik KTA lama **200**, MUH baru **200**, MUH palsu **404**; backfill endpoint idempoten (skip 11) |
| Regresi jalur lama | `issueCardForMember` tak tersentuh; verify KTA 200; poin/tier tetap dari MemberCard |

## G. Error yang Ditemukan & Diperbaiki
1. **Bug tersembunyi PHASE 1**: `nextSequenceValue` crash bila dipanggil DI DALAM
   transaksi lain (transaksi bersarang tidak diizinkan Prisma) — PHASE 1 tak
   menampakkannya karena selalu dipanggil berdiri sendiri. Diperbaiki: dukung
   TransactionClient (upsert langsung; atomisitas dari transaksi induk) vs
   PrismaClient (bungkus transaksi + retry P2002).
2. Penipuan narrowing TypeScript (`PrismaClient` struktural memenuhi
   `TransactionClient` → union menyempit jadi `never`) — ganti pengecekan runtime.
3. Import salah modul (notifyCredential/bulkIssueCredentials) — diperbaiki.
4. Uji: FK palsu pada bayangan (pakai kartu nyata), `referralCode` wajib di
   MemberCard, asersi T-10b/T-14 salah tulis — semua diperbaiki.
5. Smoke: pengambilan id kedua ternyata `legacyMember.id` (Member, bukan Company)
   → FK menolak dengan benar; skrip diperbaiki pakai parse JSON.
6. Sandbox recycle di awal sesi — repo diklon ulang dari GitHub tanpa kehilangan kerja.

## H. Status Penyelesaian
**PHASE 2: 100% SELESAI & TERVERIFIKASI.** Acceptance criteria fase (ROADMAP.md):
kartu generik multi-holder bekerja; bayangan kartu lama aktif & terverifikasi dua
arah; nomor aman konkurensi; PDF ID-1 depan/belakang; bulk + ZIP berhak; event
audit lengkap; token ber-hash tersimpan.

## I. Risiko yang Masih Ada
1. **Halaman verifikasi token QR** (T-12b/T-23/T-25: rate limit, rotasi di halaman
   publik) sengaja dijadwalkan **PHASE 4 (M5)** sesuai blueprint — saat ini token
   sudah dibuat & ber-hash, QR kartu baru memakai URL verifikasi lama yang aktif.
2. Notifikasi WA/email = stub jujur (event NOTED "provider belum dikonfigurasi");
   provider nyata ditancapkan di PHASE 8 saat kredensial tersedia.
3. UI CMS kartu baru menyusul (PHASE 3) — saat ini via API/skrip.
4. PDF kartu on-demand (tidak tersimpan statis) — aman dari akses publik; arsip
   file opsional bila nanti diminta.

## J. Langkah Berikutnya
**PHASE 3 — Company Portal & Person Identity UI**: portal perusahaan (penanggung
jawab + person + kewenangan T-02k), UI CMS kartu (list/issue/reissue/PDF), dashboard
identitas. Migrasi: tanpa tabel baru (memakai PHASE 1–2), fokus halaman + RBAC UI.
