/**
 * SMART IDENTITY PHASE 1 — LAYER 4b: CompanyLicense (izin/legalitas perusahaan).
 *
 * Pemisahan tegas (brief §5 layer 4): keanggotaan ≠ izin pemerintah.
 * Sumber pemeriksaan: RegistryDoc (Pindai Izin 360°). verifyStatus dipetakan
 * JUJUR — tanpa dokumen/tanggal → PENDING, bukan VERIFIED. Murni DI.
 */
import type { Prisma } from "@prisma/client";
import type { DbClient } from "./numbering";

export const LICENSE_TYPES = [
  "NIB", "AKTA", "NPWP", "BPW", "PPIU", "PPIU_AKREDITASI", "PIHK", "PIHK_ESCROW",
  "IATA", "MUTHOWIF_SDM", "ASURANSI", "DIGITAL",
] as const;

export const VERIFY_STATUSES = ["VERIFIED", "PENDING", "EXPIRED", "UNAVAILABLE"] as const;

type RegistryDocLike = {
  id: string;
  requirementKey: string;
  docNo: string;
  issuedBy: string;
  validUntil: Date | null;
};

/** Petakan status dokumen registri → status pemeriksaan jujur. */
export function verifyStatusFromDoc(doc: RegistryDocLike): string {
  if (!doc.docNo && !doc.validUntil) return "PENDING";
  if (doc.validUntil) {
    return doc.validUntil.getTime() < Date.now() ? "EXPIRED" : "VERIFIED";
  }
  return "VERIFIED"; // ada nomor dokumen tanpa masa berlaku → tercatat terverifikasi
}

/**
 * Sinkronkan CompanyLicense dari RegistryDoc satu perusahaan (idempoten via
 * legacyRegistryDocId). Menutup K-4: satu izin per baris, dengan status & tanggal.
 */
export async function syncLicensesFromRegistry(
  client: DbClient,
  companyId: string,
  docs: RegistryDocLike[]
): Promise<{ synced: number }> {
  let synced = 0;
  for (const doc of docs) {
    const data: Prisma.CompanyLicenseUncheckedCreateInput = {
      companyId,
      type: doc.requirementKey,
      number: doc.docNo ?? "",
      issuedBy: doc.issuedBy ?? "",
      validUntil: doc.validUntil ?? null,
      verifyStatus: verifyStatusFromDoc(doc),
      lastCheckedAt: new Date(),
      source: doc.requirementKey,
      legacyRegistryDocId: doc.id,
    };
    const existing = await client.companyLicense.findUnique({
      where: { legacyRegistryDocId: doc.id },
    });
    if (existing) {
      await client.companyLicense.update({ where: { id: existing.id }, data });
    } else {
      await client.companyLicense.create({ data });
    }
    synced += 1;
  }
  return { synced };
}

/** Cari Company yang tertaut ke satu RegistryCompany (util). */
export async function findCompanyByRegistryId(client: DbClient, registryCompanyId: string) {
  return client.company.findUnique({
    where: { registryCompanyId },
    include: { licenses: true },
  });
}

/** where pencarian untuk API list. */
export function licenseListWhere(opts: { companyId?: string; type?: string; verifyStatus?: string }): Prisma.CompanyLicenseWhereInput {
  const w: Prisma.CompanyLicenseWhereInput = {};
  if (opts.companyId) w.companyId = opts.companyId;
  if (opts.type) w.type = opts.type;
  if (opts.verifyStatus) w.verifyStatus = opts.verifyStatus;
  return w;
}
