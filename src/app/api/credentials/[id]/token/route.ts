import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { rotateToken, revokeTokens } from "@/lib/credential/token";

/**
 * SMART IDENTITY PHASE 4 (M5) — Regenerasi & pencabutan token QR per kartu.
 * GET  : metadata token (TANPA raw/hash) — jumlah aktif, terakhir dipakai.
 * POST : {action:"rotate"} → token baru; **raw dikembalikan SEKALI-LIHAT**
 *        untuk QR (jangan disimpan/log); token lama langsung MATI (T-25).
 *        {action:"revoke"} → semua token aktif dimatikan.
 * Peran: SUPER_ADMIN / ADMIN / CARD_ISSUER (penerbit kartu).
 */
const WRITE_ROLES = ["SUPER_ADMIN", "ADMIN", "CARD_ISSUER"];

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  const { id } = await ctx.params;
  try {
    const cred = await db.credential.findUnique({ where: { id } });
    if (!cred) return fail("Kartu tidak ditemukan.", 404);
    const tokens = await db.credentialToken.findMany({
      where: { credentialId: id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, kind: true, createdAt: true, revokedAt: true, expiresAt: true, useCount: true, lastUsedAt: true },
    });
    return ok({
      credential: { id: cred.id, cardNo: cred.cardNo, status: cred.status, typeCode: cred.typeCode },
      tokens,
      activeCount: tokens.filter((t) => !t.revokedAt && (!t.expiresAt || t.expiresAt > new Date())).length,
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat token.", 500);
  }
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(WRITE_ROLES);
  if (denied) return denied;
  const { id } = await ctx.params;
  try {
    const body = await req.json().catch(() => ({}));
    const action = String((body as { action?: string }).action || "rotate");
    const user = await requireAdmin();
    const cred = await db.credential.findUnique({
      where: { id },
      include: { company: { select: { name: true } } },
    });
    if (!cred) return fail("Kartu tidak ditemukan.", 404);
    if (cred.status === "REVOKED" || cred.status === "SUPERSEDED") {
      return fail(`Kartu berstatus ${cred.status} — token tidak dapat diregenerasi.`);
    }

    if (action === "revoke") {
      const count = await revokeTokens(db, id);
      void logAudit(req, {
        action: "TOKEN_REVOKED",
        entity: "Credential",
        entityId: cred.cardNo,
        detail: `${count} token QR dimatikan oleh ${user?.name ?? "sistem"}`,
      });
      return ok({ revoked: count });
    }

    // action === "rotate" (default) — T-25: token lama mati SEKETIKA.
    const expiresInDays = Number((body as { expiresInDays?: number }).expiresInDays) || undefined;
    const created = await rotateToken(db, id, {
      kind: (body as { kind?: "PERMANENT" | "ROTATING" | "ONE_TIME" }).kind ?? "PERMANENT",
      byUser: user?.name ?? "sistem",
      expiresInDays,
    });
    void logAudit(req, {
      action: "TOKEN_ROTATED",
      entity: "Credential",
      entityId: cred.cardNo,
      detail: `Token QR baru untuk ${cred.company?.name ?? cred.cardNo} oleh ${user?.name ?? "sistem"} — raw hanya ditampilkan sekali di UI`,
    });
    return ok({
      // SEKALI-LIHAT: raw tidak disimpan di mana pun (hash-only di DB).
      raw: created.raw,
      verifyUrl: `/verify/c/${created.raw}`,
      hint: "Simpan sekarang — token ini tidak akan ditampilkan lagi. Token lama sudah mati.",
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal mengubah token.", 500);
  }
}
