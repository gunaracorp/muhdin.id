/**
 * sinkron-tipe-ppi-u.mts — Sinkronkan tipe & dedup lembut registri Member
 * dengan sumber resmi PPIU (8 CSV resmi di repo, sitasi per file).
 *
 * Latar (Task 49): sebagian nama PPIU resmi tertipe PIHK/TRAVEL_WISATA hasil
 * panen lama, dan ada varian nama yang lolos dedup (spasi/prefiks berbeda:
 * «PT.MAULANA…» vs «PT MAULANA…»). Sumber resmi MENANG atas klasifikasi panen.
 *
 * Prinsip:
 *   • Normalisasi IDENTIK dengan /api/members/search (huruf besar, buang
 *     prefiks PT/CV/UD/YAYASAN/KOPERASI/PERSERO dengan word-boundary, buang
 *     semua non-alfanumerik) — agar apa yang dilihat dropdown = apa yang
 *     disinkronkan.
 *   • Retype → PPIU untuk nama yang di sumber manapun tertulis PPIU.
 *   • Duplikat varian (norm sama) TIDAK dihapus (Member punya FK: memberId
 *     dipakai model lain) — baris kaya dipertahankan, baris kembar diberi
 *     catatan penunjuk + field kosongnya diisi dari baris kaya.
 *   • Idempoten: jalankan ulang → 0 perubahan.
 *
 * Jalankan: bun scripts/sinkron-tipe-ppi-u.mts
 */
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

// (file, label) — semua sumber resmi yang ikut repo
const SOURCES: { file: string; label: string }[] = [
  { file: "download/data-resmi/anggota-resmi.csv", label: "SAPUHI + PIHK Kemenag" },
  { file: "download/data-resmi/pihk-kemenag-19-87.csv", label: "PIHK Kemenag 19-87" },
  { file: "download/data-resmi/pihk-kemenag-19-87-baru.csv", label: "PIHK Kemenag baru" },
  { file: "download/data-resmi/pihk-ppiu-jateng-satu-haji-2025.csv", label: "SATU HAJI Jateng" },
  { file: "download/data-resmi/anggota-himpuh.csv", label: "HIMPUH" },
  { file: "download/data-resmi/anggota-amphuri.csv", label: "AMPHURI" },
  { file: "download/data-resmi/direktori-nasional-2087.csv", label: "Direktori Nasional" },
  { file: "scripts/data/ppiu-tanpa-catatan-kemenag-2135.csv", label: "Kemenag S-56/BN.4/2026" },
];

// Normalisasi identik /api/members/search
const norm = (s: string) =>
  String(s || "")
    .toUpperCase()
    .replace(/\b(PT|CV|UD|YAYASAN|KOPERASI|PERSERO)\b\.?/g, "")
    .replace(/[^A-Z0-9]/g, "");

// Parser CSV kecil yang benar (kutip-ganda, koma di dalam kutip) — pola panen-gabung-28
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [];
  let field = "";
  let inQuote = false;
  const clean = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (inQuote) {
      if (c === '"') {
        if (clean[i + 1] === '"') { field += '"'; i++; }
        else inQuote = false;
      } else field += c;
    } else if (c === '"') inQuote = true;
    else if (c === ",") { cur.push(field); field = ""; }
    else if (c === "\n") { cur.push(field); rows.push(cur); cur = []; field = ""; }
    else if (c === "\r") { /* abaikan */ }
    else field += c;
  }
  if (field || cur.length) { cur.push(field); rows.push(cur); }
  return rows;
}

type Row = Record<string, string>;

function readRows(file: string): Row[] {
  const rows = parseCsv(readFileSync(file, "utf8"));
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const o: Row = {};
    headers.forEach((h, i) => (o[h] = (r[i] ?? "").trim()));
    return o;
  });
}

