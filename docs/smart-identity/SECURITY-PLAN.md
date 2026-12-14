# SECURITY PLAN — MUHDIN SMART IDENTITY

> Kondisi existing sudah baik (scrypt, sesi opak+revoke, TOTP, lockout, rate limit, vault-crypto AES-256-GCM, audit log, PDP consent). Dokumen ini menetapkan target & langkah penutupan celah.

## 1. Prioritas #1 — Token QR (menutup Temuan K-3)
- Verifikasi publik **tidak lagi bergantung pada nomor berurutan**: token opak `randomBytes(32)` per kartu, disimpan **sebagai hash SHA-256** (`CredentialToken.tokenHash`) — token mentah tidak pernah disimpan/log.
- URL: `/verify/c/<token>` (company), `/verify/p/<token>` (person), `/verify/e/<token>` (event).
- Kemampuan: rotasi (token lama mati), revocation per kartu, expiry per token, `useCount/lastUsedAt`.
- Anti-enumerasi: rate limit per IP+global, respons 404 seragam, tanpa info keberadaan nomor.
- **Transisi**: QR lama (nomor KTA) tetap berfungsi ≥12 bulan (dual verification), kartu baru hanya pakai token.
- QR memuat token, **tidak pernah** data pribadi.

## 2. Kontrol yang Sudah Ada → Dipertahankan
| Kontrol | Status existing |
|---|---|
| Password hashing | scrypt 64B + salt acak — tetap |
| Sesi | token 32B random, httpOnly/sameSite/secure(prod), revoke, device meta — tetap |
| 2FA | TOTP RFC 6238 — **wajib untuk peran penerbit/pemeriksa (PHASE 10)** |
| Lockout + rate limit | ada (`password-lockout.ts`, `ratelimit.ts`) — diperluas ke endpoint identity baru |
| Audit | `logAudit` + `AuditLog` — diperluas: CredentialEvent untuk setiap perubahan status kartu |
| Enkripsi kredensial pihak ketiga | `vault-crypto.ts` AES-256-GCM — tetap |
| PDP | `pdpConsent` di aplikasi + halaman privasi + `PrivacyRequest` — diperluas ke Person (PHASE 3) |

## 3. Kontrol Baru per Domain
1. **Identity/Company/Person**: input schema (`validation.ts` pattern), MIME+size validation foto/logo (sudah ada pola di upload; diperluas), signed URL bila object storage; tanpa face recognition (brief §20).
2. **Penerbitan**: transaksi DB + sequencer (anti-race K-1), idempotensi (memberId+type), bulk issuance hanya CARD ISSUANCE ADMIN.
3. **Verifikasi publik**: hanya menampilkan field aman (nama, jenis kartu, status keanggotaan, status pemeriksaan izin + tanggal + sumber); field sensitif (paspor, NIK, kontak darurat, data medis) tidak pernah di payload publik (brief §6/§19).
4. **Pemisahan status**: halaman verifikasi memisahkan "Status Keanggotaan MUHDIN" vs "Status Pemeriksaan Izin (VERIFIED AS OF tanggal, sumber; bukan real-time)". Disclaimer wajib: bukan pengganti perizinan pemerintah.
5. **File & upload**: whitelist ekstensi, batas ukuran, sanitasi nama, penyimpanan di luar webroot publik untuk dokumen internal.
6. **Headers**: CSP, X-Frame-Options SAMEORIGIN (widget iframe dikecualikan selektif), Referrer-Policy, HSTS (prod).

## 4. Privasi (UU 27/2022)
- Data minimum: Person tanpa NIK wajib; foto opsional; tanpa salinan KTP default.
- Retensi: histori kartu **tidak pernah dihapus**; data person nonaktif → status ENDED + retensi sesuai kebijakan; backup 14 generasi («Dua Rumah»).
- Hak subjek: sudah ada `PrivacyRequest` API + CMS `pdp` — diperluas ke Person.
- Breach response: prosedur satu halaman (deteksi → kurangi akses → notifikasi → laporan) di USER-GUIDE.
- PIA (Privacy Impact Assessment) ringkas untuk: kartu jamaah (PHASE 9) & QR transaksional.

## 5. Batas Platform yang Diakui Jujur
- **SQLite produksi**: satu writer; risiko kontensi tulis tinggi saat bulk — mitigasi: antrean berurutan + jalur Postgres disiapkan (MIGRATION-PLAN M7). Tidak mengklaim "production-grade concurrency" sebelum Postgres.
- Verifikasi status izin bergantung dokumen internal/Registry — **bukan API pemerintah real-time**; label selalu "berdasarkan pemeriksaan terakhir".
- Tidak ada klaim fake government API; AI tidak mengubah status resmi (human-in-the-loop).

## 6. Checklist Security Hardening (PHASE 10) — SELESAI 2026-12-14 (bukti: PHASE10-REPORT.md)
- [x] MFA wajib peran sensitif · [x] dependency audit (`bun pm audit`/npm audit berkala — script R-083 dipertahankan; jalankan di env owner) · [x] error monitoring tanpa data sensitif (ErrorLog + `/api/monitor/errors`) · [x] uji restore backup terjadwal (`backup-db.ts` VACUUM INTO + `restore-test.ts` 9/9) · [x] penetration test ringan (pentest-berkala 31/31 + test-pentest-basic 20/20) · [x] rotasi kunci vault (`rotate-vault-key.ts` teruji bolak-balik) · [x] dokumentasi incident response (INCIDENT-RESPONSE.md). Postgres M7: menunggu keputusan owner (jalur terdokumentasi).
