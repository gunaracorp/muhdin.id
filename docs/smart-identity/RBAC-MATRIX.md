# RBAC MATRIX — Existing & Target Smart Identity

## 1. Existing (terverifikasi `roles.ts`)
Peran: `SUPER_ADMIN | ADMIN | VERIFIKATOR | EDITOR` — 46 modul CMS digate via `SECTION_ROLES` (UI) + `guardRole()` per endpoint (server) + `logAudit` untuk mutasi. Keamanan akun: scrypt, sesi opak + revoke, TOTP 2FA, lockout, rate limit.

Modul keanggotaan/kartu saat ini:
| Modul | SUPER_ADMIN | ADMIN | VERIFIKATOR | EDITOR |
|---|---|---|---|---|
| members (direktori + approve/tolak) | ✔ | ✔ | ✔ (tanpa hapus) | — |
| applications (review) | ✔ | ✔ | ✔ | — |
| cards (lihat/status/poin) | ✔ (semua aksi) | ✔ (semua aksi) | ✔ lihat | — |
| benefits / passport / compliance / jamaahops / groups | ✔ | ✔ | ✔ | — |
| users (kelola admin) | ✔ | — | — | — |
| audit log | ✔ | — | — | — |

**Celah vs brief §17:** belum ada akun Company/Person (semua lewat petugas), belum ada isolasi antar-perusahaan, belum ada pemisahan tugas penerbit vs pemeriksa izin.

## 2. Target (dinamai sesuai brief §17 — implementasi bertahap)

### 2.1 Peran Sistem (MUHDIN internal) — di `roles.ts` ditambah bertahap
| Peran | Fungsi inti | Boleh | Tidak boleh |
|---|---|---|---|
| SUPER ADMIN | pemilik penuh | semua + kelola peran | — |
| MUHDIN ADMIN | operasional harian | semua kecuali kelola peran/pengaturan kritis | — |
| MEMBERSHIP ADMIN | kelola keanggotaan | approve keanggotaan, terbit kartu keanggotaan | menyentuh pemeriksaan izin |
| MEMBERSHIP REVIEWER | pemeriksa berkas | baca semua berkas, usulkan approve/tolak (SoD: approve = admin) | menerbitkan kartu |
| CARD ISSUANCE ADMIN | penerbitan | terbit/reissue/bulk download ZIP | mengubah hasil pemeriksaan izin |
| CARD VERIFICATION OFFICER | pemeriksa QR/dokumen fisik | baca kartu, catat hasil verifikasi | menerbitkan/mencabut |
| COMPLIANCE ADMIN / REVIEWER | Pindai Izin 360° | kelola/pemeriksaan izin (RegistryDoc, score) | mengubah status keanggotaan |
| FINANCE / BENEFIT / ACADEMY ADMIN | domain masing-masing | domainnya | kartu & izin |
| SUPPORT ADMIN | bantuan | baca tiket | data sensitif penuh |
| AUDITOR | baca-saja | seluruh audit log & histori | apa pun yang menulis |
| PUBLIC VERIFIER | publik | halaman verifikasi QR | — (bukan akun) |

### 2.2 Peran Perusahaan/Personal (PHASE 3+, akun member)
| Peran | Boleh | Isolasi |
|---|---|---|
| COMPANY OWNER / DIRECTOR | profil perusahaan, ajukan kartu, lihat semua kartu perusahaan, kelola PIC/person | **hanya Company sendiri** |
| COMPANY PIC / MANAGER | tambah person + penugasan (menunggu approval), unduh kartu bawahannya | hanya person yang ditugaskan padanya |
| COMPANY STAFF | lihat kartu miliknya, ajukan renew | hanya dirinya |
| PROFESSIONAL / TRIP OPERATOR | profil pribadi, kartu sendiri, riwayat penugasan | hanya dirinya |

### 2.3 Aturan Server-side (tidak bisa dilumpuhkan dari UI)
1. Setiap query berskop: `where.companyId = session.companyId` (company isolation) — dicatat sebagai uji wajib TEST-PLAN T-19.
2. Staff tanpa `CompanyPerson` aktif → tidak bisa memakai kewenangan perusahaan (relasi ditutup otomatis membatasi kartu).
3. **Separation of duties**: penerbit kartu ≠ pemeriksa izin; penyetuju akhir ≠ pengusul; semua keputusan sensitif wajib `CredentialEvent`/`AuditLog` dengan `byUser`.
4. Admin penerbit tidak bisa mengubah rekam pemeriksaan izin secara diam-diam (perubahan = event baru + alasan).
5. Ekspor data (CSV/PDF/ZIP) = permission tersendiri + audit.

### 2.4 Migrasi RBAC
- PHASE 1: tambah `MEMBERSHIP ADMIN/REVIEWER` + `CARD ISSUANCE` di `roles.ts` & `SECTION_ROLES` (murni penambahan; peran lama tidak berubah hak).
- PHASE 3: tabel `PersonAccount`/link User↔Person + middleware isolasi per company.
- PHASE 10: MFA wajib untuk semua peran penerbit/pemeriksa.