async function main() {
  console.log("=== SINKRON TIPE PPIU (8 sumber resmi, norm ala /api/members/search) ===");

  // 1. Kumpulkan set nama resmi PPIU + baris referensi terbaik per norm-key
  const official = new Map<string, { name: string; city: string; province: string; licenseNo: string; phone: string; email: string; label: string }>();
  for (const src of SOURCES) {
    let ppiu = 0;
    for (const row of readRows(src.file)) {
      const typ = (row.type || "").toUpperCase();
      const name = row.name || "";
      if (typ !== "PPIU" || !name) continue;
      ppiu++;
      const k = norm(name);
      if (!k) continue;
      const prev = official.get(k);
      if (!prev) {
        official.set(k, {
          name, city: row.city || "", province: row.province || "",
          licenseNo: row.licenseNo || "", phone: row.phone || "", email: row.email || "",
          label: src.label,
        });
      } else {
        // pengayaan lintas sumber
        if (!prev.city && row.city) prev.city = row.city;
        if (!prev.province && row.province) prev.province = row.province;
        if (!prev.licenseNo && row.licenseNo) prev.licenseNo = row.licenseNo;
        if (!prev.phone && row.phone) prev.phone = row.phone;
        if (!prev.email && row.email) prev.email = row.email;
      }
    }
    console.log(`  ${src.label.padEnd(28)} PPIU=${ppiu}`);
  }
  console.log(`Nama resmi PPIU unik       : ${official.size}`);

  // 2. Retype: anggota bertipe lain yang namanya ternyata PPIU resmi
  const members = await db.member.findMany({
    select: { id: true, name: true, type: true, city: true, province: true, licenseNo: true, phone: true, email: true, description: true },
  });
  const byKey = new Map<string, typeof members>();
  for (const m of members) {
    const k = norm(m.name);
    if (!k) continue;
    const arr = byKey.get(k) ?? [];
    arr.push(m);
    byKey.set(k, arr);
  }

  let retyped = 0;
  const enrichFields = (m: (typeof members)[number]) => {
    const ref = official.get(norm(m.name))!;
    const data: Record<string, string> = {};
    if (!m.city && ref.city) data.city = ref.city;
    if (!m.province && ref.province) data.province = ref.province;
    if (!m.licenseNo && ref.licenseNo) data.licenseNo = ref.licenseNo;
    if (!m.phone && ref.phone) data.phone = ref.phone;
    if (!m.email && ref.email) data.email = ref.email;
    return data;
  };

  for (const m of members) {
    const k = norm(m.name);
    if (!official.has(k)) continue;
    if (m.type !== "PPIU") {
      const data = enrichFields(m);
      await db.member.update({
        where: { id: m.id },
        data: {
          ...data,
          type: "PPIU",
          description: `${m.description ?? ""}\n\n[Sinkronisasi Task 49] Tipe dikoreksi ${m.type}→PPIU: nama ada di sumber resmi PPIU (${official.get(k)!.label}).`.trim(),
        },
      });
      retyped++;
    }
  }
  console.log(`Dikoreksi tipe → PPIU      : ${retyped}`);

  // 3. Duplikat varian (norm sama): perkaya yang kurang lengkap, tandai penunjuk
  let dupTouched = 0;
  for (const [, arr] of byKey) {
    if (arr.length < 2) continue;
    const ppiuRows = arr.filter((m) => m.type === "PPIU");
    if (ppiuRows.length < 2) continue;
    // baris terkaya = paling banyak field terisi
    const score = (m: (typeof members)[number]) =>
      [m.city, m.province, m.licenseNo, m.phone, m.email].filter(Boolean).length;
    const sorted = [...ppiuRows].sort((a, b) => score(b) - score(a));
    const keeper = sorted[0];
    const ref = official.get(norm(keeper.name))!;
    for (const twin of sorted.slice(1)) {
      const fill = {
        city: twin.city || keeper.city || "",
        province: twin.province || keeper.province || "",
        licenseNo: twin.licenseNo || keeper.licenseNo || "",
        phone: twin.phone || keeper.phone || "",
        email: twin.email || keeper.email || "",
      };
      await db.member.update({
        where: { id: twin.id },
        data: {
          ...fill,
          description: `${twin.description ?? ""}\n\n[Sinkronisasi Task 49] Varian nama duplikat dari «${keeper.name}» — anggota pilih salah satu; data diperkaya dari sumber resmi (${ref.label}).`.trim(),
        },
      });
      dupTouched++;
    }
  }
  console.log(`Duplikat varian ditandai   : ${dupTouched}`);

  // 4. Verifikasi akhir
  const after = await db.member.groupBy({ by: ["type"], _count: { _all: true } });
  console.log("Per jenis (setelah)        :", JSON.stringify(after.map((a) => `${a.type}=${a._count._all}`)));
  const ppiuRows = members.filter((m) => m.type === "PPIU" || official.has(norm(m.name)));
  const ppiuKeys = new Set(members.filter((m) => m.type === "PPIU" || official.has(norm(m.name))).map((m) => norm(m.name)));
  console.log(`Baris PPIU / kunci unik    : ${ppiuRows.length} / ${ppiuKeys.size}`);
  const total = await db.member.count();
  console.log(`Total registri             : ${total}`);
}

main()
  .catch((e) => {
    console.error("GAGAL:", e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
