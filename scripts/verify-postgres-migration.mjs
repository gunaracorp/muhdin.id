/**
 * VERIFIKASI MIGRASI — bandingkan jumlah baris per model: SQLite lokal vs PostgreSQL cloud.
 *
 * Dipakai setelah scripts/migrate-sqlite-to-postgres.mjs untuk memastikan TIDAK ADA
 * model yang tertinggal. Exit code 1 bila ada selisih.
 *
 * Cara pakai:
 *   DATABASE_URL="postgres://…" node scripts/verify-postgres-migration.mjs
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/z/my-project";

let PG_URL = process.env.DATABASE_URL || "";
if (!PG_URL) {
  console.error("✗ Set DATABASE_URL ke koneksi PostgreSQL tujuan.");
  process.exit(1);
}

let SQLITE_URL = process.env.SQLITE_URL || "";
if (!SQLITE_URL) {
  const envPath = path.join(ROOT, ".env");
  const m = fs.readFileSync(envPath, "utf8").match(/^DATABASE_URL=(.*)$/m);
  if (m) SQLITE_URL = m[1].trim();
}
if (!SQLITE_URL || !SQLITE_URL.startsWith("file:")) {
  console.error("✗ Tidak menemukan URL SQLite sumber.");
  process.exit(1);
}

const PG_DIR = path.join(ROOT, "node_modules/.prisma-client-pg-verify");
const SQLITE_DIR = path.join(ROOT, "node_modules/.prisma-client-sqlite-verify");
const SCHEMA_PG_TMP = path.join(ROOT, "prisma/schema.verify-pg.prisma");
const SCHEMA_SQLITE_TMP = path.join(ROOT, "prisma/schema.verify-sqlite.prisma");

function generateWithOutput(baseSchemaPath, outDir, tmpPath) {
  const base = fs.readFileSync(baseSchemaPath, "utf8");
  const patched = base.replace(
    /generator\s+client\s*\{/,
    (m) => `${m}\n  output    = "${outDir}"`
  );
  fs.writeFileSync(tmpPath, patched);
  try {
    execSync(`npx prisma generate --schema "${tmpPath}"`, { cwd: ROOT, stdio: "pipe" });
  } finally {
    fs.rmSync(tmpPath, { force: true });
  }
}

console.log("▶ Generate dua klien verifikasi (PostgreSQL + SQLite)…");
generateWithOutput(path.join(ROOT, "prisma/schema.postgres.prisma"), PG_DIR, SCHEMA_PG_TMP);
generateWithOutput(path.join(ROOT, "prisma/schema.prisma"), SQLITE_DIR, SCHEMA_SQLITE_TMP);

const pgMod = await import(path.join(PG_DIR, "index.js"));
const sqliteMod = await import(path.join(SQLITE_DIR, "index.js"));
const PgClient = pgMod.PrismaClient ?? pgMod.default?.PrismaClient;
const SqliteClient = sqliteMod.PrismaClient ?? sqliteMod.default?.PrismaClient;
const Prisma = pgMod.Prisma ?? pgMod.default?.Prisma;

const pg = new PgClient({ datasources: { db: { url: PG_URL } } });
const lite = new SqliteClient({ datasources: { db: { url: SQLITE_URL } } });

const MODELS = Prisma.dmmf.datamodel.models.map((m) => m.name);
console.log(`▶ Membandingkan ${MODELS.length} model…\n`);

let beda = 0;
let totalLite = 0;
let totalPg = 0;
const rows = [];
for (const name of MODELS) {
  const a = await lite[name].count();
  const b = await pg[name].count();
  totalLite += a;
  totalPg += b;
  const status = b >= a ? "OK" : "SELISIH";
  if (b < a) beda += 1;
  if (a > 0 || b > 0) rows.push({ name, a, b, status });
}

// Tabel rapih — hanya model berisi data (model kosong di kedua sisi dilewati).
const width = Math.max(...rows.map((r) => r.name.length)) + 2;
for (const r of rows) {
  const mark = r.status === "OK" ? "✓" : "✗";
  console.log(`  ${mark} ${r.name.padEnd(width)} lokal ${String(r.a).padStart(6)}   cloud ${String(r.b).padStart(6)}`);
}
console.log(`\n  Total baris: lokal ${totalLite} · cloud ${totalPg}`);
if (beda > 0) {
  console.error(`✗ ${beda} model kurang di cloud!`);
} else {
  console.log("✓ SEMPURNA: semua model di cloud ≥ lokal. Tidak ada data tertinggal.");
}

await pg.$disconnect();
await lite.$disconnect();
process.exit(beda > 0 ? 1 : 0);
