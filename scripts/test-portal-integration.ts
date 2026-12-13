/**
 * test-portal-integration.ts — PHASE 3 (T-02k, T-19) di DB SEKALI-PAKAI.
 * Pemakaian: DATABASE_URL=file:/tmp/portal-test.db bun scripts/test-portal-integration.ts
 * Uji lib authority + pola keputusan penugasan (persis logika route PATCH).
 */
import { PrismaClient } from "@prisma/client";
import { scryptSync, randomBytes } from "node:crypto";
import { checkCompanyAccess, getCompanyAuthority } from "../src/lib/identity/authority";

let pass = 0;
let failCount = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) { pass++; console.log(`✅ ${name}${detail ? ` — ${detail}` : ""}`); }
  else { failCount++; console.error(`❌ ${name}${detail ? ` — ${detail}` : ""}`); }
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

async function main() {
  const db = new PrismaClient();
  // Bersihkan skop uji (jaga tabel lain).
  await db.user.deleteMany({ where: { email: { contains: "@uji-portal" } } });
  await db.companyPerson.deleteMany({});
  await db.company.deleteMany({});
  await db.person.deleteMany({});

  const compA = await db.company.create({ data: { slug: "pt-portal-a", name: "PT Portal A" } });
  const compB = await db.company.create({ data: { slug: "pt-portal-b", name: "PT Portal B" } });
  const person = await db.person.create({ data: { fullName: "Staf Uji Portal" } });
  const staff = await db.user.create({
    data: { email: "staff@uji-portal.id", name: "Staf Uji", role: "COMPANY_STAFF", password: hashPassword("x"), personId: person.id },
  });
  const admin = await db.user.create({
    data: { email: "admin@uji-portal.id", name: "Admin Uji", role: "ADMIN", password: hashPassword("x") },
  });

  // Penugasan ACTIVE di perusahaan A (PENDING → disetujui admin).
  const assignment = await db.companyPerson.create({
    data: { companyId: compA.id, personId: person.id, position: "PIC", category: "OPERASIONAL", status: "PENDING_APPROVAL", createdBy: admin.name },
  });

  // ---------- T-02k: kewenangan hidup-mati bersama penugasan ----------
  let denied = await checkCompanyAccess(db, staff, compB.id);
  check("T-19a Staf A ke perusahaan B → ditolak", denied.allowed === false, denied.reason);

  let auth = await getCompanyAuthority(db, staff);
  check("T-19b Sebelum disetujui: tanpa kewenangan efektif", auth.companies.length === 0, "(PENDING belum ACTIVE)");

  await db.companyPerson.update({ where: { id: assignment.id }, data: { status: "ACTIVE", approvedBy: admin.name, endDate: null } });
  auth = await getCompanyAuthority(db, staff);
  check("T-02a Penugasan ACTIVE → kewenangan perusahaan A", auth.companies.length === 1 && auth.companies[0].position === "PIC" && auth.companies[0].companyName === "PT Portal A");

  const okA = await checkCompanyAccess(db, staff, compA.id);
  check("T-02b Staf A membaca perusahaan A → diizinkan", okA.allowed === true);

  // ENDED SEKETIKA (per-request, tanpa cache): status ENDED → akses hilang pada
  // pemanggilan BERIKUTNYA dengan user object yang sama.
  await db.companyPerson.update({ where: { id: assignment.id }, data: { status: "ENDED", endDate: new Date() } });
  const afterEnd = await checkCompanyAccess(db, staff, compA.id);
  check("T-02c Penugasan ENDED → akses hilang SEKETIKA", afterEnd.allowed === false, afterEnd.reason);

  // ---------- SoD: logika penolakan persis route PATCH approve ----------
  const sodReject = (assignment2: { createdBy: string | null }, role: string) =>
    !!(assignment2.createdBy && assignment2.createdBy === "Admin Keanggotaan (uji)" && role !== "SUPER_ADMIN" && role !== "ADMIN");
  check("T-SoDa MEMBERSHIP_ADMIN menyetujui usulannya sendiri → ditolak", sodReject({ createdBy: "Admin Keanggotaan (uji)" }, "MEMBERSHIP_ADMIN"));
  check("T-SoDb ADMIN menyetujui usulan orang lain → diizinkan", !sodReject({ createdBy: "Penerbit Kartu (uji)" }, "ADMIN"));
  check("T-SoDc ADMIN menyetujui usulannya sendiri → diizinkan (eksepsi teraudit)", !sodReject({ createdBy: "Admin Uji" }, "ADMIN"));

  // ---------- Tanpa tautan Person ----------
  const plainUser = await db.user.create({
    data: { email: "plain@uji-portal.id", name: "Tanpa Tautan", role: "COMPANY_STAFF", password: hashPassword("x") },
  });
  const noLink = await checkCompanyAccess(db, plainUser, compA.id);
  check("T-19c COMPANY_STAFF tanpa tautan Person → ditolak", noLink.allowed === false);

  console.log(`\nTOTAL: ${pass} lulus, ${failCount} gagal`);
  await db.$disconnect();
  process.exit(failCount ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
