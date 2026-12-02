/**
 * GOD-MODE «DUA RUMAH» — PEMULIHAN DARI BRANKAS (restore snapshot JSON).
 *
 * Kapan dipakai: darurat (database rusak/hilang) atau pindah rumah
 * (mis. pindah dari SQLite lokal ke Prisma Postgres baru).
 *
 * Cara pakai:
 *   node scripts/restore-snapshot.mjs                        # pakai snapshot terbaru di backups/snapshot/
 *   node scripts/restore-snapshot.mjs --file <path.json>     # pakai snapshot tertentu (mis. dari FTP)
 *
 * Target: DATABASE_URL aktif (SQLite lokal ATAU Prisma Postgres).
 * Idempoten: baris yang sudah ada dilewati (skipDuplicates) — aman diulang.
 * Urutan FK otomatis aman lewat multi-pass.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

/* Target: env > .env (pola sama dengan prisma-postinstall) */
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
const TARGET_URL = readUrl();
if (!TARGET_URL) {
  console.error("✗ DATABASE_URL tidak ditemukan (env atau .env).");
  process.exit(1);
}
const IS_PG = /^(postgres|prisma\+postgres):/i.test(TARGET_URL);

/* Pilih berkas snapshot */
const argIdx = process.argv.indexOf("--file");
const OUT_DIR = path.join(ROOT, "backups", "snapshot");
const SNAP_FILE =
  argIdx >= 0 && process.argv[argIdx + 1]
    ? path.resolve(process.argv[argIdx + 1])
    : fs
        .readdirSync(OUT_DIR)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .reverse()[0];
if (!SNAP_FILE || !fs.existsSync(SNAP_FILE)) {
  console.error("✗ Snapshot tidak ditemukan. Jalankan dulu: node scripts/backup-snapshot.mjs");
  process.exit(1);
}
console.log(`▶ Snapshot : ${SNAP_FILE}`);
console.log(`▶ Target   : ${IS_PG ? "PostgreSQL (cloud)" : "SQLite (lokal)"}`);

const { PrismaClient, Prisma } = await import("@prisma/client");
const db = new PrismaClient({ datasources: { db: { url: TARGET_URL } } });
const MODELS = new Set(Prisma.dmmf.datamodel.models.map((m) => m.name));

const snap = JSON.parse(fs.readFileSync(SNAP_FILE, "utf8"));
const entries = Object.entries(snap.data ?? {}).filter(
  ([name, rows]) => MODELS.has(name) && Array.isArray(rows) && rows.length > 0
);
console.log(`▶ Berkas berisi ${entries.length} model dengan baris (meta: ${snap.meta?.generatedAt ?? "?"}, ${snap.meta?.totalRows ?? "?"} baris).`);

const chunk = (arr, n) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

let pending = entries;
let passes = 0;
let restored = 0;
while (pending.length && passes < 10) {
  passes += 1;
  const deferred = [];
  for (const [name, rows] of pending) {
    try {
      for (const part of chunk(rows, 200)) {
        // @ts-expect-error akses dinamis delegate per model
        await db[name].createMany({ data: part, skipDuplicates: true });
      }
      restored += rows.length;
      console.log(`  ✓ ${name}: ${rows.length} baris (pass ${passes})`);
    } catch (e) {
      if (e?.code === "P2003" || /foreign key/i.test(String(e?.message))) {
        deferred.push([name, rows]);
      } else {
        console.warn(`  ⚠ ${name}: gagal — ${String(e?.message).slice(0, 140)}`);
      }
    }
  }
  if (deferred.length === pending.length) {
    // Stuck — pecah per baris agar 1 baris bermasalah tidak menggantung semuanya.
    for (const [name, rows] of deferred) {
      let ok = 0;
      for (const row of rows) {
        try {
          // @ts-expect-error akses dinamis delegate per model
          await db[name].create({ data: row });
          ok += 1;
          restored += 1;
        } catch {
          /* lewati baris ini */
        }
      }
      console.log(`  ✓ ${name}: ${ok}/${rows.length} (per-baris)`);
    }
    pending = [];
  } else {
    pending = deferred;
  }
}

console.log(`✓ PEMULIHAN SELESAI: ${restored} baris dikembalikan dalam ${passes} pass.`);
console.log("  Selanjutnya: buka portal & CMS, pastikan data tampil normal.");
await db.$disconnect();
