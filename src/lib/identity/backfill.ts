/**
 * SMART IDENTITY PHASE 1 — Backfill Adapter (MIGRATION-PLAN.md M3).
 *
 * Memetakan data existing → tabel baru, TANPA mengubah data lama:
 *   1. Member            → Company   (via legacyMemberId, idempoten)
 *   2. Member.type/status → Membership (via legacyMemberId + legacyCardId)
 *   3. RegistryCompany   → Company   (via registryCompanyId, dicocokkan nama)
 *   4. RegistryDoc       → CompanyLicense (via legacyRegistryDocId)
 *
 * Idempoten: jalankan berulang tanpa efek ganda. Akhirnya mencetak
 * REKONSILIASI yang wajib dilaporkan (bukan asumsi). Murni DI (skrip CLI aman).
 */
import type { PrismaClient } from "@prisma/client";
import { ensureCompanyFromMember } from "./company";
import { ensureMembershipFromMember } from "./membership";
import { ensureCompanyFromRegistry, slugifyName } from "./company";
import { syncLicensesFromRegistry } from "./license";

export interface BackfillReport {
  members: number;
  companiesCreated: number;
  companiesSkipped: number;
  membershipsCreated: number;
  membershipsSkipped: number;
  registryTotal: number;
  registryMatched: number;
  registryUnmatchedNames: string[];
  licensesSynced: number;
  reconciliation: {
    members: number;
    companies: number;
    memberships: number;
    companyWithLegacyMember: number;
    selisihCompanyVsMember: number;
    selisihMembershipVsMember: number;
  };
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Jalankan backfill idempoten pada satu klien Prisma (dev/produksi). */
export async function runIdentityBackfill(client: PrismaClient): Promise<BackfillReport> {
  const report: BackfillReport = {
    members: 0,
    companiesCreated: 0,
    companiesSkipped: 0,
    membershipsCreated: 0,
    membershipsSkipped: 0,
    registryTotal: 0,
    registryMatched: 0,
    registryUnmatchedNames: [],
    licensesSynced: 0,
    reconciliation: {
      members: 0,
      companies: 0,
      memberships: 0,
      companyWithLegacyMember: 0,
      selisihCompanyVsMember: 0,
      selisihMembershipVsMember: 0,
    },
  };

  // ---------- 1 & 2: Member → Company + Membership ----------
  const members = await client.member.findMany({
    include: { card: { select: { id: true } } },
  });
  report.members = members.length;

  for (const member of members) {
    const c = await ensureCompanyFromMember(client, member);
    if (c.created) report.companiesCreated++;
    else report.companiesSkipped++;

    const m = await ensureMembershipFromMember(client, member);
    if (m.created) report.membershipsCreated++;
    else report.membershipsSkipped++;
  }

  // ---------- 3 & 4: RegistryCompany → Company + CompanyLicense ----------
  const registry = await client.registryCompany.findMany({
    include: { docs: true },
  });
  report.registryTotal = registry.length;

  // Indeks nama Member/Company lama untuk pencocokan nama (heuristic jujur:
  // kalau ragu, TIDAK ditautkan — masuk laporan unmatched, keputusan petugas).
  const memberNameMap = new Map<string, string>();
  for (const m of members) memberNameMap.set(normalizeName(m.name), m.id);

  for (const reg of registry) {
    const memberId = memberNameMap.get(normalizeName(reg.name));
    if (!memberId) {
      report.registryUnmatchedNames.push(reg.name);
      continue;
    }
    const company = await client.company.findUnique({ where: { legacyMemberId: memberId } });
    if (!company) continue; // seharusnya tidak terjadi setelah langkah 1

    // Tautkan registri bila belum dimiliki Company lain (P2002 → lapor, bukan gagal total)
    if (company.registryCompanyId !== reg.id) {
      const taken = await client.company.findUnique({ where: { registryCompanyId: reg.id } });
      if (taken && taken.id !== company.id) {
        report.registryUnmatchedNames.push(`${reg.name} (registri sudah dipakai company lain)`);
        continue;
      }
      await client.company.update({ where: { id: company.id }, data: { registryCompanyId: reg.id } });
    }
    report.registryMatched++;

    const lic = await syncLicensesFromRegistry(client, company.id, reg.docs);
    report.licensesSynced += lic.synced;
  }

  // ---------- REKONSILIASI ----------
  // Rekonsiliasi M3 membandingkan BARIS ADAPTER (legacy*) dengan sumbernya —
  // bukan total tabel, karena tabel baru juga memuat baris jalur baru yang sah
  // (mis. Membership kategori tambahan di luar Member lama).
  const [memberCount, companyCount, membershipCount, companyLegacy, membershipLegacy] = await Promise.all([
    client.member.count(),
    client.company.count(),
    client.membership.count(),
    client.company.count({ where: { legacyMemberId: { not: null } } }),
    client.membership.count({ where: { legacyMemberId: { not: null } } }),
  ]);
  report.reconciliation = {
    members: memberCount,
    companies: companyCount,
    memberships: membershipCount,
    companyWithLegacyMember: companyLegacy,
    selisihCompanyVsMember: companyLegacy - memberCount,
    selisihMembershipVsMember: membershipLegacy - memberCount,
  };

  return report;
}

// Ekspor kecil untuk skrip/endpoint lain (slugify dipakai saat buat manual).
export { slugifyName, ensureCompanyFromRegistry };
