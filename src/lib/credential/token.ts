/**
 * SMART IDENTITY PHASE 2 — Token QR ber-hash (SECURITY-PLAN §1, menutup K-3).
 *
 * Token mentah = randomBytes(32).toString("base64url") — opak, tidak berurutan.
 * Disimpan HANYA sebagai SHA-256 hex (tokenHash); token mentah dikembalikan
 * SEKALI saat terbit/rotasi dan ter-embed di QR kartu. Verifikasi token publik
 * (halaman /verify/c/<token>) menyusul di PHASE 4 (M5) sesuai blueprint.
 *
 * Murni DI — bisa menerima PrismaClient maupun TransactionClient dari transaksi.
 */
import { createHash, randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";

type TxClient = Prisma.TransactionClient | PrismaClient;

/** sha256 hex dari token mentah — satu-satunya bentuk yang disimpan. */
export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export interface CreatedToken {
  id: string;
  raw: string; // JANGAN disimpan/log — hanya untuk QR & respons sekali-lihat
  tokenHash: string;
}

/** Buat token baru untuk kartu. kind: PERMANENT | ROTATING | ONE_TIME. */
export async function createToken(
  client: TxClient,
  credentialId: string,
  opts: { kind?: "PERMANENT" | "ROTATING" | "ONE_TIME"; expiresInDays?: number } = {}
): Promise<CreatedToken> {
  const raw = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(raw);
  const expiresAt = opts.expiresInDays ? new Date(Date.now() + opts.expiresInDays * 86400e3) : null;
  const token = await client.credentialToken.create({
    data: { credentialId, tokenHash, kind: opts.kind ?? "PERMANENT", expiresAt },
  });
  return { id: token.id, raw, tokenHash };
}

/**
 * Rotasi: matikan semua token aktif lama (revokedAt) → buat token baru.
 * Token lama setelah rotasi → TIDAK VALID (diuji T-25 di PHASE 4).
 */
export async function rotateToken(
  client: PrismaClient,
  credentialId: string,
  opts: { kind?: "PERMANENT" | "ROTATING" | "ONE_TIME"; byUser?: string; expiresInDays?: number } = {}
): Promise<CreatedToken> {
  return client.$transaction(async (tx) => {
    await tx.credentialToken.updateMany({
      where: { credentialId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const created = await createToken(tx, credentialId, opts);
    await tx.credentialEvent.create({
      data: {
        credentialId,
        event: "TOKEN_ROTATED",
        byUser: opts.byUser ?? "sistem",
        note: "Token QR lama dimatikan (rotasi) — token baru aktif",
      },
    });
    return created;
  });
}

/** Matikan semua token aktif kartu (dipanggil otomatis saat REVOKED). */
export async function revokeTokens(client: TxClient, credentialId: string): Promise<number> {
  const res = await client.credentialToken.updateMany({
    where: { credentialId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return res.count;
}
