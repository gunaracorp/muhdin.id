/**
 * Verifikasi cakupan direktori nasional 2087 di tabel Member.
 * Output: berapa entri direktori yang sudah ada / belum ada di DB,
 * dan berapa di antara mereka yang masih berlabel TRAVEL_WISATA.
 */
import { PrismaClient } from "@prisma/client";
import fs from "node:fs";
import path from "node:path";

const db = new PrismaClient({ datasources: { db: { url: "file:/home/z/my-project/db/custom.db" } } });

const norm = (s: string) =>
  String(s || "")
    .toUpperCase()
    .replace(/\b(PT|CV|UD|YAYASAN|KOPERASI|PERSERO)\b\.?/g, "")
    .replace(/[^A-Z0-9]/g, "");

async function main() {
  const csvPath = path.join("/home/z/my-project/download/data-resmi", "direktori-nasional-2087.csv");
  const raw = fs.readFileSync(csvPath, "utf8");
  const lines = raw.split(/\r?\n/).filter(Boolean);
  const header = lines[0].split(",");
  console.log("HEADER CSV:", header.slice(0, 8).join(" | "));
  const idxName = header.findIndex((h) => /nama|name/i.test(h));
  const idxProv = header.findIndex((h) => /prov/i.test(h));
  const entries = lines.slice(1).map((l) => {
    // CSV sederhana: parse aman (kutip ganda mungkin ada)
    const cols: string[] = [];
    let cur = "", inQ = false;
    for (const ch of l) {
      if (ch === '"') inQ = !inQ;
      else if (ch === "," && !inQ) { cols.push(cur); cur = ""; }
      else cur += ch;
    }
    cols.push(cur);
    return { name: (cols[idxName] || "").trim(), prov: (cols[idxProv] || "").trim() };
  }).filter((e) => norm(e.name).length >= 4);

  console.log("Entri direktori valid:", entries.length);

  const members = await db.member.findMany({ select: { id: true, name: true, type: true } });
  const byNorm = new Map<string, { type: string }>();
  for (const m of members) byNorm.set(norm(m.name), m);

  let ada = 0, tidakAda = 0, adaTravel = 0, adaIzin = 0;
  const missing: string[] = [];
  for (const e of entries) {
    const hit = byNorm.get(norm(e.name));
    if (hit) {
      ada++;
      if (hit.type === "TRAVEL_WISATA") adaTravel++;
      else adaIzin++;
    } else {
      tidakAda++;
      if (missing.length < 15) missing.push(e.name);
    }
  }
  console.log(`SUDAH DI DB   : ${ada}`);
  console.log(`  - type izin (PPIU/PIHK dll): ${adaIzin}`);
  console.log(`  - masih TRAVEL_WISATA     : ${adaTravel}`);
  console.log(`TIDAK ADA DI DB: ${tidakAda}`);
  console.log("Contoh yang belum ada:", missing.join(" | "));
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
