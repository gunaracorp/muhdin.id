/**
 * SMART IDENTITY PHASE 3 — Kewenangan perusahaan (RBAC-MATRIX §2.2/§2.3).
 *
 * Sumber kebenaran = baris `CompanyPerson` AKTIF (status ACTIVE, endDate null)
 * dari Person yang tertaut pada akun CMS (`User.personId`). Kewenangan DIHITUNG
 * PER-REQUEST: begitu penugasan ENDED (T-02k), akses hilang SEKETIKA tanpa
 * sesi/cache — tidak ada tabel/tanda cache baru yang perlu dibersihkan.
 *
 * Peran internal (SUPER_ADMIN/ADMIN/VERIFIKATOR/...) mempunyai akses sistem luas
 * sesuai RBAC-MATRIX §2.1; peran `COMPANY_STAFF` HANYA berakses lewat penugasan.
 * Isolasi antar-perusahaan = T-19 (pelanggaran → 403 + AuditLog oleh pemanggil).
 */
import type { PrismaClient, Prisma } from "@prisma/client";

type TxClient = Prisma.TransactionClient | PrismaClient;

export interface CompanyAuthorityEntry {
  companyId: string;
  companyName: string;
  position: string;
  category: string;
}

export interface CompanyAuthority {
  personId: string | null;
  personName: string | null;
  companies: CompanyAuthorityEntry[];
}

/** Kumpulkan penugasan AKTIF milik akun (person tertaut). */
export async function getCompanyAuthority(client: TxClient, user: { id: string } | null): Promise<CompanyAuthority> {
  if (!user?.id) return { personId: null, personName: null, companies: [] };
  const account = await client.user.findUnique({
    where: { id: user.id },
    select: {
      personId: true,
      person: { select: { fullName: true } },
    },
  });
  if (!account?.personId) return { personId: null, personName: null, companies: [] };
  const rows = await client.companyPerson.findMany({
    where: { personId: account.personId, status: "ACTIVE", endDate: null },
    include: { company: { select: { name: true } } },
  });
  return {
    personId: account.personId,
    personName: account.person?.fullName ?? null,
    companies: rows.map((r) => ({
      companyId: r.companyId,
      companyName: r.company.name,
      position: r.position,
      category: r.category,
    })),
  };
}

/** Peran internal yang melihat SEMUA perusahaan (RBAC-MATRIX §2.1). */
export const INTERNAL_PORTAL_ROLES = [
  "SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER",
] as const;

export interface AccessCheck {
  allowed: boolean;
  reason?: string;
}

/**
 * Periksa akses baca/kelola satu perusahaan.
 *  - peran internal → diizinkan (teraudit tetap di route).
 *  - COMPANY_STAFF → wajib penugasan AKTIF di perusahaan tsb (T-02k/T-19).
 */
export async function checkCompanyAccess(
  client: TxClient,
  user: { id: string; role: string } | null,
  companyId: string
): Promise<AccessCheck> {
  if (!user) return { allowed: false, reason: "Tidak terautentikasi." };
  if ((INTERNAL_PORTAL_ROLES as readonly string[]).includes(user.role)) return { allowed: true };
  const authority = await getCompanyAuthority(client, user);
  if (!authority.personId) return { allowed: false, reason: "Akun tidak tertaut ke Person." };
  const okRow = authority.companies.find((c) => c.companyId === companyId);
  if (!okRow) return { allowed: false, reason: "Tidak punya kewenangan pada perusahaan ini (T-19)." };
  return { allowed: true };
}
