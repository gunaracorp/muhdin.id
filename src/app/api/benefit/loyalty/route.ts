import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/ratelimit";
import { resolveLoyaltyByCredential, type LoyaltyLink } from "@/lib/benefit-network";

/**
 * SMART IDENTITY PHASE 8 — Loyalty taut Credential (ROADMAP fase 8).
 * GET /api/benefit/loyalty?cardNo=<MUH-…|KTA-…>
 * Baca-only: saldo poin, tier, riwayat ledger terakhir, dan jumlah tebusan
 * di titik poin yang DITAUT ke Credential (kartu lama / email person).
 *
 * GUARDRAIL fase 8 — poin ≠ izin: endpoint ini tidak pernah menulis apa pun;
 * status Credential tidak memengaruhi poin dan poin tidak memengaruhi status
 * Credential. Tautan yang belum ada TIDAK dibuat otomatis.
 */
export async function GET(req: NextRequest) {
  if (!rateLimit(req, "benefit-loyalty", 30, 60_000)) {
    return fail("Terlalu banyak percobaan. Coba lagi beberapa saat.", 429);
  }
  try {
    const raw = req.nextUrl.searchParams.get("cardNo") || "";
    if (!raw.trim()) return fail("Parameter cardNo wajib diisi.", 422);
    const link = await resolveLoyaltyByCredential(db, raw);
    if (!link) return fail("Credential tidak ditemukan pada registri.", 404);

    if (!link.linked || !link.card) {
      return ok({ ...link, ledger: [], redemptions: 0 });
    }

    const card = await db.memberCard.findUnique({ where: { cardNo: link.card.cardNo } });
    if (!card) return ok({ ...link, ledger: [], redemptions: 0 });

    const ledger = await db.pointLedger.findMany({
      where: { cardId: card.id },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { delta: true, reason: true, note: true, balanceAfter: true, createdAt: true },
    });
    const redemptions = await db.benefitRedemption.count({ where: { cardId: card.id } });

    const out: LoyaltyLink & { ledger: typeof ledger; redemptions: number } = {
      ...link,
      ledger,
      redemptions,
    };
    return ok(out);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat loyalty.", 500);
  }
}
