/**
 * SMART IDENTITY PHASE 1 — LAYER 1: Company Identity.
 *
 * Satu perusahaan punya satu Company permanen. Adapter dari data existing:
 *  - Member (anggota B2B)     → Company.legacyMemberId
 *  - RegistryCompany (izin)   → Company.registryCompanyId
 * Menutup Temuan K-5 (dua model perusahaan tak terhubung) tanpa memindah data.
 * Murni DI — aman untuk API route dan skrip CLI.
 */
import type { Prisma } from "@prisma/client";
import type { DbClient } from "./numbering";

/** Slug pendek dari nama (a-z0-9, strip). */
export function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "perusahaan";
}

type MemberLike = {
  id: string;
  name: string;
  city?: string | null;
  province?: string | null;
};

type RegistryLike = {
  id: string;
  nib: string;
  name: string;
  legalEntity?: string | null;
  city?: string | null;
  province?: string | null;
};

/** Buat Company dengan slug unik (retry suffix -2, -3, … saat tabrakan). */
async function createCompanyWithSlug(
  client: DbClient,
  data: { name: string; legalEntity?: string; city?: string; province?: string }
) {
  const base = slugifyName(data.name);
  for (let n = 1; n <= 20; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    try {
      return await client.company.create({
        data: {
          name: data.name,
          slug,
          legalEntity: data.legalEntity ?? "PT",
          city: data.city ?? "",
          province: data.province ?? "",
        },
      });
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code !== "P2002") throw e; // tabrakan slug → coba suffix berikutnya
    }
  }
  throw new Error(`Gagal membuat slug unik untuk "${data.name}".`);
}

/**
 * Pastikan ada Company untuk satu Member anggota (idempoten via legacyMemberId).
 * Mengembalikan { company, created }.
 */
export async function ensureCompanyFromMember(
  client: DbClient,
  member: MemberLike
): Promise<{ company: { id: string; slug: string; name: string }; created: boolean }> {
  const existing = await client.company.findUnique({
    where: { legacyMemberId: member.id },
  });
  if (existing) return { company: existing, created: false };
  const company = await createCompanyWithSlug(client, {
    name: member.name,
    city: member.city ?? "",
    province: member.province ?? "",
  });
  const linked = await client.company.update({
    where: { id: company.id },
    data: { legacyMemberId: member.id },
  });
  return { company: linked, created: true };
}

/**
 * Pastikan ada Company untuk satu RegistryCompany (idempoten via registryCompanyId).
 * legalEntity diambil dari registri bila ada.
 */
export async function ensureCompanyFromRegistry(
  client: DbClient,
  reg: RegistryLike
): Promise<{ company: { id: string; slug: string; name: string }; created: boolean }> {
  const existing = await client.company.findUnique({
    where: { registryCompanyId: reg.id },
  });
  if (existing) return { company: existing, created: false };
  const company = await createCompanyWithSlug(client, {
    name: reg.name,
    legalEntity: reg.legalEntity ?? undefined,
    city: reg.city ?? "",
    province: reg.province ?? "",
  });
  const linked = await client.company.update({
    where: { id: company.id },
    data: { registryCompanyId: reg.id },
  });
  return { company: linked, created: true };
}

/**
 * Tautkan satu Company ke RegistryCompany spesifik (dipanggil admin dari UI).
 * Menolak bila registri sudah dipakai Company lain (P2002 dilempar Prisma).
 */
export async function linkRegistryToCompany(
  client: DbClient,
  companyId: string,
  registryCompanyId: string
) {
  return client.company.update({
    where: { id: companyId },
    data: { registryCompanyId },
  });
}

/** Cari Company aktif berasal dari Member (adapter) — util kecil. */
export async function findCompanyByMemberId(client: DbClient, memberId: string) {
  return client.company.findUnique({
    where: { legacyMemberId: memberId },
    include: { memberships: true, licenses: true },
  });
}

/** Prisma where pembantu untuk filter pencarian (dipakai API list). */
export function companySearchWhere(q: string): Prisma.CompanyWhereInput | undefined {
  if (!q) return undefined;
  return {
    OR: [
      { name: { contains: q } },
      { slug: { contains: q } },
      { city: { contains: q } },
      { province: { contains: q } },
    ],
  };
}
