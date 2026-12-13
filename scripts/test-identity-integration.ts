/**
 * test-identity-integration.ts — T-01..T-08 (brief §27) di DB SEKALI-PAKAI.
 * Pemakaian: DATABASE_URL=file:/tmp/identity-test.db bun scripts/test-identity-integration.ts
 * Semua lewat lib identity (DI) — tanpa HTTP, tanpa menyentuh db/custom.db.
 */
import { PrismaClient } from "@prisma/client";
import { ensureCompanyFromMember, ensureCompanyFromRegistry } from "../src/lib/identity/company";
import { ensureMembershipFromMember, createMembership } from "../src/lib/identity/membership";
import { createPerson, createRelationship, approveRelationship, endRelationship } from "../src/lib/identity/relationship";
import { syncLicensesFromRegistry } from "../src/lib/identity/license";
import { runIdentityBackfill } from "../src/lib/identity/backfill";

let pass = 0;
let failCount = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    pass++;
    console.log(`✅ ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failCount++;
    console.error(`❌ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function main() {
  const db = new PrismaClient();

  // ---------- T-01: Perusahaan BPW mendaftar (adapter dari Member) ----------
  const bpw = await db.member.findFirst({ where: { type: { contains: "BPW" } } })
    ?? await db.member.findFirst();
  const c1 = await ensureCompanyFromMember(db, bpw!);
  check("T-01 Company dari Member", !!c1.company.id, `slug=${c1.company.slug}`);

  // Idempoten: panggil ulang → tidak buat baru.
  const c1b = await ensureCompanyFromMember(db, bpw!);
  check("T-01b Idempoten", c1b.created === false && c1b.company.id === c1.company.id);

  // ---------- T-02/T-03: PPIU & PIHK mendaftar ----------
  const ppiuMember = await db.member.findFirst({ where: { type: { contains: "PPIU" } } });
  const c2 = ppiuMember ? await ensureCompanyFromMember(db, ppiuMember) : null;
  check("T-02 PPIU adapter", !!c2 && !!c2.company.id, c2?.company.slug ?? "(tidak ada member PPIU demo — wajar di data demo)");

  // ---------- T-04: SATU perusahaan punya DUA kategori (BPW + PPIU) ----------
  const mBPW = await createMembership(db, { holderKind: "COMPANY", companyId: c1.company.id, category: "BPW", approved: true });
  const mPPIU = await createMembership(db, { holderKind: "COMPANY", companyId: c1.company.id, category: "PPIU" });
  const companyCount = await db.company.count({ where: { name: c1.company.name } });
  const membershipsOfC1 = await db.membership.count({ where: { companyId: c1.company.id } });
  check("T-04 Satu Company dua Membership", companyCount === 1 && membershipsOfC1 === 2,
    `${mBPW.number} ACTIVE + ${mPPIU.number} PENDING (bukan dua perusahaan)`);

  // ---------- T-05: tiga kategori sekaligus ----------
  const mPIHK = await createMembership(db, { holderKind: "COMPANY", companyId: c1.company.id, category: "PIHK" });
  const three = await db.membership.count({ where: { companyId: c1.company.id } });
  check("T-05 Tiga kategori satu perusahaan", three === 3 && !!mPIHK.number);

  // ---------- T-06: satu person dua afiliasi perusahaan ----------
  const p = await createPerson(db, { fullName: "Budi Santoso (uji)", email: "budi@test.local" });
  const company2 = c2?.company ?? c1.company;
  const r1 = await createRelationship(db, { companyId: c1.company.id, personId: p.id, position: "DIREKTUR", autoApprove: true, approvedBy: "tester" });
  const r2 = await createRelationship(db, { companyId: company2.id, personId: p.id, position: "PIC", autoApprove: true, approvedBy: "tester" });
  const aff = await db.companyPerson.count({ where: { personId: p.id, status: "ACTIVE" } });
  check("T-06 Person dua afiliasi", aff === 2);

  // ---------- T-07: Direktur keluar → ENDED, person tetap ada ----------
  const ended = await endRelationship(db, r1.id);
  const personStill = await db.person.findUnique({ where: { id: p.id } });
  const relHist = await db.companyPerson.count({ where: { personId: p.id } });
  check("T-07 Relasi berakhir tersimpan", ended.status === "ENDED" && !!ended.endDate && !!personStill && relHist === 2,
    `status=${ended.status}, histori=${relHist}`);

  // ---------- T-08: Penanggung jawab diganti (baru menunggu → disetujui) ----------
  const pjOld = r2; // PIC lama diganti
  const pjNew = await createRelationship(db, { companyId: company2.id, personId: p.id, position: "PENANGGUNG_JAWAB" });
  check("T-08a Baru menunggu persetujuan", pjNew.status === "PENDING_APPROVAL");
  const pjApproved = await approveRelationship(db, pjNew.id, "Tester");
  await endRelationship(db, pjOld.id);
  const activeNow = await db.companyPerson.findFirst({ where: { personId: p.id, status: "ACTIVE" } });
  check("T-08b Penggantian penanggung jawab", pjApproved.status === "ACTIVE" && activeNow?.position === "PENANGGUNG_JAWAB");

  // ---------- T-03 bonus: sinkron izin dari RegistryDoc ----------
  const reg = await db.registryCompany.findFirst({ include: { docs: true } });
  if (reg) {
    const regCompany = await ensureCompanyFromRegistry(db, reg);
    const lic = await syncLicensesFromRegistry(db, regCompany.company.id, reg.docs);
    check("T-03b CompanyLicense dari RegistryDoc", lic.synced === reg.docs.length, `${lic.synced} izin disinkron`);
  } else {
    console.log("ℹ T-03b dilewati — RegistryCompany demo kosong (kondisi dev DB, bukan kegagalan).");
  }

  // ---------- T-09: Backfill idempoten + rekonsiliasi ----------
  const run1 = await runIdentityBackfill(db);
  const run2 = await runIdentityBackfill(db);
  const r = run2.reconciliation;
  check("T-09a Backfill idempoten", run2.companiesCreated === 0 && run2.membershipsCreated === 0,
    `run1: +${run1.companiesCreated} company, +${run1.membershipsCreated} membership`);
  check("T-09b Rekonsiliasi", r.selisihCompanyVsMember === 0 && r.selisihMembershipVsMember === 0,
    `Member=${r.members} Company=${r.companies} Membership=${r.memberships}`);

  // ---------- Kartu lama tidak tersentuh (kompatibilitas) ----------
  const cards = await db.memberCard.count();
  const ledger = await db.pointLedger.count();
  console.log(`ℹ Kompatibilitas: MemberCard=${cards}, PointLedger=${ledger} (tabel lama utuh, belum diisi demo).`);

  console.log(`\nTOTAL: ${pass} lulus, ${failCount} gagal`);
  await db.$disconnect();
  process.exit(failCount ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
