/**
 * test-public-profile.ts — PHASE 5 (Trust Passport 360°) di DB SEKALI-PAKAI.
 * Pemakaian: DATABASE_URL=file:/tmp/profile-test.db bun scripts/test-public-profile.ts
 * Uji: level verifikasi dari data nyata (sumber/waktu/metode/petugas), privacy
 * filter (transparansi), mask nomor, ARCHIVED → null, blok keanggotaan ≠ izin.
 */
import { PrismaClient } from "@prisma/client";
import { getPublicProfile, normalizeSettings, maskNumber, VERIFY_LABELS } from "../src/lib/identity/public-profile";

let pass = 0;
let failCount = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) { pass++; console.log(`✅ ${name}${detail ? ` — ${detail}` : ""}`); }
  else { failCount++; console.error(`❌ ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function main() {
  const db = new PrismaClient();
  await db.company.deleteMany({});
  await db.person.deleteMany({});
  await db.credential.deleteMany({});

  // Perusahaan dgn jejak sistem lama + keanggotaan aktif + izin VERIFIED
  const legacy = await db.member.create({ data: { name: "PT Andalucia (lama)", type: "BPW", city: "Jakarta", province: "DKI Jakarta", licenseNo: "LEG-001" } });
  const c1 = await db.company.create({ data: { slug: "pt-andalucia", name: "PT Andalucia Perdana Wisata", legacyMemberId: legacy.id } });
  await db.membership.create({ data: { companyId: c1.id, number: "MUM-2026-000777", category: "BKN", status: "ACTIVE", approvedAt: new Date() } });
  await db.companyLicense.create({ data: { companyId: c1.id, type: "PPIU", number: "UJI-776123", verifyStatus: "VERIFIED", checkedBy: "Petugas Uji", lastCheckedAt: new Date(), source: "registry-ppi-u", issuedBy: "Kemenag" } });
  const person = await db.person.create({ data: { fullName: "Ahmad Zaki Mubarak" } });
  await db.companyPerson.create({ data: { companyId: c1.id, personId: person.id, position: "DIREKTUR", category: "OPERASIONAL" } });

  // Perusahaan tanpa jejak lama, lisensi PENDING
  const c2 = await db.company.create({ data: { slug: "cv-baru-saja", name: "CV Baru Saja" } });
  await db.companyLicense.create({ data: { companyId: c2.id, type: "NIB", number: "812345678", verifyStatus: "PENDING" } });

  // Perusahaan ARCHIVED
  await db.company.create({ data: { slug: "pt-arsip", name: "PT Arsip", status: "ARCHIVED" } });

  const p1 = await getPublicProfile(db, "pt-andalucia");
  check("P-1 Profil ada", !!p1);
  check("P-2 Identitas legacy → VERIFIED (sumber sistem lama + metode + petugas)", p1!.verification.identity.level === "VERIFIED" && p1!.verification.identity.source.includes("lama") && !!p1!.verification.identity.method, `${p1!.verification.identity.label}`);
  check("P-3 Keanggotaan ACTIVE → VERIFIED", p1!.verification.membership?.level === "VERIFIED");
  check("P-4 Izin VERIFIED → Verified by MUHDIN + petugas tercatat", p1!.verification.licenses?.level === "VERIFIED" && p1!.verification.licenses.officer === "Petugas Uji", p1!.verification.licenses?.officer);
  check("P-5 Overall = VERIFIED (gabungan)", p1!.verification.overall.level === "VERIFIED");
  check("P-6 Blok terpisah: keanggotaan ≠ izin", p1!.membership !== null && p1!.licenses.length === 1);
  check("P-7 Nomor bertopeng (lisensi & keanggotaan)", p1!.licenses[0].numberMasked.includes("•") && p1!.membership!.numberMasked.endsWith("0777"), `${p1!.licenses[0].numberMasked} / ${p1!.membership!.numberMasked}`);
  // Person default TERSEMBUNYI (privasi) — aktifkan utk uji inisial.
  await db.company.update({ where: { id: c1.id }, data: { publicProfile: { show: { persons: true } } } });
  const p1c = await getPublicProfile(db, "pt-andalucia");
  check("P-8 Person hanya INISIAL (UU PDP data minimum)", p1c!.persons[0].initials === "AZ" && !JSON.stringify(p1c).includes("Ahmad"), p1c!.persons[0]?.initials);
  check("P-9 Stats kartu aktif terisi (default show.stats)", p1!.stats.activeCards === 0);

  // Privacy filter: sembunyikan izin & person
  await db.company.update({ where: { id: c1.id }, data: { publicProfile: { show: { licenses: false, persons: false, address: false } } } });
  const p1b = await getPublicProfile(db, "pt-andalucia");
  check("P-10 show.licenses=false → lisensi kosong & verifikasi izin null", p1b!.licenses.length === 0 && p1b!.verification.licenses === null);
  check("P-11 show.persons=false → persons kosong", p1b!.persons.length === 0 && p1b!.stats.personsShown === 0);
  check("P-12 show.address=false → provinsi kosong", p1b!.province === "");

  const p2 = await getPublicProfile(db, "cv-baru-saja");
  check("P-13 Tanpa jejak lama → identitas SELF_DECLARED", p2!.verification.identity.level === "SELF_DECLARED");
  check("P-14 Lisensi PENDING → SELF_DECLARED (bukan VERIFIED)", p2!.verification.licenses?.level === "SELF_DECLARED");
  check("P-15 Overall = SELF_DECLARED (bukan VERIFIED)", p2!.verification.overall.level === "SELF_DECLARED");

  check("P-16 ARCHIVED → null (tidak tampil publik)", (await getPublicProfile(db, "pt-arsip")) === null);
  check("P-17 slug tak dikenal → null", (await getPublicProfile(db, "tidak-ada")) === null);
  check("P-18 slug huruf besar tetap ketemu", (await getPublicProfile(db, "PT-ANDALUCIA")) !== null);

  // normalizeSettings: default aman
  const n = normalizeSettings(undefined);
  check("P-19 Default transparansi: address/persons MATI, licenses/membership/stats NYALA", !n.show.address && !n.show.persons && n.show.licenses && n.show.membership && n.show.stats);

  check("P-20 maskNumber pendek", maskNumber("AB12") === "••AB12", maskNumber("AB12"));
  check("P-21 Label level lengkap", VERIFY_LABELS.VERIFIED === "Verified by MUHDIN" && VERIFY_LABELS.SELF_DECLARED === "Self Declared");

  console.log(`\nTOTAL: ${pass} lulus, ${failCount} gagal`);
  await db.$disconnect();
  process.exit(failCount ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
