"use client";

/**
 * SMART IDENTITY PHASE 9 — tombol check-in di halaman publik /ops/c/[token].
 * Petugas lapangan membuka QR (URL halaman), menekan check-in → POST
 * /api/passes/checkin → keputusan tampil. Token mentah hanya lewat memori
 * browser (tidak disimpan/log).
 */
import { useState } from "react";
import { apiSend } from "@/lib/client-api";
import { Button } from "@/components/ui/button";

interface Decision {
  ok: boolean; result: string; message: string;
  pass?: { code: string; holderName: string; status: string; checkedInAt?: string | null; gate?: string | null };
}

export function OpsCheckinButton({ token, initialGate, alreadyIn, checkedAt }: { token: string; initialGate: string; alreadyIn: boolean; checkedAt: string | null }) {
  const [gate, setGate] = useState(initialGate || "GATE-A");
  const [dec, setDec] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setBusy(true);
    try { setDec(await apiSend<Decision>("/api/passes/checkin", "POST", { token, gate: gate.trim() || "GATE-A" })); }
    catch (e) { setDec({ ok: false, result: "ERROR", message: (e as Error).message }); }
    finally { setBusy(false); }
  };

  if (dec) {
    return (
      <div className={`rounded-lg border p-3 text-xs ${dec.ok ? "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40" : "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40"}`}>
        <b>{dec.result}</b> — {dec.message}
        {dec.pass?.checkedInAt && <p className="mt-0.5">{dec.pass.code} · {dec.pass.gate}</p>}
      </div>
    );
  }

  if (alreadyIn) {
    return (
      <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs dark:border-blue-900 dark:bg-blue-950/40">
        <p className="font-bold text-blue-800 dark:text-blue-300">✓ Sudah check-in{checkedAt ? ` — ${checkedAt}` : ""}</p>
        <div className="mt-2 flex items-center gap-2">
          <input className="w-24 rounded-md border bg-transparent px-2 py-1.5 text-xs" value={gate} onChange={(e) => setGate(e.target.value)} aria-label="Gerbang" />
          <Button size="sm" variant="outline" onClick={go} disabled={busy}>{busy ? "Memproses…" : "Check-in gerbang lain"}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border p-3 text-xs">
      <div className="flex items-center gap-2">
        <input className="w-24 rounded-md border bg-transparent px-2 py-1.5 text-xs" value={gate} onChange={(e) => setGate(e.target.value)} aria-label="Gerbang" />
        <Button size="sm" onClick={go} disabled={busy}>{busy ? "Memproses…" : "✅ Check-in Sekarang"}</Button>
      </div>
    </div>
  );
}
