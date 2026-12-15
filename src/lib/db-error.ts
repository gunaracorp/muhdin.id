/**
 * R-fix 2026-12-15 — pesan gangguan database yang JUJUR dan bisa ditindak.
 *
 * Gejala produksi (owner, 15-12-2026): login CMS selalu "Terjadi kesalahan
 * pada server." Penyebab akar: DATABASE_URL di Vercel tidak diset / tidak
 * valid → SEMUA query Prisma gagal (lihat src/lib/db.ts — jalur fallback
 * SQLite ter-bundle yang tidak ada di deployment Vercel). Pesan generik
 * menyembunyikan akar masalah; helper ini memetakan kode Prisma yang paling
 * umum ke pesan Indonesia + langkah perbaikan, TANPA membocorkan URL/kredensial.
 */
import { Prisma } from "@prisma/client";

export function pesanGangguanDb(e: unknown): string | null {
  const isInit = e instanceof Prisma.PrismaClientInitializationError;
  const isKnown = e instanceof Prisma.PrismaClientKnownRequestError;
  if (!isInit && !isKnown) return null;
  const code = (e as { code?: string }).code ?? "";
  // Error inisialisasi tanpa kode: bisa SQLite fallback hilang (Vercel tanpa
  // DATABASE_URL) maupun koneksi awal gagal — pesan netral yang mencakup dua-duanya.
  if (isInit && !code) {
    return (
      "Database tidak dapat dihubungi dari server. Periksa DATABASE_URL di Vercel " +
      "(Settings → Environment Variables — sudah diset? URL valid? Prisma Postgres " +
      "aktif?), lalu redeploy. Diagnosis lengkap: buka /api/kesehatan-db."
    );
  }
  if (code === "P1001") {
    return (
      "Server database tidak dapat dihubungi. Periksa DATABASE_URL di Vercel " +
      "(Settings → Environment Variables) dan status Prisma Postgres Anda, lalu " +
      "buka halaman /api/kesehatan-db untuk diagnosis ulang."
    );
  }
  if (code === "P1012") {
    return (
      "DATABASE_URL tidak valid. Perbaiki nilainya di Vercel (harus postgres://… " +
      "atau prisma+postgres://…), lalu redeploy."
    );
  }
  if (code === "P2021" || code === "P2022") {
    return (
      "Skema database belum sinkron (tabel tidak ditemukan). Jalankan: " +
      "npx prisma db push --schema prisma/schema.postgres.prisma dengan DATABASE_URL produksi."
    );
  }
  if (code === "P1000") {
    return "Autentikasi database gagal — periksa username/password pada DATABASE_URL di Vercel.";
  }
  return "Gangguan koneksi database. Buka /api/kesehatan-db untuk diagnosis.";
}
