/**
 * backfill-identity.ts — CLI backfill adapter (MIGRATION-PLAN.md M3), idempoten.
 * Pemakaian: DATABASE_URL=file:db/custom.db bun scripts/backfill-identity.ts
 * Laporan rekonsiliasi dicetak penuh (angka nyata dari database).
 */
import { PrismaClient } from "@prisma/client";
import { runIdentityBackfill } from "../src/lib/identity/backfill";

async function main() {
  const db = new PrismaClient();
  console.log("Backfill identitas dimulai (idempoten — jalankan berulang aman)…");
  const report = await runIdentityBackfill(db);

  console.log("-------- LAPORAN BACKFILL --------");
  console.log(`Member dibaca            : ${report.members}`);
  console.log(`Company baru             : ${report.companiesCreated} (sudah ada: ${report.companiesSkipped})`);
  console.log(`Membership baru          : ${report.membershipsCreated} (sudah ada: ${report.membershipsSkipped})`);
  console.log(`RegistryCompany dibaca   : ${report.registryTotal}`);
  console.log(`Registri tertaut nama    : ${report.registryMatched}`);
  if (report.registryUnmatchedNames.length) {
    console.log(`Registri TIDAK tertaut   : ${report.registryUnmatchedNames.join("; ")}`);
    console.log("  → keputusan penautan manual diserahkan ke petugas (tidak diasumsikan).");
  }
  console.log(`CompanyLicense disinkron : ${report.licensesSynced}`);
  console.log("-------- REKONSILIASI --------");
  const r = report.reconciliation;
  console.log(`Member=${r.members} Company=${r.companies} Membership=${r.memberships}`);
  console.log(`Selisih Company vs Member = ${r.selisihCompanyVsMember}`);
  console.log(`Selisih Membership vs Member = ${r.selisihMembershipVsMember}`);
  console.log(r.selisihCompanyVsMember === 0 && r.selisihMembershipVsMember === 0
    ? "T-09 REKONSILIASI LULUS ✅"
    : "⚠ Selisih >0 — periksa sebelum lanjut (laporan, bukan asumsi).");
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
