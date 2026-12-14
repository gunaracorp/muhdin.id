"use client";

/**
 * SMART IDENTITY PHASE 4 (M5) — Dialog Regenerasi Token QR per kartu.
 * Metadata token (tanpa raw/hash) + aksi: Rotasi (raw SEKALI-LIHAT + QR klien
 * + unduh PNG + salin tautan) dan Cabut. Token lama mati seketika (T-25).
 * Dipakai panel "Kartu Digital" dan tab Kartu di "Portal Perusahaan".
 */

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { apiGet, apiSend, formatDateTime } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";

export interface TokenMeta {
  id: string; kind: string; createdAt: string; revokedAt?: string | null;
  expiresAt?: string | null; useCount: number; lastUsedAt?: string | null;
}

export function TokenDialog({
  credentialId,
  cardNo,
  open,
  onOpenChange,
}: {
  credentialId: string;
  cardNo: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { toast } = useToast();
  const [meta, setMeta] = useState<{ tokens: TokenMeta[]; activeCount: number } | null>(null);
  const [revealed, setRevealed] = useState<{ raw: string; url: string; qr: string } | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!open) return;
    apiGet<{ tokens: TokenMeta[]; activeCount: number }>(`/api/credentials/${credentialId}/token`)
      .then(setMeta)
      .catch(() => setMeta({ tokens: [], activeCount: 0 }));
  }, [credentialId, open]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!open) setRevealed(null); // tutup dialog → raw hilang dari memori UI
  }, [open]);

  const rotate = async () => {
    setBusy(true);
    try {
      const r = await apiSend<{ raw: string; verifyUrl: string; hint: string }>(
        `/api/credentials/${credentialId}/token`, "POST", { action: "rotate" }
      );
      const absolute = `${window.location.origin}${r.verifyUrl}`;
      const qr = await QRCode.toDataURL(absolute, { width: 240, margin: 1, errorCorrectionLevel: "M" });
      setRevealed({ raw: r.raw, url: absolute, qr });
      toast({ title: "Token baru aktif ✓", description: "Token lama sudah mati seketika (T-25)." });
      load();
    } catch (e) {
      toast({ title: "Rotasi gagal", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    setBusy(true);
    try {
      const r = await apiSend<{ revoked: number }>(`/api/credentials/${credentialId}/token`, "POST", { action: "revoke" });
      toast({ title: `${r.revoked} token dicabut`, description: "Kartu tanpa token aktif — QR lama tidak valid." });
      setRevealed(null);
      load();
    } catch (e) {
      toast({ title: "Pencabutan gagal", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
      setConfirmRevoke(false);
    }
  };

  const downloadPng = () => {
    if (!revealed) return;
    const a = document.createElement("a");
    a.href = revealed.qr;
    a.download = `qr-${cardNo.replace(/[^A-Z0-9-]/g, "")}.png`;
    a.click();
  };

  const copyLink = async () => {
    if (!revealed) return;
    await navigator.clipboard.writeText(revealed.url);
    toast({ title: "Tautan verifikasi disalin ✓" });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Token QR — {cardNo}</DialogTitle>
            <DialogDescription>
              Token disimpan hanya sebagai hash SHA-256. Regenerasi membuat token lama MATI seketika.
            </DialogDescription>
          </DialogHeader>

          {meta && (
            <div className="rounded-lg border text-sm">
              <div className="border-b px-3 py-2 text-xs text-muted-foreground">
                Token aktif: <b>{meta.activeCount}</b> · riwayat 10 terakhir:
              </div>
              <div className="max-h-36 overflow-y-auto px-3 py-2">
                {meta.tokens.map((t) => (
                  <div key={t.id} className="flex items-center justify-between py-1 text-xs">
                    <span>{t.kind}</span>
                    <span className="text-muted-foreground">{formatDateTime(t.createdAt)}</span>
                    <span>{t.revokedAt ? "dicabut" : `dipakai ${t.useCount}×`}</span>
                  </div>
                ))}
                {!meta.tokens.length && <div className="text-xs text-muted-foreground">Belum ada token.</div>}
              </div>
            </div>
          )}

          {revealed && (
            <div className="rounded-lg border border-emerald-500 bg-emerald-50/50 p-3 text-center dark:bg-emerald-950/30">
              <div className="text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                Sekali lihat — simpan sekarang
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={revealed.qr} alt="QR token" className="mx-auto my-2 h-40 w-40" />
              <div className="break-all font-mono text-[10px] text-muted-foreground">{revealed.raw}</div>
              <div className="mt-2 flex justify-center gap-2">
                <Button size="sm" variant="outline" onClick={downloadPng}>Unduh PNG</Button>
                <Button size="sm" variant="outline" onClick={copyLink}>Salin Tautan</Button>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmRevoke(true)}>
              Cabut Token
            </Button>
            <Button size="sm" disabled={busy} onClick={rotate}>
              {busy ? "Memproses…" : revealed ? "Rotasi Ulang" : "Rotasi Token"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmRevoke} onOpenChange={setConfirmRevoke}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cabut semua token QR {cardNo}?</AlertDialogTitle>
            <AlertDialogDescription>
              QR yang sudah tercetak/disebar menjadi tidak valid seketika. Kartu tetap ada,
              hanya jalur verifikasi QR yang mati.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction onClick={revoke}>Ya, cabut</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
