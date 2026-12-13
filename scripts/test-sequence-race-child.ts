/**
 * test-sequence-race-child.ts — anak dari test-sequence-race.ts.
 * Satu proses = satu petugas dengan koneksi DB sendiri (konkurensi nyata).
 * Menulis hasil (daftar nomor) ke file yang ditentukan argv[2].
 */
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "node:fs";
import { nextSequenceValue } from "../src/lib/identity/numbering";

const OUT = process.argv[2] || `/tmp/race-w${process.pid}.json`;
const EACH = Number(process.argv[3] || 200);

async function main() {
  const db = new PrismaClient();
  const nums: string[] = [];
  for (let i = 0; i < EACH; i++) nums.push(await nextSequenceValue(db, "MUH-BPW"));
  writeFileSync(OUT, JSON.stringify({ pid: process.pid, nums }));
  await db.$disconnect();
  console.log(`worker ${process.pid}: ${nums.length} nomor selesai`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
