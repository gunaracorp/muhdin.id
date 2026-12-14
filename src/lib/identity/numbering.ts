/**
 * SMART IDENTITY PHASE 1 — Penghitung nomor aman-konkurensi (menutup Temuan K-1).
 *
 * Mengganti pola `count() + 1` dengan upsert + increment dalam SATU transaksi:
 *  - SQLite  : tulis serial → aman.
 *  - Postgres: upsert compound-PK mengunci baris sequence → dua proses paralel
 *              tetap mendapat nomor berbeda (tidak ada P2002 pada nomor kartu).
 * Tabrakan upsert yang tersisa (P2002) di-retry maksimal 3×.
 *
 * PHASE 2: mendukung PEMANGGILAN BERSARANG — bila dioper TransactionClient dari
 * transaksi induk (mis. issueCredential), upsert berjalan langsung tanpa membuka
 * transaksi baru (Prisma tidak mengizinkan transaksi bersarang); atomisitas
 * dijamin oleh transaksi induk. Bila dioper PrismaClient berdiri sendiri,
 * dibungkus transaksi sendiri seperti sebelumnya.
 *
 * Murni DI (tanpa import db global) agar dapat dipakai API route maupun
 * skrip CLI (bun) dengan klien Prisma masing-masing.
 */
import type { Prisma, PrismaClient } from "@prisma/client";

export type DbClient = PrismaClient | Prisma.TransactionClient;

export type SequenceScope =
  | "MUM" // nomor Membership (MUM-2026-000001)
  | "MUH-BPW"
  | "MUH-PPIU"
  | "MUH-PIHK"
  | "MUH-PER"
  | "BKG"
  | "BNF"
  | "SERT"
  | (string & {});

/** Ambil nilai berikutnya untuk (scope, year) dan format `SCOPE-YYYY-######`. */
export async function nextSequenceValue(
  client: DbClient,
  scope: SequenceScope,
  year: number = new Date().getFullYear(),
  width = 6
): Promise<string> {
  // Di dalam transaksi induk: upsert langsung (atomisitas dari transaksi induk).
  // Catatan: PrismaClient secara struktural memenuhi TransactionClient, jadi
  // pengecekan dilakukan runtime (tanpa type predicate agar TS tidak salah
  // menyempitkan union menjadi never).
  const hasTx = typeof (client as { $transaction?: unknown }).$transaction === "function";
  const asTx = client as Prisma.TransactionClient;
  const asFull = client as PrismaClient;
  if (!hasTx) {
    const row = await asTx.idSequence.upsert({
      where: { scope_year: { scope, year } },
      create: { scope, year, last: 1 },
      update: { last: { increment: 1 } },
    });
    return `${scope}-${year}-${String(row.last).padStart(width, "0")}`;
  }

  // Berdiri sendiri: bungkus transaksi + retry P2002.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await asFull.$transaction(async (tx) => {
        const row = await tx.idSequence.upsert({
          where: { scope_year: { scope, year } },
          create: { scope, year, last: 1 },
          update: { last: { increment: 1 } },
        });
        return `${scope}-${year}-${String(row.last).padStart(width, "0")}`;
      });
    } catch (e) {
      // P2002 = dua proses balapan membuat baris sequence — ulangi.
      const code = (e as { code?: string })?.code;
      if (code !== "P2002" || attempt === 2) throw e;
    }
  }
  throw new Error(`Gagal membuat nomor berurutan untuk ${scope}-${year}.`);
}
