# ERD — MUHDIN SMART IDENTITY (Target PHASE 1–2)

> Notasi: `PK` = primary key, `FK→` = foreign key, `UQ` = unique. Mermaid di bawah bisa dirender di GitHub.

## 1. ERD Mermaid (entitas baru + tautan ke existing)

```mermaid
erDiagram
    Company ||--o{ CompanyPerson : "hubungan"
    Person  ||--o{ CompanyPerson : "afiliasi"
    Company ||--o{ CompanyLicense : "izin"
    Company ||--o{ Membership : "keanggotaan"
    Person  ||--o{ Membership : "keanggotaan personal (opsional)"
    Membership ||--o{ Credential : "kartu keanggotaan"
    CompanyLicense ||--o{ Credential : "kartu izin (opsional)"
    CompanyPerson ||--o{ Credential : "kartu personal (opsional)"
    Credential ||--o{ CredentialToken : "token QR"
    Credential ||--o{ CredentialEvent : "riwayat"
    Credential |o--o| Credential : "reissueOf (terbit ulang)"

    Company {
        string id PK
        string slug UQ
        string name
        string legalEntity "PT|CV|KOPERASI|UD|YAYASAN"
        string nib "dari RegistryCompany"
        string legacyMemberId FK "→ Member.id (adapter)"
        string registryCompanyId FK "→ RegistryCompany.id (adapter)"
        string city
        string province
        string status
    }
    Person {
        string id PK
        string fullName
        string email
        string phone
        string photoPath
        string status
        datetime createdAt
    }
    CompanyPerson {
        string id PK
        string companyId FK
        string personId FK
        string position "DIREKTUR|PIC|MANAJER|STAFF|TOUR_LEADER|.."
        string category "KEPEMILIKAN|PENANGGUNG_JAWAB|OPERASIONAL"
        date startDate
        date endDate "null = aktif"
        string status "ACTIVE|ENDED|PENDING_APPROVAL"
        string appointmentRef "bukti penugasan"
        string approvedBy
    }
    Membership {
        string id PK
        string number UQ "MUM-YYYY-######"
        string holderKind "COMPANY|PERSON"
        string companyId FK
        string personId FK
        string category "BPW|PPIU|PIHK|PROFESSIONAL|UMUM"
        string status "PENDING|ACTIVE|SUSPENDED|EXPIRED|REVOKED"
        datetime approvedAt
        string legacyMemberId FK "→ Member.id"
        string legacyCardId FK "→ MemberCard.id"
    }
    CompanyLicense {
        string id PK
        string companyId FK
        string type "BPW|PPIU|PPIU_AKREDITASI|PIHK|PIHK_ESCROW|IATA|.."
        string number "nomor izin"
        string issuedBy
        datetime validUntil "jika ada"
        string verifyStatus "VERIFIED|PENDING|EXPIRED|UNAVAILABLE"
        datetime lastCheckedAt
        string checkedBy
        string source "RegistryDoc.requirementKey"
        string legacyRegistryDocId FK
    }
    Credential {
        string id PK
        string typeCode "BPW|PPIU|PIHK|AUTH_PERSON|PROFESSIONAL|TRIP_OP|EVENT|PILGRIM"
        string holderKind "COMPANY|PERSON"
        string companyId FK
        string personId FK
        string cardNo UQ "MUH-TYPE-YYYY-######"
        string membershipId FK
        string licenseId FK
        string relationshipId FK
        string status "DRAFT|PENDING|ACTIVE|SUSPENDED|EXPIRED|REVOKED"
        datetime issuedAt
        datetime expiresAt
        datetime revokedAt
        string templateVersion
        string reissueOfId FK
    }
    CredentialToken {
        string id PK
        string credentialId FK
        string tokenHash UQ "sha256(token), token mentah tidak disimpan"
        string kind "PERMANENT|ROTATING|ONE_TIME"
        datetime expiresAt
        datetime revokedAt
        int useCount
        datetime lastUsedAt
    }
    CredentialEvent {
        string id PK
        string credentialId FK
        string event "ISSUED|RENEWED|REISSUED|SUSPENDED|REVOKED|TOKEN_ROTATED"
        string byUser
        string note
        datetime at
    }
    IdSequence {
        string scope PK "MUH-BPW, MUH-PPIU, .."
        int year PK
        int last
    }
```

## 2. Keterhubungan ke Model Existing (tanpa merusak)

| Existing | Diadaptasi menjadi | Cara |
|---|---|---|
| `Member` (anggota B2B) | `Company.legacyMemberId` | FK opsional + backfill 1:1 (audit: anggota tetap sumber nama/status) |
| `RegistryCompany` + `RegistryDoc` | `Company.registryCompanyId`, `CompanyLicense.legacyRegistryDocId` | FK opsional + backfill per requirementKey |
| `MemberCard` (KTA 1:1 + poin + tier) | `Membership.legacyCardId`; kartu lama = `Credential` tipe sesuai `Member.type` (BPW/PPIU/PIHK) | **Data tetap di MemberCard**; Credential baris bayangan `ACTIVE` dengan `cardNo` sama (PREFIX lama KTA-…) |
| `PointLedger` / `BenefitRedemption` (kunci `cardId` → MemberCard) | tetap | Poin & redeem jalan di MemberCard sampai PHASE 6; adapter membaca lewat Membership |
| `HajjPassport`, `PilgrimCard`, `Certificate`, `MuthawwifCert` | sumber pola; backfill opsional menjadi Credential tipe PILGRIM/PROFESSIONAL di PHASE 8-9 | tidak wajib di fase awal |
| `User` (admin 4 peran) | `byUser` di CredentialEvent, `checkedBy` di CompanyLicense | pakai id User |

## 3. Indeks & Konstraint Wajib
- `Credential: @@unique([cardNo])`, `@@index([companyId])`, `@@index([personId])`, `@@index([status])`, `@@index([typeCode, status])`
- `CredentialToken: @@unique([tokenHash])`, `@@index([credentialId, kind])`; **token mentah tidak pernah disimpan/log**
- `IdSequence: @@id([scope, year])`
- `CompanyPerson: @@index([personId, status])`, `@@index([companyId, status])`
- Semua operasi sensitif (terbit, cabut, rotasi token, sequence) dalam `$transaction`
- Soft-delete tidak dipakai untuk Credential — gunakan status + CredentialEvent (histori tidak boleh hilang)

## 4. Aturan Data Pribadi (UU 27/2022)
- `Person`: tanpa NIK wajib; foto opsional; `person_profiles` privasi level (brief §5 layer 2) disederhanakan jadi kolom `privacySettings` (JSON) di PHASE 3 bila perlu.
- Halaman verifikasi publik hanya menampilkan: nama, jenis kartu, status keanggotaan, status pemeriksaan izin + tanggal. **Tidak** menampilkan paspor/NIK/kontak darurat/data medis (brief §6 Product 08).
