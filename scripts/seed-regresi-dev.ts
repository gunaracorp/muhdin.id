/**
 * seed-regresi-dev.ts — fixture kartu KTA & lisensi untuk REGRESI dev
 * (idempoten). Db dev fresh tidak membawa kartu/lisensi demo; smoke P2–P4
 * bergantung padanya (verify KTA lama, backfill idempoten ≥11 bayangan, PATCH
 * lisensi). Kartu diterbitkan lewat jalur resmi issueCardForMember (ledger +
 * referral terisi). Hanya untuk DB dev.
 */
import { PrismaClient } from "@prisma/client";
import { issueCardForMember } from "../src/lib/membership";

const db = new PrismaClient();

async function main() {
  const members = await db.member.findMany({ where: { status: "TERVERIFIKASI" }, orderBy: { createdAt: "asc" } });
  let created = 0;
  for (const m of members) {
    const has = await db.memberCard.findUnique({ where: { memberId: m.id } });
    if (has) continue;
    await issueCardForMember(m.id);
    created += 1;
  }

  // Lisensi uji untuk company pertama (T-G3 PATCH license).
  const company = await db.company.findFirst({ orderBy: { createdAt: "asc" } });
  let licenseCreated = 0;
  if (company) {
    const lic = await db.companyLicense.count({ where: { companyId: company.id } });
    if (lic === 0) {
      await db.companyLicense.createMany({
        data: [
          { companyId: company.id, type: "PPIU", number: "UJI-REG-LIC-PPIU-0001", verifyStatus: "PENDING" },
          { companyId: company.id, type: "BPW", number: "UJI-REG-LIC-BPW-0001", verifyStatus: "PENDING" },
        ],
      });
      licenseCreated = 2;
    }
  }

  const cards = await db.memberCard.count();
  console.log(`Fixture regresi: kartu diterbitkan=${created} (total ${cards}), lisensi dibuat=${licenseCreated}`);
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
