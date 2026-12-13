/**
 * SMART IDENTITY PHASE 2 — Backfill kartu lama → Credential "bayangan" (M4).
 *
 * Setiap MemberCard → 1 Credential dengan:
 *  - cardNo  = nomor lama KTA-… (dipertahankan selamanya — kompatibilitas)
 *  - status  = ikut status kartu lama (ACTIVE/SUSPENDED)
 *  - typeCode dari Member.type, companyId/membershipId dari hasil backfill PHASE 1
 *  - CredentialEvent ISSUED berisi issuedAt lama
 * MemberCard TETAP sumber poin/tier (dual-run) — tidak ada data lama yang berubah.
 * Idempoten via legacyCardId unique; laporan rekonsiliasi wajib dilaporkan.
 */
import type { PrismaClient } from "@prisma/client";
import { shadowFromLegacyCard, typeCodeFromMemberType } from "./credential";

export interface CredentialBackfillReport {
  cards: number;
  shadowsCreated: number;
  shadowsSkipped: number;
  orphansNoMember: number;
  reconciliation: {
    memberCards: number;
    credentials: number;
    credentialsWithLegacyCard: number;
    selisihShadowVsCard: number;
  };
}

/** Jalankan backfill idempoten; kembalikan laporan rekonsiliasi angka nyata. */
export async function runCredentialBackfill(client: PrismaClient): Promise<CredentialBackfillReport> {
  const report: CredentialBackfillReport = {
    cards: 0,
    shadowsCreated: 0,
    shadowsSkipped: 0,
    orphansNoMember: 0,
    reconciliation: {
      memberCards: 0,
      credentials: 0,
      credentialsWithLegacyCard: 0,
      selisihShadowVsCard: 0,
    },
  };

  const cards = await client.memberCard.findMany({
    include: { member: { select: { id: true, type: true } } },
  });
  report.cards = cards.length;

  for (const card of cards) {
    // Adapter PHASE 1: Company + Membership hasil backfill M3 (mungkin belum ada
    // bila backfill identitas belum dijalankan → kartu tetap dibuat tanpa link).
    const company = await client.company.findUnique({ where: { legacyMemberId: card.member.id } });
    const membership = await client.membership.findUnique({ where: { legacyCardId: card.id } });

    const r = await shadowFromLegacyCard(client, {
      cardNo: card.cardNo,
      status: card.status,
      issuedAt: card.issuedAt,
      legacyCardId: card.id,
      typeCode: typeCodeFromMemberType(card.member.type),
      companyId: company?.id,
      membershipId: membership?.id,
    });
    if (r.created) report.shadowsCreated++;
    else report.shadowsSkipped++;
  }
  // MemberCard wajib punya member (FK NOT NULL) → tidak ada kartu yatim; field
  // orphansNoMember dipertahankan untuk bentuk laporan yang stabil.

  // REKONSILIASI: jumlah bayangan adapter vs jumlah kartu lama (harus sama).
  const [cardCount, credCount, credLegacy] = await Promise.all([
    client.memberCard.count(),
    client.credential.count(),
    client.credential.count({ where: { legacyCardId: { not: null } } }),
  ]);
  report.reconciliation = {
    memberCards: cardCount,
    credentials: credCount,
    credentialsWithLegacyCard: credLegacy,
    selisihShadowVsCard: credLegacy - cardCount,
  };
  return report;
}
