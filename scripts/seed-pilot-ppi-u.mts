/**
 * seed-pilot-ppi-u.mts — Task 50: daftarkan 2 anggota pilot project MUHDIN.
 *
 *   1. PT ASAFEER INDONESIA  — PPIU milik rekan pengurus
 *   2. SOLUSI INDONESIA      — pilot project member MUHDIN
 *
 * Prinsip kejujuran data:
 *   • status = PENDING (bukan TERVERIFIKASI) karena nomor izin/kota/provinsi
 *     belum diverifikasi tim — admin cukup melengkapi lalu set TERVERIFIKASI.
 *   • Tanpa mengarang data: field yang tidak diketahui dikosongkan.
 *   • Idempoten: upsert berdasar nama ternormalisasi (norm identik
 *     /api/members/search) — jalankan ulang tidak menduplikasi.
 *
 * Jalankan: bun scripts/seed-pilot-ppi-u.mts
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const norm = (s: string) =>
  String(s || "")
    .toUpperCase()
    .replace(/\b(PT|CV|UD|YAYASAN|KOPERASI|PERSERO)\b\.?/g, "")
    .replace(/[^A-Z0-9]/g, "");

const PILOTS = [
  {
    name: "PT ASAFEER INDONESIA",
    type: "PPIU",
    description:
      "Anggota pilot project MUHDIN (Task 50, 11 Desember 2026) — PPIU milik rekan pengurus. Pendaftaran awal atas permintaan pengurus; kota, provinsi, dan nomor izin menyusul melalui verifikasi tim.",
  },
  {
    name: "SOLUSI INDONESIA",
    type: "PPIU",
    description:
      "Pilot project member MUHDIN (Task 50, 11 Desember 2026). Pendaftaran awal atas permintaan pengurus; kelengkapan data menyusul melalui verifikasi tim.",
  },
];

async function main() {
  console.log("=== SEED PPIU PILOT PROJECT (Task 50) ===");
  for (const p of PILOTS) {
    const key = norm(p.name);
    const all = await db.member.findMany({
      where: { type: { in: ["PPIU", "PIHK", "TRAVEL_WISATA", "KBIHU", "IPHI"] } },
      select: { id: true, name: true, status: true, description: true },
    });
    const existing = all.find((m) => norm(m.name) === key);
    if (existing) {
      const sudah = (existing.description ?? "").includes("Task 50");
      if (sudah) {
        console.log(`  ${p.name}: sudah terdaftar (idempoten, dilewati)`);
        continue;
      }
      await db.member.update({
        where: { id: existing.id },
        data: {
          type: "PPIU",
          status: "PENDING",
          description: `${existing.description ?? ""}\n\n[Task 50] ${p.description}`.trim(),
        },
      });
      console.log(`  ${p.name}: diperbarui (baris lama dinormalisasi ke pilot)`);
      continue;
    }
    const made = await db.member.create({
      data: {
        name: p.name,
        type: p.type,
        city: "",
        province: "",
        licenseNo: "",
        description: p.description,
        status: "PENDING",
        memberSince: 2026,
      },
    });
    console.log(`  ${p.name}: dibuat (${made.id}, status PENDING)`);
  }
  const total = await db.member.count();
  console.log(`Total registri sekarang: ${total}`);
}

main()
  .catch((e) => {
    console.error("GAGAL:", e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
