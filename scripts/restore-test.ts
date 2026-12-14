/**
 * restore-test.ts — SMART IDENTITY PHASE 10 (SECURITY-PLAN §6: "uji restore
 * backup terjadwal"). Mengambil backup TERBARU, memulihkannya ke file sementara,
 * memeriksa integritas SQLite + mencocokkan jumlah baris tabel inti dengan DB
 * hidup. Lulus = backup benar-benar bisa dipulihkan (bukan sekadar file ada).
 *
 * Pemakaian: bun scripts/restore-test.ts   (setelah bun scripts/backup-db.ts)
 */
import { readdirSync, statSync, copyFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Database } from "bun:sqlite";

const DB_PATH = process.env.DATABASE_URL?.replace(/^file:/, "") || "db/custom.db";
const BACKUP_DIR = process.env.BACKUP_DIR || "backups"; // sama dgn scripts/backup-db.ts
const RESTORE_TARGET = "/tmp/muhdin-restore-test.db";
const CORE_TABLES = ["User", "Session", "Company", "Person", "Credential", "JamaahDoc", "AuditLog"];

let pass = 0, fail = 0;
const check = (name: string, cond: boolean, detail = "") => {
  if (cond) { pass++; console.log(`✅ ${name}${detail ? ` — ${detail}` : ""}`); }
  else { fail++; console.error(`❌ ${name}${detail ? ` — ${detail}` : ""}`); }
};

function tableRows(db: Database, table: string): number | null {
  try {
    const q = db.query(`SELECT COUNT(*) c FROM "${table}"`).get() as { c: number };
    return q.c;
  } catch {
    return null; // tabel tidak ada di backup (versi lama)
  }
}

async function main() {
  const backups = readdirSync(BACKUP_DIR).filter((f) => f.startsWith("muhdin-") && f.endsWith(".db")).sort();
  if (!backups.length) {
    console.error("Tidak ada backup — jalankan scripts/backup-db.ts dulu.");
    process.exit(1);
  }
  const latest = join(BACKUP_DIR, backups[backups.length - 1]);
  console.log(`🔁 Restore test dari: ${latest} (${(statSync(latest).size / 1024).toFixed(1)} KB)`);

  rmSync(RESTORE_TARGET, { force: true });
  copyFileSync(latest, RESTORE_TARGET);
  const restored = new Database(RESTORE_TARGET);

  const integrity = (restored.query("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check;
  check("Integritas SQLite backup", integrity === "ok", `integrity_check=${integrity}`);

  const tables = (restored.query("SELECT COUNT(*) c FROM sqlite_master WHERE type='table'").get() as { c: number }).c;
  check("Skema terpulihkan", tables > 10, `${tables} tabel`);

  const live = new Database(DB_PATH, { readonly: true });
  for (const t of CORE_TABLES) {
    const a = tableRows(restored, t), b = tableRows(live, t);
    if (a === null && b === null) continue;
    check(`Jumlah baris "${t}" cocok dengan DB hidup`, a === b, `${a} vs ${b}`);
  }
  restored.close();
  live.close();
  rmSync(RESTORE_TARGET, { force: true });
  console.log(fail === 0 ? `\nRESTORE TEST: ${pass} lulus, 0 gagal` : `\nRESTORE TEST: ${pass} lulus, ${fail} GAGAL`);
  process.exit(fail === 0 ? 0 : 1);
}

main();
