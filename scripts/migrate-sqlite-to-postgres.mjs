/**
 * GOD-MODE LAUNCHING — MIGRASI DATA: SQLite lokal → PostgreSQL (Prisma Postgres).
 *
 * Kapan dipakai: saat deploy produksi ke Vercel dengan database persisten
 * Prisma Postgres (prisma.io/database) — data demo SQLite saat ini disalin
 * utuh ke Postgres sehingga registri 2.500+ perusahaan, CMS, kartu, forum,
 * dan seluruh portal langsung hidup di produksi.
 *
 * Cara pakai (sekali jalan, idempoten — boleh diulang):
 *   1. Buat database di console.prisma.io → salin koneksi postgres://
 *   2. DATABASE_URL="postgresql://..." node scripts/migrate-sqlite-to-postgres.mjs
 *      (lokal: .env DATABASE_URL=file:db/custom.db dipakai sebagai sumber)
 *   3. PENTING — skrip ini meng-generate ulang Prisma Client menjadi provider
 *      PostgreSQL (menimpa node_modules/.prisma). Untuk kembali ke mode lokal
 *      SQLite jalankan:  node scripts/prisma-postinstall.mjs
 *
 * Yang dilakukan:
 *   • generate client dari schema.postgres.prisma (query engine PostgreSQL)
 *   • prisma db push — buat seluruh tabel di Postgres (tanpa data-loss guard
 *     di sengaja: database tujuan memang harus kosong/fresh)
 *   • salin semua baris semua model, multi-pass agar urutan FK otomatis aman,
 *     chunk 200 baris, skipDuplicates agar idempoten.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = "/home/z/my-project";
const PG_URL = process.env.DATABASE_URL || "";

if (!PG_URL || !/^(postgres|prisma\+postgres)/i.test(PG_URL)) {
  console.error(
    "✗ DATABASE_URL belum di-set ke koneksi PostgreSQL.\n" +
      "  Contoh: DATABASE_URL=\"postgresql://user:pass@host/db?sslmode=require\" node scripts/migrate-sqlite-to-postgres.mjs"
  );
  process.exit(1);
}

/* Sumber SQLite: env SQLITE_URL > DATABASE_URL di .env > default lokal */
let SQLITE_URL = process.env.SQLITE_URL || "";
if (!SQLITE_URL) {
  const envPath = path.join(ROOT, ".env");
  if (fs.existsSync(envPath)) {
    const m = fs.readFileSync(envPath, "utf8").match(/^DATABASE_URL=(.*)$/m);
    if (m) SQLITE_URL = m[1].trim();
  }
}
if (!SQLITE_URL || !SQLITE_URL.startsWith("file:")) {
  console.error("✗ Tidak menemukan URL SQLite sumber (SQLITE_URL / .env DATABASE_URL).");
  process.exit(1);
}

console.log("▶ Generate Prisma Client (PostgreSQL → @prisma/client)…");
execSync("npx prisma generate --schema prisma/schema.postgres.prisma", { cwd: ROOT, stdio: "inherit" });

