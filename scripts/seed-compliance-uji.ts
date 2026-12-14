/**
 * seed-compliance-uji.ts — fixture PHASE 7: dokumen registri dengan masa
 * berlaku bervariasi untuk menguji tier pengingat 90/60/30/14/7/LEWAT.
 * Idempoten: dokumen uji (docNo "UJI-TIER-*") dihapus lalu dibuat ulang.
 * Hanya untuk DB dev.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const D = 86_400_000;
const now = Date.now();

async function main() {
  // Registri kosong (db dev fresh) → buat perusahaan uji idempoten (upsert by NIB).
  let company = await db.registryCompany.findFirst({ orderBy: { createdAt: "asc" } });
  if (!company) {
    company = await db.registryCompany.upsert({
      where: { nib: "UJI-NIB-0001" },
      update: {},
      create: {
        nib: "UJI-NIB-0001",
        name: "PT Uji Kepatuhan Andalan",
        legalEntity: "PT",
        city: "Jakarta",
        province: "DKI Jakarta",
      },
    });
    await db.registryCompany.upsert({
      where: { nib: "UJI-NIB-0002" },
      update: {},
      create: { nib: "UJI-NIB-0002", name: "CV Uji Kepatuhan Sekunder", legalEntity: "CV", city: "Bandung", province: "Jawa Barat" },
    });
  }

  await db.registryDoc.deleteMany({ where: { docNo: { startsWith: "UJI-TIER-" } } });
  // Bersihkan jejak pengingat uji sebelumnya agar sweep smoke menguji "pertama"
  // (entityId pengingat = companyId perusahaan uji).
  const ujiIds = (await db.registryCompany.findMany({ where: { nib: { startsWith: "UJI-NIB-" } }, select: { id: true } })).map((c) => c.id);
  await db.auditLog.deleteMany({
    where: { action: "COMPLIANCE_REMINDER", entity: "RegistryCompany", entityId: { in: ujiIds } },
  });

  const tiers: Array<[string, number | null]> = [
    ["UJI-TIER-LEWAT", -10],   // lewat 10 hari  → LEWAT
    ["UJI-TIER-D7", 5],        // 5 hari lagi    → D7
    ["UJI-TIER-D30", 20],      // 20 hari lagi   → D30
    ["UJI-TIER-D60", 45],      // 45 hari lagi   → D60
    ["UJI-TIER-D90", 80],      // 80 hari lagi   → D90
    ["UJI-TIER-AMAN", 120],    // 120 hari lagi  → AMAN
    ["UJI-TIER-TANPA-TANGGAL", null], // guardrail: tidak diperingatkan
  ];
  for (const [docNo, days] of tiers) {
    await db.registryDoc.create({
      data: {
        companyId: company.id,
        requirementKey: "NIB",
        docNo,
        issuedBy: "Fixture PHASE 7",
        validUntil: days === null ? null : new Date(now + days * D),
      },
    });
  }
  console.log(`Fixture kepatuhan: 7 dokumen uji di perusahaan ${company.name} (${company.id})`);
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
