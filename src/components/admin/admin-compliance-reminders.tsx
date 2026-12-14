"use client";

/**
 * SMART IDENTITY PHASE 7 — Compliance Intelligence: Pengingat berjenjang &
 * Laporan (ROADMAP fase 7). Section dalam panel Compliance Checker:
 * ringkasan tier 90/60/30/14/7 hari + LEWAT, daftar dokumen perlu perhatian
 * (filter + cari), kirim pengingat per perusahaan / sweep harian idempoten,
 * dan unduh laporan CSV. GUARDRAIL: pengingat hanya untuk dokumen BERTANGGAL —
 * dokumen tanpa tanggal ditampilkan sebagai "tidak diperingatkan".
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiGet, apiSend, formatDateTime } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Icon } from "@/components/site/icon";

interface ReminderItem {
  companyId: string; companyName: string; nib: string; docId: string;
  requirementKey: string; docNo: string; validUntil: string; daysLeft: number;
  tier: "LEWAT" | "D7" | "D14" | "D30" | "D60" | "D90" | "AMAN";
}
interface CompanySummary {
  companyId: string; companyName: string; nib: string;
  worstTier: "LEWAT" | "D7" | "D14" | "D30" | "D60" | "D90" | "AMAN";
  count: number; noDate: number;
}
interface ReminderReport {
  items: ReminderItem[];
  byTier: Record<string, number>;
  companies: CompanySummary[];
  noDateDocs: number;
  totalDocs: number;
}

const TIER_LABEL: Record<string, string> = {
  LEWAT: "Lewat", D7: "≤ 7 hari", D14: "≤ 14 hari", D30: "≤ 30 hari",
  D60: "≤ 60 hari", D90: "≤ 90 hari", AMAN: "Aman",
};
const TIER_TONE: Record<string, string> = {
  LEWAT: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  D7: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300",
  D14: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  D30: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  D60: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300",
  D90: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  AMAN: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
};
const TIERS = ["LEWAT", "D7", "D14", "D30", "D60", "D90"];

export function ComplianceReminders() {
  const { toast } = useToast();
  const [report, setReport] = useState<ReminderReport | null>(null);
  const [tier, setTier] = useState<string>("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastSweep, setLastSweep] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setReport(await apiGet<ReminderReport>("/api/compliance/reminders"));
    } catch {
      setReport({ items: [], byTier: {}, companies: [], noDateDocs: 0, totalDocs: 0 });
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    if (!report) return [];
    return report.items.filter(
      (i) =>
        (!tier || i.tier === tier) &&
        (!q || `${i.companyName} ${i.nib} ${i.requirementKey} ${i.docNo}`.toLowerCase().includes(q.toLowerCase()))
    );
  }, [report, tier, q]);

  const send = async (companyId?: string) => {
    setBusy(true);
    try {
      const res = companyId
        ? await apiSend<{ message: string }>("/api/compliance/reminders", "POST", { action: "send", companyId })
        : await apiSend<{ message: string }>("/api/compliance/reminders", "POST", { action: "sweep" });
      toast({ title: companyId ? "Pengingat terkirim ✓" : "Pengingat harian selesai ✓", description: res.message });
      if (!companyId) setLastSweep(res.message);
      await load();
    } catch (e) {
      toast({ title: "Pengingat gagal", description: (e as Error).message, variant: "destructive" });
    } finally { setBusy(false); }
  };

  if (!report) return <Skeleton className="h-56 w-full" />;

  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.15em] text-gold-deep">
        <Icon name="bell-ring" className="h-4 w-4" aria-hidden />
        Pengingat Berjenjang — Compliance Intelligence (PHASE 7)
      </p>
      <h2 className="mt-1 text-lg font-black">Reminder 90/60/30/14/7 hari + lewat masa berlaku</h2>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground">
        Hanya dokumen <b>bertanggal</b> yang diperingatkan (guardrail ROADMAP fase 7). {report.noDateDocs} dokumen
        tanpa tanggal dilaporkan sebagai "tidak diperingatkan". Pengingat dicatat pada jejak audit sekretariat.
      </p>

      {/* Ringkasan tier */}
      <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {TIERS.map((t) => (
          <button key={t} className={`rounded-lg px-2 py-2 text-center transition ${tier === t ? "ring-2 ring-emerald-500" : ""} ${TIER_TONE[t]}`} onClick={() => setTier(tier === t ? "" : t)}>
            <div className="text-xl font-black">{report.byTier[t] ?? 0}</div>
            <div className="text-[10px] font-bold uppercase tracking-wide opacity-80">{TIER_LABEL[t]}</div>
          </button>
        ))}
      </div>

      {/* Aksi */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy || !report.companies.length} onClick={() => send(undefined)}>
          {busy ? "Memproses…" : "🔔 Jalankan Pengingat Harian (semua)"}
        </Button>
        <a href="/api/compliance/export" download>
          <Button size="sm" variant="outline">📊 Unduh Laporan CSV</Button>
        </a>
        <span className="text-xs text-muted-foreground">{report.totalDocs} dokumen bertanggal · {report.companies.length} perusahaan perlu perhatian</span>
      </div>
      {lastSweep && <div className="mt-2 rounded-md border px-2 py-1 text-xs text-muted-foreground">Sweep terakhir: {formatDateTime(new Date().toISOString())} — {lastSweep}</div>}

      {/* Perusahaan terburuk dulu */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-xs">
          <thead>
            <tr className="border-b text-[10px] uppercase tracking-wide text-muted-foreground">
              <th className="py-1 pr-2">Perusahaan</th><th className="py-1 pr-2">NIB</th>
              <th className="py-1 pr-2">Tier terburuk</th><th className="py-1 pr-2">Perlu perhatian</th>
              <th className="py-1 pr-2">Tanpa tanggal</th><th className="py-1"></th>
            </tr>
          </thead>
          <tbody>
            {report.companies.slice(0, 12).map((c) => (
              <tr key={c.companyId} className="border-b/50">
                <td className="py-1 pr-2 font-bold">{c.companyName}</td>
                <td className="py-1 pr-2 font-mono">{c.nib}</td>
                <td className="py-1 pr-2"><Badge className={`text-[10px] ${TIER_TONE[c.worstTier]}`}>{TIER_LABEL[c.worstTier]}</Badge></td>
                <td className="py-1 pr-2">{c.count}</td>
                <td className="py-1 pr-2 text-muted-foreground">{c.noDate}</td>
                <td className="py-1"><Button size="sm" variant="outline" disabled={busy} onClick={() => send(c.companyId)}>Kirim</Button></td>
              </tr>
            ))}
            {!report.companies.length && (
              <tr><td colSpan={6} className="py-3 text-center text-muted-foreground">Tidak ada dokumen jatuh tempo — semua aman.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Daftar dokumen */}
      <div className="mt-4">
        <div className="flex flex-wrap items-center gap-2">
          <select className="rounded-md border bg-transparent px-2 py-1.5 text-xs" value={tier} onChange={(e) => setTier(e.target.value)}>
            <option value="">Semua tier</option>
            {TIERS.map((t) => <option key={t} value={t}>{TIER_LABEL[t]}</option>)}
          </select>
          <input className="w-56 rounded-md border bg-transparent px-2 py-1.5 text-xs" placeholder="Cari perusahaan / NIB / jenis…" value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="text-xs text-muted-foreground">{filtered.length} dokumen</span>
        </div>
        <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
          {filtered.slice(0, 40).map((i) => (
            <div key={i.docId} className="flex flex-wrap items-center gap-2 rounded border px-2 py-1 text-xs">
              <Badge className={`text-[10px] ${TIER_TONE[i.tier]}`}>{TIER_LABEL[i.tier]}</Badge>
              <b>{i.companyName}</b>
              <span className="uppercase tracking-wide text-muted-foreground">{i.requirementKey}</span>
              <span className="font-mono text-muted-foreground">{i.docNo || "tanpa nomor"}</span>
              <span className="ml-auto text-muted-foreground">
                {i.daysLeft < 0 ? `lewat ${Math.abs(i.daysLeft)} hari` : `${i.daysLeft} hari lagi`} · s.d. {i.validUntil.slice(0, 10)}
              </span>
            </div>
          ))}
          {!filtered.length && <div className="py-2 text-center text-xs text-muted-foreground">Tidak ada dokumen pada filter ini.</div>}
        </div>
      </div>
    </div>
  );
}
