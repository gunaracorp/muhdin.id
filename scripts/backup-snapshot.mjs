/**
 * GOD-MODE «DUA RUMAH» — BRANKAS CADANGAN UNIVERSAL (snapshot + kirim FTP).
 *
 * Satu perintah, empat langkah:
 *   1. Baca seluruh isi database (SQLite lokal ATAU Prisma Postgres cloud —
 *      otomatis sesuai DATABASE_URL).
 *   2. Tulis snapshot JSON utuh (semua 101 model) — sumber pemulihan resmi.
 *   3. Tulis snapshot SQL portabel (INSERT ... ON CONFLICT DO NOTHING) —
 *      bisa di-import manual via phpPgAdmin cPanel bila perlu.
 *   4. Kirim keduanya ke shared hosting via FTP (bila env FTP_* terisi)
 *      + retensi: simpan N snapshot terbaru di lokal.
 *
 * Mode pakai:
 *   • Lokal (sumber SQLite):        node scripts/backup-snapshot.mjs
 *   • GitHub Actions (sumber cloud): otomatis tiap hari — .github/workflows/backup.yml
 *     Secrets yang perlu diisi: MUHDIN_DATABASE_URL, FTP_HOST, FTP_USER, FTP_PASS,
 *     FTP_REMOTE_DIR (lihat PANDUAN-DUA-RUMAH.md).
 *
 * Pemulihan: node scripts/restore-snapshot.mjs [--file backups/snapshot/xxx.json]
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "backups", "snapshot");
const KEEP = Number(process.env.BACKUP_KEEP || "14");

/* ---------- Sumber data: env > .env (pola sama dengan prisma-postinstall) ---------- */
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
const SOURCE_URL = readUrl();
if (!SOURCE_URL) {
  console.error("✗ DATABASE_URL tidak ditemukan (env atau .env).");
  process.exit(1);
}
const IS_PG = /^(postgres|prisma\+postgres):/i.test(SOURCE_URL);

/* ---------- 1. Baca seluruh database ---------- */
console.log(`▶ Sumber data: ${IS_PG ? "PostgreSQL (cloud)" : "SQLite (lokal)"}`);
const { PrismaClient, Prisma } = await import("@prisma/client");
const db = new PrismaClient({ datasources: { db: { url: SOURCE_URL } } });

const MODELS = Prisma.dmmf.datamodel.models.map((m) => m.name);
const data = {};
const counts = {};
let totalRows = 0;
for (const name of MODELS) {
  try {
    // @ts-expect-error akses dinamis delegate per model
    const rows = await db[name].findMany();
    data[name] = rows;
    counts[name] = rows.length;
    totalRows += rows.length;
  } catch (e) {
    console.warn(`  ⚠ ${name}: gagal baca — ${String(e?.message).slice(0, 120)}`);
    data[name] = [];
    counts[name] = 0;
  }
}
console.log(`▶ ${totalRows} baris dari ${MODELS.length} model terbaca.`);
await db.$disconnect();

