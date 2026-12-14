#!/usr/bin/env python3
# p9-schema-fix.py — relasi PassScan dua arah eksplisit (Prisma menuntut
# pasangan relasi bernama; scan milik EventPass ATAU TripOperatorPass).
import re, sys

S = "prisma/schema.prisma"
src = open(S, encoding="utf-8").read()

if 'scans PassScan[] @relation("EventPassScans")' in src:
    print("Fix sudah diterapkan — lewati."); sys.exit(0)

def sub_once(old, new):
    global src
    if old not in src:
        print("FATAL: pola tidak ketemu:", old[:60]); sys.exit(1)
    src = src.replace(old, new, 1)

sub_once("  scans         PassScan[]\n  createdAt     DateTime     @default(now())",
         '  scans         PassScan[] @relation("EventPassScans")\n  createdAt     DateTime     @default(now())')
sub_once("  scans        PassScan[]\n  createdAt    DateTime      @default(now())",
         '  scans        PassScan[] @relation("TripOpScans")\n  createdAt    DateTime      @default(now())')

# ganti blok relasi PassScan (dua FK opsional, salah satu diisi)
old_block = """  passKind String   // EVENT_PASS | TRIP_OPERATOR_PASS
  passId   String   @default("")
  passCode String   @default("")
  result   String   // OK | DUPLICATE | EXPIRED | SUSPENDED | REVOKED | NOT_FOUND | WRONG_EVENT"""
new_block = """  passKind String        // EVENT_PASS | TRIP_OPERATOR_PASS
  passId   String        @default("")
  passCode String        @default("")
  result   String        // OK | DUPLICATE | EXPIRED | SUSPENDED | REVOKED | NOT_FOUND | WRONG_EVENT
  eventPassId  String?
  eventPass    EventPass?        @relation("EventPassScans", fields: [eventPassId], references: [id], onDelete: Cascade)
  tripOpPassId String?
  tripOpPass   TripOperatorPass? @relation("TripOpScans", fields: [tripOpPassId], references: [id], onDelete: Cascade)"""
sub_once(old_block, new_block)

open(S, "w", encoding="utf-8").write(src)
print("P9 relasi fix OK")
