# ARCHITECTURE — MUHDIN SMART IDENTITY (Arsitektur Multi-Kartu)

> Prinsip brief §26: hormati stack existing (Next.js + Prisma + SQLite→Postgres), modular bukan microservices, tidak ada rewrite. Blueprint ini **menambahkan lapisan**, bukan mengganti.

## 1. Prinsip Utama
1. **Satu ekosistem, banyak kredensial, satu identitas tepercaya.**
2. **Lima lapis identitas terpisah** (brief §5): Company → Person → Relationship → Membership/License → Credential.
3. **Kartu = tampilan, Credential = entitas.** Nomor, token QR, status, masa berlaku, riwayat ada di `Credential`; desain kartu (BPW/PPIU/PIHK/…) hanya **template** yang merender credential.
4. **Kompabilitas penuh**: `Member`, `MemberCard`, `HajjPassport`, `PilgrimCard`, `Certificate` **tetap hidup** dan jadi sumber data lama; entitas baru membaca dari mereka (adapter), bukan memindahkan data secara destruktif.

## 2. Lima Lapis → Peta ke Kode Existing & Target

| Layer | Target entitas baru | Sumber existing yang diadaptasi | Catatan |
|---|---|---|---|
| 1. Company Identity | `Company` (+`CompanyDoc`) | **Adapter ke `Member`** (anggota) & **`RegistryCompany`** (izin/NIB) → satu `CompanyId` menautkan keduanya (menutup K-5) | Satu perusahaan punya satu ID permanen; BPW+PPIU+PIHK = atribut, bukan tiga perusahaan |
| 2. Person Identity | `Person` | — (belum ada; admin User ≠ person) | Tanpa NIK wajib; foto + email + telp; UU PDP |
| 3. Company–Person Relationship | `CompanyPerson` (jabatan, periode, bukti penugasan, status) | `Muthowif` (afiliasi) sebagai pola | Riwayat berakhir hubungan tersimpan, tidak dihapus |
| 4. Membership & License | `Membership` (kategori, nomor, status, benefit level) + `CompanyLicense` (tipe, nomor, penerbit, sumber cek, status, bukti) | Membership: `Member.status/memberSince`; License: `RegistryDoc` + engine 360° | **Membership ≠ License** — dua tabel, dua siklus hidup |
| 5. Credential | `Credential` (+`CredentialType`, `CredentialToken`, `CredentialEvent`) | Pola dari `MemberCard` (tier/poin), `HajjPassport` (expiry/revocation), `Certificate` (verifikasi), `PilgrimCard` (scan) | Satu tabel generik untuk 8 jenis kartu brief §6 |

## 3. Model `Credential` (inti PHASE 2)
```
Credential
  id            (cuid)
  typeCode      BPW | PPIU | PIHK | AUTH_PERSON | PROFESSIONAL | TRIP_OP | EVENT | PILGRIM
  holderKind    COMPANY | PERSON
  companyId?    → Company
  personId?     → Person
  cardNo        @unique  (format MUH-<TYPE>-<YYYY>-######; KTA lama tetap KTA-YYYY-#####)
  membershipId? → Membership (untuk kartu keanggotaan)
  licenseId?    → CompanyLicense (jika kartu merepresentasikan izin tertentu)
  relationshipId? → CompanyPerson (untuk kartu personal berafiliasi)
  status        DRAFT|PENDING|ACTIVE|SUSPENDED|EXPIRED|REVOKED
  issuedAt / expiresAt? / revokedAt? / revokedReason?
  issuedBy      (user admin)
  templateVersion
  reissueOfId?  → Credential (riwayat terbit ulang, tanpa identitas baru)
CredentialToken   hash(token) @unique, credentialId, kind PERMANENT|ROTATING|ONE_TIME,
                  expiresAt?, revokedAt?, lastUsedAt, useCount
CredentialEvent   credentialId, event ISSUED|RENEWED|REISSUED|SUSPENDED|REVOKED|TOKEN_ROTATED,
                  byUser, note, at   ← tidak boleh dihapus (audit)
```
**Aturan siklus hidup (brief §7):** status satu kartu tidak pernah mengubah kartu lain; izin perlu cek ulang ≠ kartu BPW dicabut; orang berhenti ≠ identitas perusahaan mati (relasi ditutup, histori tetap).

## 4. Nomor Kartu (menutup K-1)
- Tabel `IdSequence(scope, year, last)` + `update many ... increment` **dalam transaksi** (SQLite: serialisasi tulis; Postgres: row lock) → tanpa `count()+1`.
- Format baru: `MUH-BPW-2026-000001`, `MUH-PPIU-…`, `MUH-PER-…` (contoh brief; final ditetapkan MUHDIN).
- Nomor lama `KTA-YYYY-#####` **tetap valid** (regex verify diperluas, bukan diganti).

## 5. Tiga Tipe QR (brief §19)
| Tipe | Isi | Pakai untuk | Status existing |
|---|---|---|---|
| **A — Static credential** | `muhdin.id/verify/c/<token-opak>` (token acak 32B, disimpan sebagai hash) | KTA semua jenis, paspor | existing: QR berisi nomor berurutan → **diperkuat PHASE 4** |
| **B — Dynamic transaction** | token TTL singkat (check-in, redeem, hadir) | event, benefit, trip pass | belum ada → PHASE 6/9 |
| **C — Signed offline** | JWS/Ed25519, kunci di server, cek offline terbatas | lanjutan (opsional) | belum ada |

Halaman verifikasi memisahkan dua blok (brief §9): **A. Status Keanggotaan MUHDIN** (ACTIVE/PENDING/…) dan **B. Status Pemeriksaan Izin** (VERIFIED AS OF [tanggal], sumber, catatan "bukan real-time"). Disclaimer tetap: *"KTA MUHDIN merupakan identitas keanggotaan MUHDIN dan bukan pengganti perizinan berusaha atau dokumen resmi pemerintah."*

## 6. Lapisan Aplikasi (di dalam repo existing)
```
src/lib/identity/          ← domain baru (PHASE 1)
  company.ts person.ts relationship.ts membership.ts license.ts credential.ts
  numbering.ts (IdSequence)  tokens.ts (generate+hash+verify)
src/app/api/identity/**    ← endpoint baru; endpoint lama tetap
src/components/views/smart-identity/*.tsx ← wallet, verify, admin (route hash baru)
```
Endpoint lama (`/api/cards`, `/api/members`, …) **tetap ada dan tetap dipakai UI lama**; UI/endpoint baru bersifat tambahan. Prinsip "clear domain boundaries" tanpa microservices.

## 7. Wallet & Halaman
- `#/wallet` (Smart Identity Wallet): carousel semua kartu holder (company → KTA BPW/PPIU/PIHK; person → Authorized/Professional/Pass/…), detail, QR, URL verifikasi, status, histori, ajukan renewal/reissue/hilang.
- `#/company/<slug>` Trust Passport 360°: profil publik dengan tingkat transparansi terkontrol + status verifikasi data (Self Declared → Verified by MUHDIN, dengan sumber/waktu/metode/petugas).
- CMS tambahan: Command Center (angka dari DB asli), issuance bulk, template, compliance center (menempel ke compliance existing).

## 8. Yang Sengaja TIDAK Dilakukan
- Tidak mengganti framework/database sekarang (SQLite tetap sampai PHASE 10).
- Tidak menghapus `MemberCard`/`Member`/`HajjPassport`/`PilgrimCard`.
- Tidak membuat akun jamaah publik dulu (privacy — PHASE 9 dengan konsent UU PDP).
- Tidak membuat klaim izin pemerintah pada kartu mana pun.
