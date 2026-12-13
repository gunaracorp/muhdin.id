/**
 * backfill-credentials.ts — CLI backfill kartu lama → Credential bayangan (M4).
 * Pemakaian: DATABASE_URL=file:db/custom.db bun scripts/backfill-credentials.ts
 * Idempoten; laporan rekonsiliasi dicetak penuh (angka nyata).
 */
import { PrismaClient } from "@prisma/client";
import { runCredentialBackfill } from "../src/lib/credential/backfill";

async function main() {
  const db = new PrismaClient();
  console.log("Backfill kartu (M4) dimulai (idempoten — jalankan berulang aman)…");
  const r = await runCredentialBackfill(db);

  console.log("-------- LAPORAN BACKFILL KARTU --------");
  console.log(`MemberCard dibaca        : ${r.cards}`);
  console.log(`Credential bayangan baru : ${r.shadowsCreated} (sudah ada: ${r.shadowsSkipped})`);
  console.log("-------- REKONSILIASI --------");
  const x = r.reconciliation;
  console.log(`MemberCard=${x.memberCards} Credential=${x.credentials} (legacy=${x.credentialsWithLegacyCard})`);
  console.log(`Selisih bayangan vs kartu lama = ${x.selisihShadowVsCard}`);
  console.log(x.selisihShadowVsCard === 0
    ? "REKONSILIASI KARTU LULUS ✅ (1 kartu lama = 1 bayangan)"
    : "⚠ Selisih >0 — periksa sebelum lanjut.");
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
