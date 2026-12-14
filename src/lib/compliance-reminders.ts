/**
 * SMART IDENTITY PHASE 7 — Reminder berjenjang kepatuhan (ROADMAP fase 7).
 * Di atas engine existing (compliance-engine/license-engine — Pindai Izin 360°):
 * memetakan masa berlaku RegistryDoc ke tier pengingat 90/60/30/14/7 hari dan
 * LEWAT, untuk LAPORAN dan PENGINGAT sekretariat.
 *
 * GUARDRAIL (ROADMAP fase 7): pengingat HANYA untuk dokumen bertanggal
 * (validUntil ≠ null). Dokumen tanpa tanggal dikeluarkan dari semua tier dan
 * hanya dilaporkan sebagai "tanpa tanggal — tidak diperingatkan".
 */

import type { PrismaClient, Prisma } from "@prisma/client";

export type TierKey = "LEWAT" | "D7" | "D14" | "D30" | "D60" | "D90" | "AMAN";

export const TIER_ORDER: TierKey[] = ["LEWAT", "D7", "D14", "D30", "D60", "D90", "AMAN"];

export const TIER_LABEL: Record<TierKey, string> = {
  LEWAT: "Lewat masa berlaku",
  D7: "≤ 7 hari",
  D14: "≤ 14 hari",
  D30: "≤ 30 hari",
  D60: "≤ 60 hari",
  D90: "≤ 90 hari",
  AMAN: "Aman (> 90 hari)",
};

export const TIER_TONE: Record<TierKey, string> = {
  LEWAT: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  D7: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300",
  D14: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  D30: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  D60: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
  D90: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  AMAN: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
};

/** Tier pengingat dari sisa hari; null = dokumen tanpa tanggal (tidak diperingatkan). */
export function tierOf(daysLeft: number): TierKey {
  if (daysLeft < 0) return "LEWAT";
  if (daysLeft <= 7) return "D7";
  if (daysLeft <= 14) return "D14";
  if (daysLeft <= 30) return "D30";
  if (daysLeft <= 60) return "D60";
  if (daysLeft <= 90) return "D90";
  return "AMAN";
}

export function daysLeftOf(validUntil: Date, now = new Date()): number {
  return Math.floor((validUntil.getTime() - now.getTime()) / 86_400_000);
}

export interface ReminderItem {
  companyId: string;
  companyName: string;
  nib: string;
  docId: string;
  requirementKey: string;
  docNo: string;
  validUntil: string;
  daysLeft: number;
  tier: TierKey;
}

export interface CompanyReminderSummary {
  companyId: string;
  companyName: string;
  nib: string;
  worstTier: TierKey;
  count: number; // dokumen bertanggal yang perlu perhatian (≤90 / lewat)
  noDate: number; // dokumen tanpa tanggal (tidak diperingatkan)
}

export interface ReminderReport {
  items: ReminderItem[]; // hanya dokumen bertanggal perlu perhatian (bukan AMAN)
  byTier: Record<TierKey, number>;
  companies: CompanyReminderSummary[]; // terurut terburuk dulu
  noDateDocs: number; // total dokumen tanpa tanggal (dilaporkan, tak diperingatkan)
  totalDocs: number;
}

/** Kumpulkan seluruh pengingat dari RegistryDoc (dokumen bertanggal saja). */
export async function collectReminders(
  db: PrismaClient | Prisma.TransactionClient,
  now = new Date()
): Promise<ReminderReport> {
  const docs = await db.registryDoc.findMany({
    where: { validUntil: { not: null } },
    include: { company: { select: { id: true, name: true, nib: true } } },
    orderBy: { validUntil: "asc" },
  });
  const noDateDocs = await db.registryDoc.count({ where: { validUntil: null } });

  const byTier: Record<TierKey, number> = { LEWAT: 0, D7: 0, D14: 0, D30: 0, D60: 0, D90: 0, AMAN: 0 };
  const items: ReminderItem[] = [];
  const perCompany = new Map<string, CompanyReminderSummary>();

  for (const d of docs) {
    const daysLeft = daysLeftOf(d.validUntil as Date, now);
    const tier = tierOf(daysLeft);
    byTier[tier] += 1;
    if (tier !== "AMAN") {
      items.push({
        companyId: d.company.id,
        companyName: d.company.name,
        nib: d.company.nib,
        docId: d.id,
        requirementKey: d.requirementKey,
        docNo: d.docNo,
        validUntil: (d.validUntil as Date).toISOString(),
        daysLeft,
        tier,
      });
    }
    const c = perCompany.get(d.company.id) ?? {
      companyId: d.company.id,
      companyName: d.company.name,
      nib: d.company.nib,
      worstTier: "AMAN" as TierKey,
      count: 0,
      noDate: 0,
    };
    if (tier !== "AMAN") c.count += 1;
    if (TIER_ORDER.indexOf(tier) < TIER_ORDER.indexOf(c.worstTier)) c.worstTier = tier;
    perCompany.set(d.company.id, c);
  }

  // Dokumen tanpa tanggal dihitung per perusahaan (dilaporkan, tak diperingatkan).
  const noDateByCompany = await db.registryDoc.groupBy({
    by: ["companyId"],
    where: { validUntil: null },
    _count: { _all: true },
  });
  for (const g of noDateByCompany) {
    const c = perCompany.get(g.companyId);
    if (c) c.noDate = g._count._all;
  }

  const companies = [...perCompany.values()]
    .filter((c) => c.count > 0)
    .sort((a, b) => TIER_ORDER.indexOf(a.worstTier) - TIER_ORDER.indexOf(b.worstTier) || b.count - a.count);

  return { items, byTier, companies, noDateDocs, totalDocs: docs.length };
}

/** Ringkas daftar dokumen perusahaan untuk isi pengingat (maks 8, terburuk dulu). */
export function summarizeForNotification(report: ReminderReport, companyId: string): { worstTier: TierKey; count: number; docs: string[] } {
  const docs = report.items.filter((i) => i.companyId === companyId);
  const worstTier = docs.reduce<TierKey>(
    (w, i) => (TIER_ORDER.indexOf(i.tier) < TIER_ORDER.indexOf(w) ? i.tier : w),
    "AMAN"
  );
  return {
    worstTier,
    count: docs.length,
    docs: docs.slice(0, 8).map((i) => `${i.requirementKey} — ${TIER_LABEL[i.tier]} (${i.daysLeft < 0 ? `${Math.abs(i.daysLeft)} hari lewat` : `${i.daysLeft} hari lagi`})`),
  };
}