/* ---------- 2. Snapshot JSON ---------- */
fs.mkdirSync(OUT_DIR, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const jsonPath = path.join(OUT_DIR, `muhdin-snapshot-${stamp}.json`);
fs.writeFileSync(
  jsonPath,
  JSON.stringify(
    {
      meta: {
        generatedAt: new Date().toISOString(),
        source: IS_PG ? "postgresql" : "sqlite",
        app: "MUHDIN portal",
        version: "v15.4.0",
        totalRows,
        counts,
      },
      data,
    },
    null,
    1
  )
);
console.log(`✓ JSON : ${path.relative(ROOT, jsonPath)} (${Math.round(fs.statSync(jsonPath).size / 1024)} KB)`);

/* ---------- 3. Snapshot SQL portabel (Postgres dialect) ---------- */
const sqlPath = path.join(OUT_DIR, `muhdin-snapshot-${stamp}.sql`);
const qIdent = (s) => `"${s.replace(/"/g, '""')}"`;
const qVal = (v) => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number" || typeof v === "bigint") return String(v);
  if (v instanceof Date) return `'${v.toISOString()}'`;
  if (Array.isArray(v) || typeof v === "object") return `'${JSON.stringify(v).replace(/'/g, "''")}'`;
  return `'${String(v).replace(/'/g, "''")}'`;
};
const lines = [
  `-- MUHDIN snapshot ${stamp} — sumber: ${IS_PG ? "postgresql" : "sqlite"} — ${totalRows} baris`,
  `-- Import manual (opsional): phpPgAdmin cPanel → SQL tab. Idempoten (ON CONFLICT DO NOTHING).`,
  `BEGIN;`,
];
for (const name of MODELS) {
  const rows = data[name];
  if (!rows.length) continue;
  const cols = Object.keys(rows[0]);
  for (let i = 0; i < rows.length; i += 100) {
    for (const row of rows.slice(i, i + 100)) {
      const vals = cols.map((c) => qVal(row[c])).join(", ");
      lines.push(`INSERT INTO ${qIdent(name)} (${cols.map(qIdent).join(", ")}) VALUES (${vals}) ON CONFLICT DO NOTHING;`);
    }
  }
}
lines.push(`COMMIT;`);
fs.writeFileSync(sqlPath, lines.join("\n"));
console.log(`✓ SQL  : ${path.relative(ROOT, sqlPath)} (${Math.round(fs.statSync(sqlPath).size / 1024)} KB)`);

/* ---------- 4. Retensi lokal ---------- */
const keepSets = (prefix, ext) =>
  fs
    .readdirSync(OUT_DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith(ext))
    .sort()
    .reverse()
    .slice(KEEP);
for (const f of fs.readdirSync(OUT_DIR)) {
  if (f.endsWith(".json") && !keepSets("muhdin-snapshot-", ".json").includes(f)) fs.unlinkSync(path.join(OUT_DIR, f));
  if (f.endsWith(".sql") && !keepSets("muhdin-snapshot-", ".sql").includes(f)) fs.unlinkSync(path.join(OUT_DIR, f));
}

/* ---------- 5. Kirim ke shared hosting via FTP (bila dikonfigurasi) ---------- */
const FTP_HOST = process.env.FTP_HOST || "";
const FTP_USER = process.env.FTP_USER || "";
const FTP_PASS = process.env.FTP_PASS || "";
const FTP_REMOTE_DIR = (process.env.FTP_REMOTE_DIR || "/backups-brankas").replace(/\/+$/, "");

if (FTP_HOST && FTP_USER && FTP_PASS) {
  const manifest = [
    `MUHDIN snapshot ${stamp}`,
    `sumber: ${IS_PG ? "postgresql" : "sqlite"}`,
    `baris: ${totalRows}`,
    `berkas: ${path.basename(jsonPath)} + ${path.basename(sqlPath)}`,
    `pemulihan: scripts/restore-snapshot.mjs --file <json>`,
  ].join("\n");
  const manifestPath = path.join(OUT_DIR, "latest-manifest.txt");
  fs.writeFileSync(manifestPath, manifest);

  for (const f of [jsonPath, sqlPath, manifestPath]) {
    const remote = `ftp://${encodeURIComponent(FTP_HOST)}/${FTP_REMOTE_DIR}/${path.basename(f)}`;
    execSync(
      `curl -sS --connect-timeout 20 --max-time 600 -T "${f}" --user "${FTP_USER}:${FTP_PASS}" "${remote}"`,
      { stdio: "inherit" }
    );
    console.log(`✓ FTP  → ${FTP_REMOTE_DIR}/${path.basename(f)}`);
  }
  console.log("✓ BRANKAS: snapshot tersimpan di shared hosting.");
} else {
  console.log("ℹ FTP_* belum diisi — snapshot hanya di lokal/GitHub (isi secrets lihat PANDUAN-DUA-RUMAH.md).");
}
console.log("✓ Selesai.");
