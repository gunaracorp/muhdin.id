/**
 * seed-benefit-uji.ts — fixture PHASE 8: Benefit & Business Network.
 * Membuat (idempoten — fixture lama dihapus dulu):
 *   • Member + MemberCard aktif (500 poin, KLASIK) untuk taut via email person
 *   • Person + Credential PERSON ACTIVE (MUH-PROF-2026-800001) — taut via email
 *   • Credential COMPANY ACTIVE (MUH-BPW-2026-800002) — taut via legacyCardId
 *     ke kartu kedua (200 poin)
 *   • Credential PERSON SUSPENDED (MUH-PROF-2026-800003) — kartu tertaut (tes pakai)
 *   • Credential PERSON ACTIVE tanpa jalur taut (MUH-PROF-2026-800004)
 *   • MerchantPartner: KULINER Bandung KLASIK, HOTEL Bandung PLATINUM,
 *     RITEL Jakarta KLASIK (bahan filter directory)
 *   • Benefit aktif pointsCost 100
 *   • Certificate VALID (enrollment COMPLETED skor 90 ≥ pass) + sertifikat
 *     ANOMALI tanpa jejak enrollment
 * Hanya untuk DB dev.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const EMAIL = "uji-benefit@muhdin.web.id";

async function main() {
  // ---- bersihkan fixture lama ----
  const oldCreds = await db.credential.findMany({ where: { cardNo: { startsWith: "MUH-PROF-2026-8000" } }, select: { id: true } });
  for (const c of oldCreds) await db.credential.delete({ where: { id: c.id } }).catch(() => {});
  await db.credential.deleteMany({ where: { cardNo: "MUH-BPW-2026-800002" } });
  await db.memberCard.deleteMany({ where: { cardNo: { in: ["KTA-2026-90001", "KTA-2026-90002"] } } });
  await db.member.deleteMany({ where: { email: EMAIL } });
  await db.person.deleteMany({ where: { email: EMAIL } });
  await db.merchantPartner.deleteMany({ where: { name: { startsWith: "UJI Merchant" } } });
  await db.benefit.deleteMany({ where: { title: "UJI Diskon Hotel Makkah" } });
  await db.certificate.deleteMany({ where: { code: { startsWith: "SERT-2026-800000" } } });
  await db.academyEnrollment.deleteMany({ where: { email: EMAIL } });
  await db.academyCourse.deleteMany({ where: { slug: "uji-manasik-dasar-p8" } });

  // ---- member + 2 kartu poin ----
  const member = await db.member.create({
    data: { name: "Uji Benefit Person", type: "PPIU", city: "Bandung", province: "Jawa Barat", licenseNo: "UJI-LIC-8", email: EMAIL, status: "TERVERIFIKASI" },
  });
  const card1 = await db.memberCard.create({ data: { cardNo: "KTA-2026-90001", memberId: member.id, tier: "KLASIK", points: 500, status: "ACTIVE", referralCode: "UJI8A" } });
  const member2 = await db.member.create({
    data: { name: "Uji Benefit Company", type: "BPW", city: "Bandung", province: "Jawa Barat", licenseNo: "UJI-LIC-8B", email: "uji-company@muhdin.web.id", status: "TERVERIFIKASI" },
  });
  const card2 = await db.memberCard.create({ data: { cardNo: "KTA-2026-90002", memberId: member2.id, tier: "KLASIK", points: 200, status: "ACTIVE", referralCode: "UJI8B" } });

  // ---- person + credentials ----
  const person = await db.person.create({ data: { fullName: "Uji Benefit Person", email: EMAIL, status: "ACTIVE" } });
  const company = await db.company.findFirst({ orderBy: { createdAt: "asc" } });
  await db.credential.create({
    data: { typeCode: "PROFESSIONAL", holderKind: "PERSON", personId: person.id, cardNo: "MUH-PROF-2026-800001", status: "ACTIVE" },
  });
  await db.credential.create({
    data: { typeCode: "BPW", holderKind: "COMPANY", companyId: company?.id ?? null, legacyCardId: card2.id, cardNo: "MUH-BPW-2026-800002", status: "ACTIVE" },
  });
  await db.credential.create({
    data: { typeCode: "PROFESSIONAL", holderKind: "PERSON", personId: person.id, legacyCardId: card1.id, cardNo: "MUH-PROF-2026-800003", status: "SUSPENDED" },
  });
  await db.credential.create({
    data: { typeCode: "PROFESSIONAL", holderKind: "PERSON", cardNo: "MUH-PROF-2026-800004", status: "ACTIVE" },
  });

  // ---- merchant + benefit ----
  await db.merchantPartner.createMany({
    data: [
      { name: "UJI Merchant Kopi Amanah", category: "KULINER", discountText: "Diskon 10% kopi", city: "Bandung", address: "Jl. Uji No. 1", phone: "081200000001", minTier: "KLASIK", description: "Kedai kopi mitra uji PHASE 8" },
      { name: "UJI Merchant Platinum Hotel", category: "HOTEL", discountText: "Diskon 20% kamar", city: "Bandung", address: "Jl. Uji No. 2", phone: "081200000002", minTier: "PLATINUM", description: "Hotel mitra tier atas uji" },
      { name: "UJI Merchant Retail Jakarta", category: "RITEL", discountText: "Diskon 5% perlengkapan", city: "Jakarta", address: "Jl. Uji No. 3", phone: "081200000003", minTier: "KLASIK", description: "Ritel mitra uji kota lain" },
    ],
  });
  await db.benefit.create({
    data: { title: "UJI Diskon Hotel Makkah", partnerName: "Hotel Zamzam Uji", category: "HOTEL", description: "Benefit uji PHASE 8", discountText: "Diskon 15%", pointsCost: 100 },
  });

  // ---- Academy: kursus + enrollment COMPLETED + sertifikat VALID ----
  await db.academyCourse.create({
    data: { slug: "uji-manasik-dasar-p8", title: JSON.stringify({ id: "Uji Manasik Dasar P8", en: "Basic Uji", ar: "اختبار" }), summary: JSON.stringify({ id: "Kursus uji", en: "Test", ar: "اختبار" }), category: "MANASIK", passScore: 70, rewardPoints: 30, modules: 2, quiz: "[]" },
  });
  const certValid = await db.certificate.create({
    data: { code: "SERT-2026-80000001", holderName: "Uji Benefit Person", courseSlug: "uji-manasik-dasar-p8", courseTitle: JSON.stringify({ id: "Uji Manasik Dasar P8" }), score: 90 },
  });
  await db.academyEnrollment.create({
    data: { courseSlug: "uji-manasik-dasar-p8", name: "Uji Benefit Person", email: EMAIL, score: 90, status: "COMPLETED", certificateId: certValid.id, completedAt: new Date() },
  });
  await db.certificate.create({
    data: { code: "SERT-2026-80000002", holderName: "Palsu Tanpa Jejak", courseSlug: "uji-manasik-dasar-p8", courseTitle: "Tidak ada enrollment", score: 95 },
  });

  console.log("Fixture PHASE 8 siap: 2 kartu poin, 4 credential, 3 merchant, 1 benefit, 2 sertifikat (1 valid, 1 anomali)");
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
