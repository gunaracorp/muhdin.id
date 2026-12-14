/**
 * SMART IDENTITY PHASE 1 — LAYER 2 & 3: Person + hubungan Company↔Person.
 *
 * Aturan (brief §6 Product 04): berakhirnya hubungan TIDAK menghapus person —
 * status ENDED + endDate, histori tetap. Person aktif kewenangan perusahaan;
 * person ENDED kehilangan kewenangan seketika (diuji T-02k). Murni DI.
 */
import type { Prisma } from "@prisma/client";
import type { DbClient } from "./numbering";

export const POSITIONS = [
  "DIREKTUR", "PEMILIK", "PENANGGUNG_JAWAB", "PIC", "MANAJER", "STAFF", "TOUR_LEADER",
] as const;

export const RELATIONSHIP_STATUSES = ["ACTIVE", "ENDED", "PENDING_APPROVAL"] as const;

/** Buat Person baru (tanpa NIK wajib — data minimum UU 27/2022). */
export async function createPerson(
  client: DbClient,
  data: { fullName: string; email?: string; phone?: string; photoPath?: string }
) {
  return client.person.create({ data });
}

/** Buka hubungan orang↔perusahaan (default menunggu persetujuan). */
export async function createRelationship(
  client: DbClient,
  data: {
    companyId: string;
    personId: string;
    position: string;
    category?: string;
    appointmentRef?: string;
    autoApprove?: boolean; // hanya jalur berizin (role admin) yang boleh true
    approvedBy?: string;
  }
) {
  return client.companyPerson.create({
    data: {
      companyId: data.companyId,
      personId: data.personId,
      position: data.position,
      category: data.category ?? "OPERASIONAL",
      appointmentRef: data.appointmentRef ?? null,
      status: data.autoApprove ? "ACTIVE" : "PENDING_APPROVAL",
      approvedBy: data.autoApprove ? (data.approvedBy ?? "sistem") : null,
    },
    include: { person: { select: { fullName: true } } },
  });
}

/** Setujui hubungan (separation of duties: bukan pengusul yang sama idealnya). */
export async function approveRelationship(client: DbClient, id: string, approvedBy: string) {
  return client.companyPerson.update({
    where: { id },
    data: { status: "ACTIVE", approvedBy, startDate: new Date() },
  });
}

/**
 * Akhiri hubungan: status ENDED + endDate. Person & Company tetap ada (arsip).
 * Kartu personal berafiliasi dibatasi oleh relasi aktif di PHASE 3 (T-02k).
 */
export async function endRelationship(client: DbClient, id: string) {
  return client.companyPerson.update({
    where: { id },
    data: { status: "ENDED", endDate: new Date() },
  });
}

/** where pencarian untuk API list. */
export function relationshipListWhere(opts: { companyId?: string; personId?: string; status?: string }): Prisma.CompanyPersonWhereInput {
  const w: Prisma.CompanyPersonWhereInput = {};
  if (opts.companyId) w.companyId = opts.companyId;
  if (opts.personId) w.personId = opts.personId;
  if (opts.status) w.status = opts.status;
  return w;
}
