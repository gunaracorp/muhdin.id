/**
 * buat-admin-muhdin.mjs — buat/perbarui akun admin CMS (permintaan owner, 2026-12-14).
 *
 * KREDENSIAL TIDAK PERNAH ditulis di repo/script — selalu lewat environment:
 *   MUHDIN_ADMIN_EMAIL  (default: muhdin@muhdin.id)  ← identitas login CMS
 *   MUHDIN_ADMIN_PASS   (WAJIB)                       ← password plaintext, hanya via env
 *   MUHDIN_ADMIN_NAME   (default: MUHDIN — Super Admin)
 *
 * Peran di-set SUPER_ADMIN (tier tertinggi "god mode" — lihat src/lib/roles.ts).
 * Format hash scrypt PERSIS src/lib/auth.ts (salt 16 byte hex + scrypt 64 byte).
 * MFA: SUPER_ADMIN = peran sensitif → login pertama membuka masa tenggang
 * pendaftaran TOTP otomatis (lihat /api/auth/login + lib/roles mfaGraceDays).
 *
 * Pakai:
 *   DATABASE_URL="postgres://..." MUHDIN_ADMIN_PASS="..." npm run admin:create
 *   (tanpa DATABASE_URL → memakai SQLite lokal db/custom.db, sama dgn setup-db)
 *
 * catatan keamanan: password kuat di-generate owner sendiri; script hanya
 * menerima lewat env agar tidak pernah masuk git/riwayat shell -i.
 */
import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

// DATABASE_URL: env menang → .env → SQLite lokal (pola yang sama dgn setup-db.mjs)
let dbUrl = process.env.DATABASE_URL || "";
if (!dbUrl && existsSync(path.join(ROOT, ".env"))) {
  const m = readFileSync(path.join(ROOT, ".env"), "utf8").match(/^DATABASE_URL=(.*)$/m);
  if (m && m[1].trim()) dbUrl = m[1].trim();
}
const isSqliteLocal = !dbUrl;
if (isSqliteLocal) dbUrl = `file:${path.join(ROOT, "db", "custom.db")}`;
if (dbUrl.startsWith("file:") && !dbUrl.includes("://")) {
  // Prisma menerima path absolut file: — pastikan bentuk URL file
  const p = dbUrl.slice(5);
  if (!p.startsWith("/") && !/^[A-Za-z]:/.test(p)) dbUrl = `file:${pathToFileURL(path.join(ROOT, p)).pathname}`;
}
process.env.DATABASE_URL = dbUrl;

const email = (process.env.MUHDIN_ADMIN_EMAIL || "muhdin@muhdin.id").trim().toLowerCase();
const pass = process.env.MUHDIN_ADMIN_PASS || "";
const name = process.env.MUHDIN_ADMIN_NAME || "MUHDIN — Super Admin";
// 2026-12-15 (permintaan owner) — role akun utama + akun tambahan sekaligus:
//   MUHDIN_ADMIN_ROLE       default SUPER_ADMIN (akun utama)
//   MUHDIN_ADMIN_EXTRA      daftar email tambahan dipisah koma → role ADMIN
//   MUHDIN_ADMIN_EXTRA_ROLE default ADMIN
const role = (process.env.MUHDIN_ADMIN_ROLE || "SUPER_ADMIN").trim().toUpperCase();
const extraRole = (process.env.MUHDIN_ADMIN_EXTRA_ROLE || "ADMIN").trim().toUpperCase();
const extraEmails = (process.env.MUHDIN_ADMIN_EXTRA || "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

if (!pass) {
  console.error("[admin:create] WAJIB: MUHDIN_ADMIN_PASS=<password> lewat environment (jangan di argv/history).");
  console.error("[admin:create] contoh:  MUHDIN_ADMIN_PASS='...' npm run admin:create");
  process.exit(1);
}
if (pass.length < 10) {
  console.error("[admin:create] Password terlalu pendek — minimal 10 karakter untuk akun SUPER_ADMIN.");
  process.exit(1);
}

const salt = randomBytes(16).toString("hex");
const hash = scryptSync(pass, salt, 64).toString("hex");
const stored = `${salt}:${hash}`;

const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();

async function upsertAdmin(emailAkun, roleAkun, namaAkun) {
  const existing = await db.user.findUnique({ where: { email: emailAkun } });
  if (existing) {
    await db.user.update({
      where: { email: emailAkun },
      data: { password: stored, name: namaAkun, role: roleAkun, isActive: true },
    });
    console.log(`[admin:create] Akun DIPERBARUI  → ${emailAkun} (role ${roleAkun}, aktif)`);
  } else {
    await db.user.create({
      data: { email: emailAkun, password: stored, name: namaAkun, role: roleAkun, isActive: true },
    });
    console.log(`[admin:create] Akun DIBUAT      → ${emailAkun} (role ${roleAkun}, aktif)`);
  }
}

try {
  await upsertAdmin(email, role, name);
  for (const extra of extraEmails) {
    await upsertAdmin(extra, extraRole, extra.split("@")[0]);
  }
  console.log(`[admin:create] Login CMS: email=${email} + password dari env (tidak ditampilkan).`);
  if (role === "SUPER_ADMIN" || extraRole === "SUPER_ADMIN") {
    console.log("[admin:create] SUPER_ADMIN = tier tertinggi (god mode). Saat login pertama, aktifkan 2FA");
    console.log(`[admin:create] di menu "Keamanan Akun" sebelum masa tenggang MFA berakhir.`);
  }
} catch (e) {
  console.error("[admin:create] GAGAL:", e.message);
  process.exit(1);
} finally {
  await db.$disconnect();
}
