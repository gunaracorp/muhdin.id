# INCIDENT RESPONSE — MUHDIN SMART IDENTITY

> Prosedur satu halaman (SECURITY-PLAN §4 "breach response" + §6 "dokumentasi
> incident response"). Bahasa sengaja operasional — tak perlu jadi insinyur
> untuk mengikuti. Simpan salinan cetak di ruang operasional.

## 1. Deteksi — dari mana insiden diketahui
| Sinyal | Sumber |
|---|---|
| Lonjakan error | CMS → menu **Keamanan/monitoring** `GET /api/monitor/errors` (rekap 24 jam per scope) |
| Login aneh | **Log Aktivitas** (AuditLog): `LOGIN_LOCKOUT`, `2FA_DISABLE`, `MFA_REQUIRED` massal |
| Laporan mitra/jamaah | email/WA resmi — catat waktu, nomor, tangkapan layar |
| Monitor eksternal | `/api/status` uptime monitor (R-097) menggemakan penurunan kesehatan |

Mulai **catatan kronologis** sejak detik pertama (siapa, jam, apa yang terlihat).

## 2. Kurangi akses — 5 menit pertama (urut, jangan tunda)
1. **Kunci akun terduga**: CMS → Kelola Admin → nonaktifkan (`isActive=false`)
   — sesi mati seketika (semua sesi dibersihkan otomatis).
2. **Paksa logout massal** bila perlu: hapus baris `Session` (SUPER_ADMIN;
   `DELETE FROM Session;` via admin DB) — semua perangkat terlogout.
3. **Cabut token QR** yang dipersoalkan: Credential terkait → revoke/rotate
   (token lama mati seketika, halaman verifikasi menolak).
4. **Rotasi kunci** bila kunci dicurigai: `VAULT_KEY` → `scripts/rotate-vault-key.ts`
   (teruji di PHASE 10); ganti env hosting; password admin → sandi baru.
5. **Stop-kan bukan solusi default** — layanan publik dimatikan hanya bila
   kerugian data sedang berlangsung (koordinasi owner).

## 3. Notifikasi — siapa dihubungi
- **Owner/DPO MUHDIN** — segera, apa pun tingkatnya.
- **Staf terkait** — hanya bidang yang menyentuh data terdampak.
- **Subjek data (jamaah/anggota/mitra)** bila data pribadi terpapar: bahasa
  sederhana, apa yang terpapar (bukan cara kerja celah), langkah yang sudah
  diambil, kontak bantuan. UU 27/2022: beritahu tanpa penundaan yang tidak perlu.
- **Pengguna CMS** — pengumuman internal + instruksi ganti sandi/2FA bila sesi
  dipaksa mati.

## 4. Laporan & pemulihan
1. Laporan insiden ≤ 1 halaman: kronologis, dampak (jumlah data/akun), akar
   masalah, langkah pencegahan. Arsip: `docs/smart-identity/incidents/`.
2. **Pulihkan data** bila korup/hilang: `bun scripts/restore-test.ts` dahulu
   (validasi backup), baru restore snapshot terakhir yang bersih (retensi 14
   generasi «Dua Rumah»).
3. Perbaiki celah → komit + uji (4 gate) → catat versi di worklog.
4. Tindak lanjut 7 hari: audit terkait (AuditLog/ErrorLog), kepuasan pelapor,
   status pencegahan.

## 5. Kehilangan authenticator 2FA (bukan breach, tapi darurat akses)
Pemegang akun kehilangan perangkat TOTP → SUPER_ADMIN reset rahasia 2FA-nya
(hapus `totpSecret/totpEnabled` di CMS Kelola Admin), akun segera daftar ulang
2FA (tenggang 1 hari otomatis berlaku bila dimatikan). Jangan pernah berbagi
kode backup via chat — kirim lewat kanal resmi, minta ganti setelah diterima.

## 6. Kontak & kebiasaan harian yang menyelamatkan
- Monitor harian 1 menit: `GET /api/monitor/errors` + Log Aktivitas.
- Jangan nonaktifkan 2FA "sementara"; tenggang bukan dispensasi.
- Backup: cron `scripts/backup-db.ts` tiap 6 jam + `restore-test.ts` mingguan
  (backup yang tak pernah diuji restore = belum tentu ada).
- Laporkan kecurigaan sekecil apa pun lebih awal — insiden murah saat kecil.
