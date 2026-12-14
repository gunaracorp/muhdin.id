#!/usr/bin/env python3
# p9-schema-patch.py — SMART IDENTITY PHASE 9 (Event & Travel Ops):
# sisipkan relasi balik pada model existing + append 3 model aditif
# (EventPass, TripOperatorPass, PassScan) ke prisma/schema.prisma.
# Idempoten: tidak melakukan apa-apa bila marker P9 sudah ada.
import re, sys

S = "prisma/schema.prisma"
src = open(S, encoding="utf-8").read()

if "model EventPass" in src:
    print("P9 schema sudah ada — lewati.")
    sys.exit(0)

def insert_after_model_field(model, anchor_line, add_lines):
    """Sisipkan add_lines setelah anchor_line di dalam blok `model <model>`."""
    global src
    m = re.search(rf"(?m)^model {model} \n\{{", src) or re.search(rf"(?m)^model {model} \{{", src)
    if not m:
        print(f"FATAL: model {model} tidak ditemukan"); sys.exit(1)
    start = m.start()
    close = src.index("\n}", start)
    block = src[start:close]
    idx = block.find(anchor_line)
    if idx < 0:
        print(f"FATAL: anchor tidak ditemukan di {model}: {anchor_line!r}"); sys.exit(1)
    pos = start + idx + len(anchor_line)
    src = src[:pos] + "\n" + "\n".join(add_lines) + src[pos:]

# ---- relasi balik (aditif; data lama tetap sumber kebenaran) ----
insert_after_model_field("Event", "  updatedAt   DateTime  @updatedAt", [
    "  // SMART IDENTITY PHASE 9 — Event & Travel Ops",
    "  passes      EventPass[]",
])
insert_after_model_field("PilgrimCard", "  docs       JamaahDoc[]", [
    "  // SMART IDENTITY PHASE 9 — pass event yang menaut kartu jamaah",
    "  eventPasses EventPass[]",
])
insert_after_model_field("Credential", "  events      CredentialEvent[]", [
    "  // SMART IDENTITY PHASE 9 — pass operasional yang menaut credential",
    "  eventPasses   EventPass[]",
    '  tripOpPasses  TripOperatorPass[] @relation("TripOpCred")',
])
insert_after_model_field("Member", 'smartMemberships  Membership[] @relation("MembershipLegacyMember")', [
    "  // SMART IDENTITY PHASE 9 — pass operator perjalanan",
    "  tripOpPasses TripOperatorPass[]",
])
insert_after_model_field("TourPackage", "  travelGroups  TravelGroup[]", [
    "  // SMART IDENTITY PHASE 9 — pass operator yang menangani paket",
    "  tripOpPasses TripOperatorPass[]",
])
insert_after_model_field("TravelGroup", "  schedules     GroupSchedule[]", [
    "  // SMART IDENTITY PHASE 9 — pass operator rombongan",
    "  opPasses TripOperatorPass[]",
])

# ---- 3 model baru ----
P9 = '''
// ==================== SMART IDENTITY PHASE 9 — EVENT & TRAVEL OPS ====================
// Pass operasional + QR check-in teraudit. GUARDRAIL (poin ≠ izin): pass hanya
// menuruti status Credential/PilgrimCard — poin/saldo KTA tidak pernah membuka
// gerbang, dan status credential DISUSPENSI langsung menolak check-in (real-time).
// Setiap pemindaian (OK maupun penolakan) ditulis APPEND-ONLY ke PassScan.

/// Pass peserta untuk masuk satu Event (tiket QR ber-hash ala CredentialToken).
model EventPass {
  id            String       @id @default(cuid())
  code          String       @unique // MHD-EVP-YYYY-######
  eventId       String
  event         Event        @relation(fields: [eventId], references: [id], onDelete: Cascade)
  credentialId  String?
  credential    Credential?  @relation(fields: [credentialId], references: [id], onDelete: SetNull)
  pilgrimCardId String?
  pilgrimCard   PilgrimCard? @relation(fields: [pilgrimCardId], references: [id], onDelete: SetNull)
  holderName    String
  holderPhone   String       @default("")
  category      String       @default("JAMAAH") // JAMAAH | PETUGAS | PENDAMPING | VIP | MEDIA
  status        String       @default("ACTIVE") // ACTIVE | CHECKED_IN | SUSPENDED | EXPIRED | REVOKED
  tokenHash     String       @unique // sha256 — token mentah TIDAK pernah disimpan
  checkedInAt   DateTime?
  checkedInBy   String?
  gate          String?
  validUntil    DateTime?
  issuedBy      String       @default("")
  note          String?
  scans         PassScan[]
  createdAt     DateTime     @default(now())
  updatedAt     DateTime     @updatedAt

  @@index([eventId, status])
  @@index([credentialId])
  @@index([pilgrimCardId])
}

/// Pass petugas/operator perjalanan — manifest, check-in bus, hotel, marshal.
model TripOperatorPass {
  id           String        @id @default(cuid())
  code         String        @unique // MHD-TOP-YYYY-####
  holderKind   String        @default("OPERATOR") // OPERATOR | PETUGAS
  memberId     String?
  member       Member?       @relation(fields: [memberId], references: [id], onDelete: SetNull)
  credentialId String?
  credential   Credential?   @relation("TripOpCred", fields: [credentialId], references: [id], onDelete: SetNull)
  packageId    String?
  pkg          TourPackage?  @relation(fields: [packageId], references: [id], onDelete: SetNull)
  groupId      String?
  group        TravelGroup?  @relation(fields: [groupId], references: [id], onDelete: SetNull)
  scopes       String        @default("MANIFEST") // csv: MANIFEST | CHECKIN | TRANSPORT | HOTEL | MARSHAL
  status       String        @default("ACTIVE") // ACTIVE | SUSPENDED | EXPIRED | REVOKED
  tokenHash    String        @unique // sha256 — token mentah TIDAK pernah disimpan
  validFrom    DateTime?
  validUntil   DateTime?
  issuedBy     String        @default("")
  note         String?
  scans        PassScan[]
  createdAt    DateTime      @default(now())
  updatedAt    DateTime      @updatedAt

  @@index([status])
  @@index([memberId])
}

/// Log pemindaian pass — APPEND-ONLY (audit-friendly): OK, DUPLICATE, EXPIRED,
/// SUSPENDED, REVOKED, NOT_FOUND, WRONG_EVENT — semuanya terekam.
model PassScan {
  id       String   @id @default(cuid())
  passKind String   // EVENT_PASS | TRIP_OPERATOR_PASS
  passId   String   @default("")
  passCode String   @default("")
  result   String   // OK | DUPLICATE | EXPIRED | SUSPENDED | REVOKED | NOT_FOUND | WRONG_EVENT
  gate     String   @default("")
  by       String   @default("")
  detail   String?
  at       DateTime @default(now())

  @@index([passKind, passId, at])
  @@index([result])
}
'''
src = src.rstrip("\n") + "\n" + P9
open(S, "w", encoding="utf-8").write(src)
print("P9 patch OK — model total:", len(re.findall(r"(?m)^model ", src)))
