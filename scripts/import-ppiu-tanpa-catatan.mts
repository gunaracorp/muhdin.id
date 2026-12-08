/**
 * import-ppiu-tanpa-catatan.mts — Impor direktori PPIU «Bersih/Tanpa Catatan»
 * dari lampiran resmi Surat Kemenag S-56/BN.4/2026 (6 Des 2026) ke tabel Member.
 *
 * Sumber CSV (kontrak /api/import type=members):
 *   scripts/data/ppiu-tanpa-catatan-kemenag-2135.csv (ikut repo — data resmi
 *   tersimpan di git agar database bisa dibangun ulang total, prinsip Task 45)
 *   header: name,type,city,province,licenseNo,phone,email,website,description
 *   (city/province/licenseNo/kontak KOSONG — tidak ada di sumber; nol karangan.)
 *
 * Perilaku (idempoten — aman dijalankan berulang):
 *   1) Nama ternormalisasi BARU   → create Member (type=PPIU, status TERVERIFIKASI).
 *   2) Nama ternormalisasi SAMA   → deskripsi diperkaya sitasi sumber (tanpa duplikat baris).
 *   3) Deskripsi sudah memuat sitasi "S-56/BN.4/2026" → dilewati (sudah pernah diimpor).
 *
 * Normalisasi nama identik dengan /api/members/search (huruf besar, tanpa
 * prefiks PT./CV. dan tanda baca) agar dropdown autocomplete di /daftar
 * memperlakukan baris impor dan registri lama dengan cara yang sama.
 *
 * Jalankan: bun scripts/import-ppiu-tanpa-catatan.mts [path-csv-opsional]
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

// Default: CSV resmi yang ikut repo (relatif terhadap folder script ini).
// Override: argumen pertama; fallback lama: path workspace (kompatibilitas).
const DEFAULT_CSV = path.join(import.meta.dir, "data", "ppiu-tanpa-catatan-kemenag-2135.csv");
const LEGACY_CSV = "/home/z/my-project/download/data-resmi/ppiu-tanpa-catatan-kemenag-2135.csv";
const CSV_PATH = process.argv[2] ?? (existsSync(DEFAULT_CSV) ? DEFAULT_CSV : LEGACY_CSV);
const CITATION = "S-56/BN.4/2026";

const norm = (s: string) =>
  String(s || "")
    .toUpperCase()
    .replace(/\b(PT|CV|UD|YAYASAN|KOPERASI|PERSERO)\b\.?/g, "")
    .replace(/[^A-Z0-9]/g, "");

/** Parser CSV sejajar /api/import: kutip ganda, koma di dalam kutip, BOM, CRLF. */
function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  const lines: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
      continue;
    }
    if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      lines.push(row);
      field = "";
      row = [];
    } else field += c;
  }
  row.push(field);
  lines.push(row);
  const headers = (lines.shift() ?? []).map((h) => h.trim());
  return { headers, rows: lines.filter((r) => r.some((f) => f.trim() !== "")) };
}

async function main() {
  const db = new PrismaClient();
  try {
    const { headers, rows } = parseCsv(readFileSync(CSV_PATH, "utf-8"));
    const idx = (n: string) => headers.indexOf(n);
    const iName = idx("name");
    const iType = idx("type");
    const iCity = idx("city");
    const iProv = idx("province");
    const iLic = idx("licenseNo");
    const iPhone = idx("phone");
    const iMail = idx("email");
    const iWeb = idx("website");
    const iDesc = idx("description");
    if (iName < 0 || iType < 0 || iDesc < 0)
      throw new Error(`Header CSV tidak dikenal: ${headers.join(",")}`);

    // Registri lama → peta nama ternormalisasi → member (untuk dedup/perkaya).
    const existing = await db.member.findMany({
      select: { id: true, name: true, description: true },
    });
    const byNorm = new Map<string, { id: string; name: string; description: string | null }>();
    for (const m of existing) {
      const n = norm(m.name);
      if (n && !byNorm.has(n)) byNorm.set(n, m);
    }

    const toCreate: {
      name: string; type: string; city: string; province: string;
      licenseNo: string; phone: string | null; email: string | null;
      website: string | null; description: string;
    }[] = [];
    let enriched = 0;
    let skipped = 0;
    let csvDup = 0;
    const seen = new Set<string>();
    let rowNo = 0;

    for (const r of rows) {
      rowNo++;
      const name = (r[iName] ?? "").trim();
      const description = (r[iDesc] ?? "").trim();
      const type = (r[iType] ?? "PPIU").trim() || "PPIU";
      if (!name) { skipped++; continue; }
      const n = norm(name);
      if (seen.has(n)) { csvDup++; continue; } // duplikat dalam CSV — baris pertama menang
      seen.add(n);

      const old = byNorm.get(n);
      if (old) {
        if ((old.description ?? "").includes(CITATION)) { skipped++; continue; }
        const merged = [old.description?.trim() || "", description].filter(Boolean).join(" | ");
        await db.member.update({ where: { id: old.id }, data: { description: merged } });
        enriched++;
        continue;
      }
      toCreate.push({
        name,
        type,
        city: (r[iCity] ?? "").trim(),
        province: (r[iProv] ?? "").trim(),
        licenseNo: (r[iLic] ?? "").trim(),
        phone: (r[iPhone] ?? "").trim() || null,
        email: (r[iMail] ?? "").trim() || null,
        website: (r[iWeb] ?? "").trim() || null,
        description,
      });
    }

    // createMany serentak (SQLite aman untuk ribuan baris dalam satu transaksi).
    let created = 0;
    if (toCreate.length > 0) {
      const res = await db.member.createMany({ data: toCreate });
      created = res.count;
    }

    const total = await db.member.count();
    const byType = await db.member.groupBy({ by: ["type"], _count: true });
    console.log("=== IMPOR PPIU TANPA CATATAN (S-56/BN.4/2026) ===");
    console.log(`Baris CSV          : ${rowNo}`);
    console.log(`Dibuat baru        : ${created}`);
    console.log(`Diperkaya (dedup)  : ${enriched}`);
    console.log(`Dilewati           : ${skipped} (sudah ada/idempoten)`);
    console.log(`Duplikat dalam CSV : ${csvDup}`);
    console.log(`Total registri     : ${total}`);
    console.log(`Per jenis          : ${JSON.stringify(byType.map((t) => `${t.type}=${t._count}`))}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error("Impor GAGAL:", e);
  process.exit(1);
});
