/**
 * seed-tripops-uji.ts — fixture PHASE 9: Event & Travel Ops (idempoten).
 *   • Member uji ×2 + MemberCard (90010: 500 poin; 90011: 777 poin — asersi
 *     guardrail "poin ≠ izin")
 *   • Credential PERSON ACTIVE (MUH-PROF-2026-900001) + ACTIVE tertaut kartu
 *     poin 777 (900002, akan DISUSPENSI saat smoke T-8) + SUSPENDED (900003)
 *   • PilgrimCard ACTIVE (MHD-JM-2026-90001) + SUSPENDED (90002)
 *   • Event UJI utama + Event UJI kedua (uji WRONG_EVENT)
 *   • TourPackage UJI + TravelGroup UJI (bahan Trip Operator Pass)
 * Hanya untuk DB dev.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const EMAIL = "uji-tripops@muhdin.web.id";

async function main() {
  // ---- bersihkan fixture lama (pass dulu → scan cascade, lalu identitas) ----
  await db.eventPass.deleteMany({ where: { code: { startsWith: "MHD-EVP-2026-" } } });
  await db.tripOperatorPass.deleteMany({ where: { code: { startsWith: "MHD-TOP-2026-" } } });
  await db.passScan.deleteMany({ where: { passCode: { startsWith: "MHD-EVP-2026-9" } } });
  await db.passScan.deleteMany({ where: { passCode: { startsWith: "MHD-TOP-2026-9" } } });
  await db.credential.deleteMany({ where: { cardNo: { startsWith: "MUH-PROF-2026-90" } } });
  await db.pilgrimCard.deleteMany({ where: { cardNo: { startsWith: "MHD-JM-2026-90" } } });
  await db.memberCard.deleteMany({ where: { cardNo: { in: ["KTA-2026-90010", "KTA-2026-90011"] } } });
  await db.member.deleteMany({ where: { email: EMAIL } });
  await db.person.deleteMany({ where: { email: EMAIL } });
  await db.event.deleteMany({ where: { title: { startsWith: "UJI Event Trip Ops" } } });
  await db.tourPackage.deleteMany({ where: { slug: "uji-paket-p9" } });
  await db.travelGroup.deleteMany({ where: { code: "MHD-GR-UJI9" } });

  // ---- member + kartu poin (ASERSI GUARDRAIL: poin tetap, izin berubah) ----
  const m1 = await db.member.create({
    data: { name: "Uji Trip Ops Operator", type: "PPIU", city: "Bandung", province: "Jawa Barat", licenseNo: "UJI-LIC-9", email: EMAIL, status: "TERVERIFIKASI" },
  });
  await db.memberCard.create({ data: { cardNo: "KTA-2026-90010", memberId: m1.id, tier: "KLASIK", points: 500, status: "ACTIVE", referralCode: "UJI9A" } });
  const m2 = await db.member.create({
    data: { name: "Uji Trip Ops Kedua", type: "BPW", city: "Bandung", province: "Jawa Barat", licenseNo: "UJI-LIC-9B", email: "uji-tripops2@muhdin.web.id", status: "TERVERIFIKASI" },
  });
  const card777 = await db.memberCard.create({ data: { cardNo: "KTA-2026-90011", memberId: m2.id, tier: "KLASIK", points: 777, status: "ACTIVE", referralCode: "UJI9B" } });

  // ---- person + credentials ----
  const p1 = await db.person.create({ data: { fullName: "Uji Trip Ops Jamaah", email: EMAIL, status: "ACTIVE" } });
  const p2 = await db.person.create({ data: { fullName: "Uji Trip Ops Guardrail", email: "uji-tripops2@muhdin.web.id", status: "ACTIVE" } });
  await db.credential.create({ data: { typeCode: "PROFESSIONAL", holderKind: "PERSON", personId: p1.id, cardNo: "MUH-PROF-2026-900001", status: "ACTIVE" } });
  await db.credential.create({ data: { typeCode: "PROFESSIONAL", holderKind: "PERSON", personId: p2.id, legacyCardId: card777.id, cardNo: "MUH-PROF-2026-900002", status: "ACTIVE" } });
  await db.credential.create({ data: { typeCode: "PROFESSIONAL", holderKind: "PERSON", personId: p2.id, cardNo: "MUH-PROF-2026-900003", status: "SUSPENDED" } });

  // ---- kartu jamaah ----
  await db.pilgrimCard.create({ data: { cardNo: "MHD-JM-2026-90001", fullName: "Uji Trip Ops Jamaah", phone: "081200000009", type: "JAMAAH", memberId: m1.id, groupName: "UJI Rombongan P9", status: "ACTIVE", issuedBy: "UJI" } });
  await db.pilgrimCard.create({ data: { cardNo: "MHD-JM-2026-90002", fullName: "Uji Jamaah Tahan", phone: "081200000008", type: "JAMAAH", memberId: m1.id, groupName: "UJI Rombongan P9", status: "SUSPENDED", issuedBy: "UJI" } });

  // ---- event + paket + rombongan ----
  const ev1 = await db.event.create({ data: { title: "UJI Event Trip Ops P9", description: "Event uji PHASE 9", location: "UJI Hall Bandung", startsAt: new Date(Date.now() + 86400e3), category: "Kegiatan" } });
  await db.event.create({ data: { title: "UJI Event Trip Ops P9 - Sesi Dua", description: "Event kedua uji WRONG_EVENT", location: "UJI Hall Jakarta", startsAt: new Date(Date.now() + 2 * 86400e3), category: "Pelatihan" } });
  const pkg = await db.tourPackage.create({ data: { memberId: m1.id, title: "UJI Paket Trip Ops P9", type: "UMROH", city: "Bandung", description: "Paket uji PHASE 9", price: 1000, durationDays: 9, slots: 40, status: "PUBLISHED", slug: "uji-paket-p9" } });
  await db.travelGroup.create({ data: { code: "MHD-GR-UJI9", name: "UJI Rombongan P9", packageId: pkg.id, marshalName: "Uji Marshal", marshalPhone: "081200000007", status: "ACTIVE" } });

  console.log(`Fixture PHASE 9 siap: 2 member (poin 500/777), 3 credential (2 aktif, 1 suspensi), 2 kartu jamaah, 2 event (${ev1.id.slice(0, 6)}…), 1 paket, 1 rombongan`);
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
