/**
 * GET /api/kesehatan-db — diagnosis kesehatan database (PUBLIK, tanpa rahasia).
 *
 * Latar (owner, 15-12-2026): login CMS selalu "Terjadi kesalahan pada server."
 * Akar masalah: DATABASE_URL di Vercel tidak diset/tidak valid → semua query
 * Prisma gagal. Endpoint ini menjawab satu pertanyaan dalam satu buka:
 * "apakah database terhubung, dan kalau tidak — apa yang harus dilakukan?"
 *
 * Keamanan: TIDAK pernah mengembalikan isi DATABASE_URL (hanya mode umum),
 * tanpa data pengguna (hanya hitungan user), rate-limit 10/menit per IP.
 */
import { NextRequest } from "next/server";
import { existsSync } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

function modeDb(): { mode: string; engine: string; fileAda?: boolean } {
  const url = process.env.DATABASE_URL ?? "";
  if (!url) {
    return { mode: "TIDAK DISET", engine: "fallback SQLite ter-bundle (tidak tersedia di Vercel)" };
  }
  if (/^prisma\+postgres:/i.test(url)) return { mode: "PRISMA POSTGRES (Accelerate)", engine: "postgres" };
  if (/^postgres(ql)?:/i.test(url)) return { mode: "POSTGRES", engine: "postgres" };
  if (url.startsWith("file:")) {
    // db.ts men-set DATABASE_URL file: fallback — cek apakah file-nya benar ada
    const p = url.slice(5);
    const abs = path.isAbsolute(p) ? p : path.resolve(process.cwd(), p);
    const ada = existsSync(abs);
    return {
      mode: ada ? "SQLITE (file lokal)" : "SQLITE FALLBACK — file TIDAK ADA (DATABASE_URL cloud belum diset)",
      engine: "sqlite",
      fileAda: ada,
    };
  }
  return { mode: "TIDAK DIKENAL", engine: "-" };
}

export async function GET(req: NextRequest) {
  if (!rateLimit(req, "kesehatan-db", 10, 60_000)) {
    return fail("Terlalu banyak percobaan. Coba lagi beberapa saat.", 429);
  }
  const m = modeDb();
  const mulai = Date.now();
  try {
    const jumlah = (await Promise.race([
      db.user.count(),
      new Promise<never>((_, tolak) => setTimeout(() => tolak(new Error("timeout 5 detik")), 5000)),
    ])) as number;
    return ok({
      ok: true,
      ...m,
      cek: "db.user.count()",
      hasil: jumlah,
      ms: Date.now() - mulai,
      pesan: "Database terhubung dan sehat — login CMS dan semua formulir siap dipakai.",
      saran: [],
    });
  } catch (e) {
    const code = typeof (e as { code?: string }).code === "string" ? (e as { code?: string }).code : "";
    const sqliteHilang = m.engine === "sqlite" && m.fileAda === false;
    const saran: string[] = [];
    if (sqliteHilang || m.mode === "TIDAK DISET") {
      saran.push("Buka Vercel → project muhdin.id → Settings → Environment Variables.");
      saran.push("Tambahkan DATABASE_URL = URL Prisma Postgres Anda (postgres://… atau prisma+postgres://…).");
      saran.push("Redeploy, lalu muat ulang halaman ini.");
    } else if (code === "P1001") {
      saran.push("Server DB tidak merespons — cek status Prisma Postgres (aktif? API key valid?) dan kelengkapan URL.");
    } else if (code === "P1012") {
      saran.push("Nilai DATABASE_URL tidak valid — perbaiki lalu redeploy.");
    } else if (code === "P2021" || code === "P2022") {
      saran.push("Tabel belum ada — jalankan: npx prisma db push --schema prisma/schema.postgres.prisma (dengan DATABASE_URL produksi).");
    } else {
      saran.push("Lihat log runtime Vercel (Deployments → Runtime Logs) untuk detail.");
    }
    return ok({
      ok: false,
      ...m,
      code: code || "TANPA_KODE",
      ms: Date.now() - mulai,
      pesan: "Database TIDAK terhubung — login CMS dan semua formulir yang menyimpan data akan gagal.",
      saran,
    });
  }
}
