"use client";

/**
 * SMART IDENTITY PHASE 8 — Benefit & Business Network (ROADMAP fase 8).
 * Section dalam panel Benefit & Poin KTA:
 *  1. Loyalty taut Credential: cari nomor credential (MUH-…/KTA-…) → kartu
 *     poin tertaut (saldo, tier, riwayat ledger, tebusan). Read-only.
 *  2. Integritas Academy↔Certificate: pindai seluruh sertifikat vs jejak
 *     enrollment — daftar anomali (tanpa enrollment / belum selesai / skor di
 *     bawah ambang / skor tidak konsisten).
 * GUARDRAIL: poin ≠ izin — UI tidak menyediakan jalur mengubah status izin
 * dari poin, dan sebaliknya.
 */

import { useState } from "react";
import { apiGet } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

interface LoyaltyCard { cardNo: string; tier: string; points: number; status: string; memberName: string }
interface LedgerRow { delta: number; reason: string; note: string | null; balanceAfter: number; createdAt: string }
interface LoyaltyResult {
  linked: boolean; reason?: string;
  credential: { cardNo: string; typeCode: string; holderKind: string; status: string; holderName: string } | null;
  card: LoyaltyCard | null;
  ledger?: LedgerRow[];
  redemptions?: number;
}
interface IntegrityFinding {
  code: string; holderName: string; courseSlug: string; issuedAt: string;
  issue: "TANPA_ENROLLMENT" | "BELUM_SELESAI" | "SKOR_DI_BAWAH_AMBANG" | "SKOR_TIDAK_KONSISTEN";
  detail: string;
}
const ISSUE_LABEL: Record<string, string> = {
  TANPA_ENROLLMENT: "Tanpa jejak enrollment",
  BELUM_SELESAI: "Enrollment belum COMPLETED",
  SKOR_DI_BAWAH_AMBANG: "Skor di bawah ambang lulus",
  SKOR_TIDAK_KONSISTEN: "Skor tidak konsisten",
};

export function BenefitNetwork() {
  const { toast } = useToast();
  const [no, setNo] = useState("");
  const [loyalty, setLoyalty] = useState<LoyaltyResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [integrity, setIntegrity] = useState<{ total: number; anomalies: IntegrityFinding[] } | null>(null);

  const lookup = async () => {
    if (!no.trim()) return;
    try {
      setLoyalty(await apiGet<LoyaltyResult>(`/api/benefit/loyalty?cardNo=${encodeURIComponent(no.trim())}`));
    } catch (e) {
      setLoyalty(null);
      toast({ title: "Tidak ditemukan", description: (e as Error).message, variant: "destructive" });
    }
  };

  const scan = async () => {
    setScanning(true);
    try {
      setIntegrity(await apiGet<{ total: number; anomalies: IntegrityFinding[] }>("/api/certificates/integrity"));
    } catch (e) {
      toast({ title: "Pemindaian gagal", description: (e as Error).message, variant: "destructive" });
    } finally { setScanning(false); }
  };

  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <p className="text-xs font-extrabold uppercase tracking-[0.15em] text-gold-deep">
        Benefit &amp; Business Network — PHASE 8
      </p>
      <h2 className="mt-1 text-lg font-black">Loyalty taut Credential &amp; Integritas Academy↔Certificate</h2>
      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground">
        Poin milik kartu keanggotaan (ledger append-only) — <b>poin ≠ izin</b>: pergerakan poin tidak pernah mengubah
        status credential/lisensi, dan sebaliknya.
      </p>

      {/* Loyalty lookup */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          className="w-64 rounded-md border bg-transparent px-2 py-1.5 font-mono text-xs"
          placeholder="MUH-PPIU-2026-000123 / KTA-2026-00001"
          value={no} onChange={(e) => setNo(e.target.value)}
          aria-label="Nomor credential"
        />
        <Button size="sm" onClick={lookup}>Cari Taut Loyalty</Button>
      </div>
      {loyalty && (
        <div className="mt-3 rounded-lg border p-3 text-xs">
          {loyalty.credential && (
            <p><b>{loyalty.credential.holderName}</b> · {loyalty.credential.typeCode} · <Badge className="text-[10px]">{loyalty.credential.status}</Badge> · <span className="font-mono">{loyalty.credential.cardNo}</span></p>
          )}
          {loyalty.linked && loyalty.card ? (
            <div className="mt-2 space-y-1">
              <p>
                Kartu poin: <span className="font-mono">{loyalty.card.cardNo}</span> ({loyalty.card.memberName}) ·
                Tier <b>{loyalty.card.tier}</b> · Saldo <b>{loyalty.card.points} poin</b> · Tebusan: {loyalty.redemptions ?? 0}×
              </p>
              <div className="max-h-32 space-y-0.5 overflow-y-auto">
                {loyalty.ledger?.map((l, i) => (
                  <div key={i} className="flex gap-2 rounded border px-2 py-0.5">
                    <b className={l.delta >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}>{l.delta >= 0 ? `+${l.delta}` : l.delta}</b>
                    <span className="uppercase tracking-wide text-muted-foreground">{l.reason}</span>
                    <span className="truncate text-muted-foreground">{l.note ?? ""}</span>
                    <span className="ml-auto shrink-0 text-muted-foreground">→ {l.balanceAfter}</span>
                  </div>
                ))}
                {!loyalty.ledger?.length && <p className="text-muted-foreground">Belum ada pergerakan poin.</p>}
              </div>
            </div>
          ) : (
            <p className="mt-1 text-muted-foreground">{loyalty.reason ?? "Belum ada jalur taut ke kartu poin (tidak dibuat otomatis)."}</p>
          )}
        </div>
      )}

      {/* Integrity scan */}
      <div className="mt-4">
        <Button size="sm" variant="outline" disabled={scanning} onClick={scan}>
          {scanning ? "Memindai…" : "🎓 Pindai Integritas Academy↔Certificate"}
        </Button>
      </div>
      {integrity && (
        <div className="mt-3 rounded-lg border p-3 text-xs">
          <p>{integrity.total} sertifikat dipindai — <b className={integrity.anomalies.length ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"}>{integrity.anomalies.length} anomali</b></p>
          <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
            {integrity.anomalies.map((a) => (
              <div key={a.code} className="rounded border px-2 py-1">
                <b className="font-mono">{a.code}</b> · {a.holderName} · <Badge className="text-[10px] bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300">{ISSUE_LABEL[a.issue]}</Badge>
                <p className="text-muted-foreground">{a.detail}</p>
              </div>
            ))}
            {!integrity.anomalies.length && <p className="text-emerald-700 dark:text-emerald-300">Semua sertifikat konsisten dengan jejak Academy ✓</p>}
          </div>
        </div>
      )}
    </div>
  );
}
