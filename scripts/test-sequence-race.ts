/**
 * test-sequence-race.ts — T-17 (brief §27): beberapa PETUGAS (proses terpisah,
 * koneksi DB sendiri) menerbitkan nomor BERSAMAAN → nomor wajib unik 100%
 * (menutup Temuan K-1; mengganti pola count()+1).
 *
 * Pemakaian: DATABASE_URL=file:/tmp/identity-race.db bun scripts/test-sequence-race.ts
 * DB sekali-pakai: salin dulu db/custom.db ke /tmp (demo tak tersentuh).
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const WORKERS = 3;
const EACH = 200;
const DB_URL = process.env.DATABASE_URL || "file:/tmp/identity-race.db";

async function main() {
  // Reset sequencer uji agar hitungan bersih.
  const db = new PrismaClient();
  await db.idSequence.deleteMany({ where: { scope: "MUH-BPW" } });
  await db.$disconnect();

  console.log(`Race test NYATA: ${WORKERS} proses × ${EACH} nomor (scope MUH-BPW)…`);
  const files: string[] = [];
  const procs: ReturnType<typeof spawnSync>[] = [];
  // Semua proses diluncurkan serentak (spawn async, lalu ditunggu).
  const children = Array.from({ length: WORKERS }, (_, i) => {
    const out = `/tmp/race-w${i + 1}.json`;
    files.push(out);
    rmSync(out, { force: true });
    return spawnSync("bun", ["scripts/test-sequence-race-child.ts", out, String(EACH)], {
      env: { ...process.env, DATABASE_URL: DB_URL },
      encoding: "utf8",
      timeout: 180_000,
    });
  });
  procs.push(...children);

  procs.forEach((p, i) => {
    if (p.status !== 0) {
      console.error(`worker ${i + 1} gagal:`, p.stderr?.slice(0, 400));
    } else {
      console.log(String((p.stdout || "")).trim().split("\n").pop());
    }
  });

  const all: string[] = [];
  for (const f of files) {
    if (!existsSync(f)) throw new Error(`Output worker hilang: ${f}`);
    all.push(...(JSON.parse(readFileSync(f, "utf8")) as { nums: string[] }).nums);
  }

  const unique = new Set(all);
  const duplicates = all.length - unique.size;
  const year = new Date().getFullYear();
  const last = await new PrismaClient().idSequence.findUnique({
    where: { scope_year: { scope: "MUH-BPW", year } },
  });

  console.log(`total=${all.length} unik=${unique.size} duplikat=${duplicates} seq.last=${last?.last}`);
  const okAll = duplicates === 0 && unique.size === WORKERS * EACH && last?.last === WORKERS * EACH;
  files.forEach((f) => rmSync(f, { force: true }));
  if (okAll) {
    console.log("T-17 LULUS ✅ — 3 proses paralel, nomor 100% unik, sequencer konsisten (K-1 tertutup).");
  } else {
    console.error("T-17 GAGAL ❌ — ada duplikat/kebocoran nomor.");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
