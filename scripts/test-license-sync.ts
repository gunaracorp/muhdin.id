/**
 * test-license-sync.ts — melengkapi T-03b: RegistryDoc → CompanyLicense.
 * Membuat fixture RegistryCompany + 2 dokumen di DB SEKALI-PAKAI, lalu
 * memastikan syncLicensesFromRegistry menghasilkan status pemeriksaan JUJUR.
 * Pemakaian: DATABASE_URL=file:/tmp/identity-lic.db bun scripts/test-license-sync.ts
 */
import { PrismaClient } from "@prisma/client";
import { ensureCompanyFromRegistry } from "../src/lib/identity/company";
import { syncLicensesFromRegistry } from "../src/lib/identity/license";

let pass = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) { pass++; console.log(`✅ ${name}${detail ? ` — ${detail}` : ""}`); }
  else { console.error(`❌ ${name}${detail ? ` — ${detail}` : ""}`); process.exitCode = 1; }
}

async function main() {
  const db = new PrismaClient();
  await db.registryCompany.deleteMany({});
  await db.company.deleteMany({});

  const past = new Date(Date.now() - 30 * 86400e3);
  const future = new Date(Date.now() + 200 * 86400e3);
  const reg = await db.registryCompany.create({
    data: {
      nib: "9120001112223",
      name: "PT Uji Izin Tiga",
      legalEntity: "PT",
      docs: {
        create: [
          { requirementKey: "PPIU", docNo: "UM-770/2025", issuedBy: "KemenKumham", validUntil: future },
          { requirementKey: "PPIU_AKREDITASI", docNo: "", issuedBy: "", validUntil: null },
          { requirementKey: "IATA", docNo: "IATA-90210", issuedBy: "IATA", validUntil: past },
        ],
      },
    },
    include: { docs: true },
  });

  const c = await ensureCompanyFromRegistry(db, reg);
  check("Company dari Registry", c.created && !!c.company.id, c.company.slug);
  const lic = await syncLicensesFromRegistry(db, c.company.id, reg.docs);
  check("3 izin disinkron", lic.synced === 3);

  const rows = await db.companyLicense.findMany({ where: { companyId: c.company.id } });
  const byType = Object.fromEntries(rows.map((r) => [r.type, r.verifyStatus]));
  check("Izin berlaku → VERIFIED", byType.PPIU === "VERIFIED", `PPIU=${byType.PPIU}`);
  check("Tanpa dokumen → PENDING (jujur, bukan VERIFIED)", byType.PPIU_AKREDITASI === "PENDING", `AKREDITASI=${byType.PPIU_AKREDITASI}`);
  check("Kedaluwarsa → EXPIRED", byType.IATA === "EXPIRED", `IATA=${byType.IATA}`);

  // Idempoten: jalankan ulang → tetap 3, tidak dobel.
  await syncLicensesFromRegistry(db, c.company.id, reg.docs);
  const again = await db.companyLicense.count({ where: { companyId: c.company.id } });
  check("Sinkronisasi idempoten", again === 3, `total=${again}`);

  console.log(`TOTAL: ${pass} lulus`);
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