// Dua klien, dua dunia: client PostgreSQL menolak URL file:, client SQLite menolak
// URL postgres — jadi klien SQLite di-generate ke folder khusus (tidak menimpa
// @prisma/client). Bug lama: satu client taxikan untuk dua provider →
// "URL must start with the protocol postgresql://" saat membaca sumber SQLite.
const SQLITE_CLIENT_DIR = path.join(ROOT, "node_modules/.prisma-client-sqlite-migrasi");
console.log("▶ Generate Prisma Client (SQLite → folder khusus migrasi)…");
// Prisma 6 tidak menerima --output di CLI: output harus di blok generator schema.
// Kita buat salinan schema sementara dengan output folder khusus, lalu hapus.
const SCHEMA_TMP = path.join(ROOT, "prisma/schema.migrasi-sqlite.prisma");
const baseSchema = fs.readFileSync(path.join(ROOT, "prisma/schema.prisma"), "utf8");
if (!/generator\s+client\s*\{/.test(baseSchema)) {
  console.error("✗ Blok 'generator client' tidak ditemukan di prisma/schema.prisma");
  process.exit(1);
}
const patchedSchema = baseSchema.replace(
  /generator\s+client\s*\{/,
  (m) => `${m}\n  output    = "${SQLITE_CLIENT_DIR}"`
);
fs.writeFileSync(SCHEMA_TMP, patchedSchema);
try {
  execSync(`npx prisma generate --schema "${SCHEMA_TMP}"`, { cwd: ROOT, stdio: "inherit" });
} finally {
  fs.rmSync(SCHEMA_TMP, { force: true });
}

const { PrismaClient: PgClient, Prisma } = await import("@prisma/client");
const sqliteMod = await import(path.join(SQLITE_CLIENT_DIR, "index.js"));
const SqliteClient = sqliteMod.PrismaClient ?? sqliteMod.default?.PrismaClient;
if (!SqliteClient) {
  console.error("✗ Client SQLite khusus migrasi tidak bisa di-import dari " + SQLITE_CLIENT_DIR);
  process.exit(1);
}

console.log("▶ Buat/tinjau struktur tabel di Postgres (prisma db push)…");
try {
  execSync("npx prisma db push --schema prisma/schema.postgres.prisma --skip-generate --accept-data-loss", {
    cwd: ROOT,
    stdio: "inherit",
  });
} catch (e) {
  console.error(
    "✗ Tidak bisa menghubungi database PostgreSQL tujuan.\n" +
      "  • Periksa kembali DATABASE_URL (harus postgres://… / prisma+postgres://…)\n" +
      "  • Bila pakai Prisma Postgres: salin URL dari console.prisma.io (Direct connection)\n" +
      "  • Detail error di bawah:"
  );
  throw e;
}

const sqlite = new SqliteClient({ datasources: { db: { url: SQLITE_URL } } });
const pg = new PgClient({ datasources: { db: { url: PG_URL } } });

/** @type {string[]} nama model sesuai schema (identik di kedua provider) */
const MODELS = Prisma.dmmf.datamodel.models.map((m) => m.name);

async function fetchAll() {
  /** @type {Map<string, any[]>} */
  const data = new Map();
  let total = 0;
  for (const name of MODELS) {
    // @ts-expect-error akses dinamis delegate per model
    const rows = await sqlite[name].findMany();
    data.set(name, rows);
    total += rows.length;
    if (rows.length) console.log(`  ⤵ ${name}: ${rows.length} baris`);
  }
  console.log(`▶ Total baris sumber: ${total} (dari ${MODELS.length} model)`);
  return data;
}

const chunk = (arr, n) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

async function insertModel(name, rows) {
  for (const part of chunk(rows, 200)) {
    // @ts-expect-error akses dinamis delegate per model
    await pg[name].createMany({ data: part, skipDuplicates: true });
  }
}

async function main() {
  const data = await fetchAll();

  // Hitung baris yang sudah ada di tujuan (idempoten: baris sama di-skip).
  let pending = [];
  for (const name of MODELS) {
    const rows = data.get(name) ?? [];
    if (!rows.length) continue;
    // @ts-expect-error akses dinamis delegate per model
    const existing = await pg[name].count();
    if (existing >= rows.length) {
      console.log(`  ✓ ${name}: tujuan sudah berisi ${existing} baris — lewati`);
      continue;
    }
    pending.push([name, rows]);
  }

  // Multi-pass: model dengan FK ke model lain otomatis menunggu giliran.
  let passes = 0;
  while (pending.length && passes < 8) {
    passes += 1;
    const deferred = [];
    for (const [name, rows] of pending) {
      try {
        await insertModel(name, rows);
        console.log(`  ➜ ${name}: ${rows.length} baris tersalin (pass ${passes})`);
      } catch (e) {
        if (e?.code === "P2003" || /foreign key/i.test(String(e?.message))) {
          deferred.push([name, rows]);
        } else {
          console.warn(`  ⚠ ${name}: gagal total — ${String(e?.message).slice(0, 160)}`);
        }
      }
    }
    if (deferred.length === pending.length) {
      // Tidak ada progres — coba per-baris agar baris bermasalah tidak menggantung semua.
      const still = [];
      for (const [name, rows] of deferred) {
        let okCount = 0;
        for (const row of rows) {
          try {
            // @ts-expect-error akses dinamis delegate per model
            await pg[name].create({ data: row });
            okCount += 1;
          } catch {
            /* baris ini gagal (FK/duplikat) — biarkan */
          }
        }
        console.log(`  ➜ ${name}: ${okCount}/${rows.length} baris tersalin (per-baris)`);
        if (okCount < rows.length) still.push([name, rows.filter((_, i) => i >= 0)]);
      }
      pending = still.length && still.length < deferred.length ? still : [];
      if (!pending.length) break;
      if (passes >= 8) {
        console.warn(`  ⚠ ${deferred.length} model masih menunggu FK setelah 8 pass.`);
        break;
      }
    } else {
      pending = deferred;
    }
  }

  console.log("✓ Migrasi selesai. Verifikasi cepat:");
  for (const key of ["Member", "MembershipApplication", "TourPackage", "User"]) {
    if (!MODELS.includes(key)) continue;
    // @ts-expect-error akses dinamis delegate per model
    const n = await pg[key].count();
    console.log(`  • ${key} di Postgres: ${n}`);
  }
  await sqlite.$disconnect();
  await pg.$disconnect();
}

main().catch((e) => {
  console.error("✗ Migrasi gagal:", e);
  process.exit(1);
});
