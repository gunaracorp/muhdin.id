/**
 * baseline-counts.ts — rekonsiliasi PHASE 1 (MIGRATION-PLAN.md §0.2)
 * Pemakaian: bun scripts/baseline-counts.ts   (DATABASE_URL=file:db/custom.db)
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const counts: Record<string, number> = {};

const models: [string, keyof PrismaClient][] = [
  ["Member", "member"],
  ["MemberCard", "memberCard"],
  ["PointLedger", "pointLedger"],
  ["MembershipApplication", "membershipApplication"],
  ["RegistryCompany", "registryCompany"],
  ["RegistryDoc", "registryDoc"],
  ["HajjPassport", "hajjPassport"],
  ["PilgrimCard", "pilgrimCard"],
  ["Certificate", "certificate"],
  ["BenefitRedemption", "benefitRedemption"],
];

for (const [label, model] of models) {
  counts[label] = await (db[model] as any).count();
}

// Tabel baru (setelah migrasi) — 0 saat baseline.
for (const m of ["company", "person", "companyPerson", "membership", "companyLicense", "idSequence"]) {
  const exists = (db as any)[m];
  counts[m] = exists ? await exists.count() : -1; // -1 = tabel belum ada
}

console.log(JSON.stringify(counts, null, 2));
await db.$disconnect();
