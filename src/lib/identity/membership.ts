/**
 * SMART IDENTITY PHASE 1 — LAYER 4a: Membership (keanggotaan MUHDIN).
 * TERPISAH dari izin pemerintah (CompanyLicense). Kategori mengikuti kegiatan
 * perusahaan; status keanggotaan TIDAK pernah diklaim sebagai status izin.
 * Nomor dari sequencer IdSequence (MUM-YYYY-######). Murni DI.
 */
import type { DbClient } from "./numbering";
import { nextSequenceValue } from "./numbering";

export const MEMBERSHIP_CATEGORIES = ["BPW", "PPIU", "PIHK", "PROFESSIONAL", "UMUM"] as const;
export type MembershipCategory = (typeof MEMBERSHIP_CATEGORIES)[number];

export const MEMBERSHIP_STATUSES = ["PENDING", "ACTIVE", "SUSPENDED", "EXPIRED", "REVOKED"] as const;

type MemberLike = {
  id: string;
  type: string;
  status: string;
  card?: { id: string } | null;
};

/** Petakan tipe Member lama → kategori keanggotaan baru (heuristic, aman). */
export function categoryFromMemberType(type: string): MembershipCategory {
  const t = (type || "").toUpperCase();
  if (t.includes("PPIU")) return "PPIU";
  if (t.includes("PIHK")) return "PIHK";
  if (t.includes("BPW") || t.includes("BIRO") || t.includes("TRAVEL")) return "BPW";
  return "UMUM";
}

/** Petakan status Member lama → status Membership (keanggotaan ≠ izin). */
export function statusFromMemberStatus(status: string): string {
  const s = (status || "").toUpperCase();
  if (s === "TERVERIFIKASI") return "ACTIVE";
  if (s === "PENDING") return "PENDING";
  // Status lain (REJECTED/SUSPENDED/…) aman → menunggu pemeriksaan, bukan ACTIVE.
  return "PENDING";
}

/**
 * Pastikan ada Membership hasil adapter untuk satu Member (idempoten via
 * legacyMemberId). Nomor baru MUM-… hanya dibuat saat pertama kali.
 */
export async function ensureMembershipFromMember(
  client: DbClient,
  member: MemberLike
): Promise<{ membership: { id: string; number: string; status: string; category: string }; created: boolean }> {
  const existing = await client.membership.findUnique({
    where: { legacyMemberId: member.id },
  });
  if (existing) return { membership: existing, created: false };

  const number = await nextSequenceValue(client, "MUM");
  const created = await client.membership.create({
    data: {
      number,
      holderKind: "COMPANY",
      category: categoryFromMemberType(member.type),
      status: statusFromMemberStatus(member.status),
      approvedAt: statusFromMemberStatus(member.status) === "ACTIVE" ? new Date() : null,
      legacyMemberId: member.id,
      legacyCardId: member.card?.id ?? null,
    },
  });
  return { membership: created, created: true };
}

/** Buat Membership baru (jalur baru — tanpa legacy). holder wajib tepat satu. */
export async function createMembership(
  client: DbClient,
  data: { holderKind: "COMPANY" | "PERSON"; companyId?: string; personId?: string; category: MembershipCategory; approved?: boolean }
) {
  const number = await nextSequenceValue(client, "MUM");
  const status = data.approved ? "ACTIVE" : "PENDING";
  return client.membership.create({
    data: {
      number,
      holderKind: data.holderKind,
      companyId: data.holderKind === "COMPANY" ? (data.companyId ?? null) : null,
      personId: data.holderKind === "PERSON" ? (data.personId ?? null) : null,
      category: data.category,
      status,
      approvedAt: data.approved ? new Date() : null,
    },
  });
}
