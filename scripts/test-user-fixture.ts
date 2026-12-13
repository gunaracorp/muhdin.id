/**
 * test-user-fixture.ts — buat akun uji peran di DB sekali-pakai untuk smoke test.
 * Pemakaian: DATABASE_URL=file:/tmp/identity-lic.db bun scripts/test-user-fixture.ts
 *
 * PHASE 3 tambahan: staff@muhdin.web.id (COMPANY_STAFF) tertaut ke Person yang
 * bertugas di perusahaan pertama (ACTIVE) — dipakai uji T-02k (ENDED → akses
 * hilang) dan T-19 (perusahaan lain → 403).
 */
import { PrismaClient } from "@prisma/client";
import { scryptSync, randomBytes } from "node:crypto";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

async function main() {
  const db = new PrismaClient();
  const pass = hashPassword("muhdin2026");
  await db.user.upsert({
    where: { email: "issuer@muhdin.web.id" },
    update: { password: pass, role: "CARD_ISSUER", isActive: true },
    create: { email: "issuer@muhdin.web.id", name: "Penerbit Kartu (uji)", role: "CARD_ISSUER", password: pass },
  });
  await db.user.upsert({
    where: { email: "admin@muhdin.web.id" },
    update: { password: pass, isActive: true },
    create: { email: "admin@muhdin.web.id", name: "Administrator MUHDIN", role: "ADMIN", password: pass },
  });
  // PHASE 3 — akun penyetuju keanggotaan (untuk uji SoD: pengusul ≠ penyetuju).
  await db.user.upsert({
    where: { email: "memadmin@muhdin.web.id" },
    update: { password: pass, role: "MEMBERSHIP_ADMIN", isActive: true },
    create: { email: "memadmin@muhdin.web.id", name: "Admin Keanggotaan (uji)", role: "MEMBERSHIP_ADMIN", password: pass },
  });
  // Akun SUPER_ADMIN (membaca log audit — /api/audit khusus SUPER_ADMIN).
  await db.user.upsert({
    where: { email: "super@muhdin.web.id" },
    update: { password: pass, role: "SUPER_ADMIN", isActive: true },
    create: { email: "super@muhdin.web.id", name: "Super Admin (uji)", role: "SUPER_ADMIN", password: pass },
  });

  // PHASE 3 — staf perusahaan: Person di perusahaan pertama, penugasan ACTIVE.
  const company = await db.company.findFirst({ orderBy: { createdAt: "asc" } });
  if (company) {
    const person = await db.person.upsert({
      where: { id: "person-staff-uji" },
      update: { status: "ACTIVE" },
      create: {
        id: "person-staff-uji",
        fullName: "Staf Portal (uji)",
        email: "staff@muhdin.web.id",
        companies: {
          create: {
            companyId: company.id,
            position: "STAFF",
            category: "OPERASIONAL",
            status: "ACTIVE",
            createdBy: "fixture",
          },
        },
      },
    });
    // Pastikan penugasan ADA & AKTIF (idempoten bila person sudah eksis).
    const existing = await db.companyPerson.findFirst({
      where: { personId: person.id, companyId: company.id },
    });
    if (!existing) {
      await db.companyPerson.create({
        data: { companyId: company.id, personId: person.id, position: "STAFF", category: "OPERASIONAL", status: "ACTIVE", createdBy: "fixture" },
      });
    } else if (existing.status !== "ACTIVE") {
      await db.companyPerson.update({ where: { id: existing.id }, data: { status: "ACTIVE", endDate: null } });
    }
    await db.user.upsert({
      where: { email: "staff@muhdin.web.id" },
      update: { password: pass, role: "COMPANY_STAFF", isActive: true, personId: person.id },
      create: { email: "staff@muhdin.web.id", name: "Staf Portal (uji)", role: "COMPANY_STAFF", password: pass, personId: person.id },
    });
    console.log(`Fixture staf siap: staff@muhdin.web.id (COMPANY_STAFF) → Person di ${company.name}`);
  } else {
    console.log("Tidak ada Company di DB — fixture staf dilewati (jalankan backfill identitas dulu).");
  }
  console.log("Fixture akun uji siap: admin@muhdin.web.id (ADMIN), issuer@muhdin.web.id (CARD_ISSUER), memadmin@muhdin.web.id (MEMBERSHIP_ADMIN)");
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
