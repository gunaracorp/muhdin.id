// prisma.config.ts — konfigurasi Prisma v8 (wajib sejak v7).
// Menggantikan konfigurasi lama di package.json#prisma & auto-load .env.
// v11.1 — dotenv dipanggil dengan override:true agar .env SELALU menang
// atas env var warisan sandbox/server (kasus nyata: DATABASE_URL=file:...
// terbawa dari boot container sehingga CLI salah sasaran).
//
// GOD-MODE LAUNCHING (v15.3) — pemicu dua-schema (SQLite lokal / Postgres
// Vercel): .env HANYA menimpa env var ketika env var itu kosong ATAU masih
// URL file: warisan. Bila operator eksplisit mengirim URL postgres
// (mis. DATABASE_URL=postgres://... node scripts/migrate-sqlite-to-postgres.mjs),
// nilai itu DIHORMATI — tidak ditimpa .env — sehingga:
//   • prisma generate/db push --schema prisma/schema.postgres.prisma sah
//   • alur migrasi SQLite → Prisma Postgres jalan dari mesin lokal.
// Di Vercel tidak ada file .env di repo, jadi env var dashboard langsung
// dipakai apa adanya (postgres) — perilaku build tidak berubah.
import { config as dotenvConfig } from "dotenv";

const current = process.env.DATABASE_URL ?? "";
const isLegacyFile = current === "" || current.startsWith("file:");
dotenvConfig({ override: isLegacyFile });

import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    // Clone bersih tanpa .env → gunakan URL placeholder lokal agar pesan
    // error jelas ("connection refused"), bukan P1013 protokol salah.
    url: process.env.DATABASE_URL ?? "postgresql://localhost:5432/postgres",
  },
});
