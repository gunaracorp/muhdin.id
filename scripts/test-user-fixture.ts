/**
 * test-user-fixture.ts — buat akun uji peran di DB sekali-pakai untuk smoke test.
 * Pemakaian: DATABASE_URL=file:/tmp/identity-lic.db bun scripts/test-user-fixture.ts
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
  console.log("Fixture akun uji siap: admin@muhdin.web.id (ADMIN), issuer@muhdin.web.id (CARD_ISSUER)");
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
