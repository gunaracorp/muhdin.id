# TEST PLAN — MUHDIN SMART IDENTITY

> Prinsip brief §27: halaman bisa dibuka ≠ production-ready. Setiap fase wajib lulus gate berikut sebelum komit dinilai selesai.

## 1. Gate Otomatis Existing (wajib setiap fase)
| Gate | Perintah | Lulus jika |
|---|---|---|
| Tipe | `bun run typecheck` (tsc) | 0 error |
| Lint | `bun run lint` | 0 error |
| Build | `bun run build` | sukses |
| Regresi halaman | crawl Playwright (route list diperluas per fase) | semua route bersih, 0 console error |
| API inti | curl smoke: `/api/cards/verify?no=KTA-…`, `/api/stats`, `/api/status` | 200 & bentuk respons tak berubah |

## 2. Uji Spesifik Smart Identity (dari 25 kasus brief §27 — dipetakan ke fase)

### PHASE 1 (identitas) — T-01..T-09
- T-01 Perusahaan BPW mendaftar → Company+Membership kategori BPW.
- T-02/T-03 PPIU / PIHK mendaftar.
- T-04 Perusahaan BPW **dan** PPIU → **satu Company**, dua Membership, satu CompanyLicense masing-masing (bukan dua perusahaan). *(K-4/K-5 closed)*
- T-05 Perusahaan tiga kategori sekaligus.
- T-06 Satu person dua afiliasi perusahaan → dua `CompanyPerson`.
- T-07 Direktur keluar → `CompanyPerson.status=ENDED` + endDate; histori tersimpan; person tidak terhapus.
- T-08 Penanggung jawab diganti → relasi lama berakhir, baru PENDING_APPROVAL→ACTIVE.
- T-09 Backfill rekonsiliasi: jumlah Company == jumlah Member unik (laporan selisih kosong).

### PHASE 2 (multi-card) — T-10..T-18
- T-10 KTA baru diajukan → nomor dari `IdSequence` (MUH-…).
- T-11 Terbit → status ACTIVE + CredentialEvent ISSUED.
- T-17 **Nomor tidak duplikat**: 2 thread terbit bersamaan (uji skrip 2 proses) → nomor unik, tidak ada P2002 mentah. *(K-1 closed)*
- T-18 Bulk issuance 50 kartu → 50 nomor berurutan unik, semua event tercatat.
- T-12a KTA lama (KTA-YYYY-#####=bayangan) tetap terverifikasi lewat jalur lama. *(kompatibilitas)*
- T-14 Reissue → kartu baru dengan `reissueOfId`; kartu lama status SUPERSEDED di histori; **identitas keanggotaan tidak bertambah**.
- PDF front/back terbuka & rasio ID-1 benar; ZIP bulk hanya untuk peran berhak.

### PHASE 4 (QR) — T-12b, T-25, T-23
- T-12 QR token berhasil diverifikasi; halaman hanya menampilkan field aman.
- T-25 **Token lama setelah revocation/rotasi → NOT FOUND** (uji dua token).
- T-23 Rate limit: >batas/menit → 429; respons 404 seragam untuk token tak dikenal (anti-enumerasi).
- Status halaman lengkap: VALID / ACTIVE / PENDING / EXPIRED / SUSPENDED / REVOKED / VERIFICATION REQUIRED / NOT FOUND — dan blok Keanggotaan ≠ blok Izin.

### Isolasi & Auth — T-19, T-20, T-02k
- T-19 Company A mencoba baca Company B (API identity) → 403/404 + teraudit.
- T-20 User tanpa izin mencoba terbit kartu → 401/403; SoD: CARD ISSUANCE tidak bisa mengubah hasil pemeriksaan izin.
- T-02k Staff dengan CompanyPerson ENDED kehilangan kewenangan perusahaan seketika.

### Data & Keandalan — T-21, T-22, T-24
- T-21 Upload foto `.php`/oversize → ditolak (MIME+size).
- T-22 Koneksi DB putus di tengah terbit → transaksi rollback; tidak ada kartu tanpa event.
- T-24 Verifikasi offline (tipe C, nanti) → hasil tanda tangan + catatan "revocation belum dipastikan real-time".

### Regresi Wajib Tiap Fase
- Leaderboard poin, redeem benefit BNF-, approve aplikasi + poin perujuk, Pindai Izin 360° (skor & finding), backup/restore, crawl 73+route baru, dashboard angka = DB asli.

## 3. Lingkungan Uji
- Dev: DB demo `bun run setup` (seed) + server standalone lokal (pola QA yang sudah dipakai v15.x).
- Uji konkurensi nomor: skrip `scripts/test-sequence-race.ts` (2 proses node mengiterasi nextNumber 200×) → assert unik.
- Setiap fase menambah route baru ke `crawl-all-routes.mts` agar crawl tetap total.

## 4. Definisi Selesai per Fase
Kode + migrasi + uji T-* fase itu hijau + gate otomatis hijau + komit di branch + dokumentasi diperbarui + laporan A–J (brief §32) diberikan ke owner.
