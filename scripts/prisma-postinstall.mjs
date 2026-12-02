/**
 * GOD-MODE LAUNCHING — postinstall cerdas: pilih schema Prisma sesuai URL.
 *
 *  • DATABASE_URL postgres:// / prisma+postgres:// (Vercel + Prisma Postgres,
 *    atau mesin operator yang menarget cloud) → generate dari
 *    prisma/schema.postgres.prisma (query engine PostgreSQL).
 *  • Selain itu (lokal/VPS/shared hosting, .env file:db/custom.db) →
 *    generate dari prisma/schema.prisma (query engine SQLite).
 *
 * Menggantikan "postinstall": "prisma generate" yang sebelumnya selalu
 * memakai schema SQLite sehingga build Vercel + Prisma Postgres gagal
 * di langkah install (P1012 protokol salah).
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd());

function readUrl() {
  const env = process.env.DATABASE_URL || "";
  if (env) return env;
  const envPath = path.join(ROOT, ".env");
  if (fs.existsSync(envPath)) {
    const m = fs.readFileSync(envPath, "utf8").match(/^DATABASE_URL=(.*)$/m);
    if (m) return m[1].trim();
  }
  return "";
}

const url = readUrl();
const isPostgres = /^(postgres|prisma\+postgres):/i.test(url);
const schema = isPostgres ? "prisma/schema.postgres.prisma" : "prisma/schema.prisma";
console.log(`▶ prisma-postinstall: generate client dari ${schema} (${isPostgres ? "PostgreSQL" : "SQLite"})`);
execSync(`npx prisma generate --schema ${schema}`, { cwd: ROOT, stdio: "inherit" });
