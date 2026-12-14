"use client";

/**
 * SMART IDENTITY PHASE 6 — Panel CMS "Wallet" (ROADMAP fase 6, ARCHITECTURE §7).
 * Smart Identity Wallet holder: carousel SEMUA kartu holder (perusahaan → KTA
 * BPW/PPIU/PIHK; personil → Authorized/Professional/Pass/…), detail, QR (URL
 * verifikasi nomor — dual verification; token QR sekali-lihat via TokenDialog
 * sesuai kewenangan), status, histori, ajukan renewal/reissue/hilang, PDF,
 * notifikasi, Add to Home Screen. Isolasi COMPANY_STAFF server-side.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { apiGet, apiSend, formatDateTime } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { TokenDialog } from "@/components/admin/admin-token-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface WalletCard {
  id: string; cardNo: string; typeCode: string; holderKind: string; holderName: string;
  status: string; issuedAt: string; expiresAt: string | null; membership: string | null;
  license: string | null; templateVersion: string;
}
interface WalletData {
  company: { id: string; slug: string; name: string };
  cards: WalletCard[];
  history: Record<string, Array<{ at: string; action: string; detail: string; by: string }>>;
  requests: Array<{ cardNo: string; credentialId: string; kind: string; note: string; at: string; by: string }>;
  notifications: Array<{ at: string; action: string; cardNo: string; detail: string }>;
}
interface CompanyLite { id: string; name: string; slug: string }

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  PENDING: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  DRAFT: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  SUSPENDED: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
  EXPIRED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  REVOKED: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  SUPERSEDED: "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
};

// Warna kartu per jenis (ID-1 85,6×53,98 mm → rasio 1.586).
const CARD_THEME: Record<string, string> = {
  BPW: "from-emerald-600 to-emerald-800",
  PPIU: "from-teal-600 to-teal-800",
  PIHK: "from-cyan-600 to-cyan-800",
  AUTH_PERSON: "from-indigo-600 to-indigo-800",
  PROFESSIONAL: "from-violet-600 to-violet-800",
  UMUM: "from-slate-600 to-slate-800",
};

const KIND_LABEL: Record<string, string> = { RENEWAL: "Perpanjangan", REISSUE: "Terbit ulang", LOST: "Lapor hilang" };

export function AdminWallet() {
  const { toast } = useToast();
  const [companies, setCompanies] = useState<CompanyLite[] | null>(null);
  const [companyId, setCompanyId] = useState<string>("");
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [idx, setIdx] = useState(0);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [tokenFor, setTokenFor] = useState<WalletCard | null>(null);
  const [reqFor, setReqFor] = useState<{ card: WalletCard; kind: "RENEWAL" | "REISSUE" | "LOST" } | null>(null);
  const [reqNote, setReqNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [installEvt, setInstallEvt] = useState<{ prompt: () => void } | null>(null);
  const carouselRef = useRef<HTMLDivElement>(null);

  // A2HS — tangkap prompt instalasi PWA (manifest.webmanifest sudah ada).
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setInstallEvt(e as unknown as { prompt: () => void }); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  useEffect(() => {
    apiGet<{ rows: CompanyLite[] }>("/api/identity/companies?pageSize=100")
      .then((r) => {
        setCompanies(r.rows);
        if (r.rows.length) setCompanyId((prev) => prev || r.rows[0].id);
      })
      .catch(() => setCompanies([]));
  }, []);

  const load = useCallback(() => {
    if (!companyId) return;
    setWallet(null);
    apiGet<WalletData>(`/api/wallet/${companyId}`)
      .then((w) => { setWallet(w); setIdx((i) => Math.min(i, Math.max(0, w.cards.length - 1))); })
      .catch((e) => { setWallet({ company: { id: companyId, slug: "", name: "" }, cards: [], history: {}, requests: [], notifications: [] }); toast({ title: "Gagal memuat wallet", description: (e as Error).message, variant: "destructive" }); });
  }, [companyId, toast]);

  useEffect(() => { load(); }, [load]);

  const card = wallet?.cards[idx] ?? null;

  const showQr = async (c: WalletCard) => {
    // QR wallet = URL verifikasi nomor (dual verification PHASE 4 — redeem tetap jalan).
    const url = `${window.location.origin}/verifikasi-kta/${encodeURIComponent(c.cardNo)}`;
    const data = await QRCode.toDataURL(url, { width: 320, margin: 1 });
    setQrUrl(data);
  };

  const submitRequest = async () => {
    if (!reqFor || !wallet) return;
    setBusy(true);
    try {
      const r = await apiSend<{ message: string }>(`/api/wallet/${wallet.company.id}/requests`, "POST", {
        credentialId: reqFor.card.id, kind: reqFor.kind, note: reqNote,
      });
      toast({ title: "Pengajuan terkirim ✓", description: r.message });
      setReqFor(null); setReqNote("");
      load();
    } catch (e) {
      toast({ title: "Pengajuan gagal", description: (e as Error).message, variant: "destructive" });
    } finally { setBusy(false); }
  };

  if (!companies) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="rounded-md border bg-transparent px-3 py-2 text-sm"
          value={companyId}
          onChange={(e) => { setIdx(0); setCompanyId(e.target.value); }}
        >
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {installEvt && (
          <Button size="sm" variant="outline" onClick={() => { installEvt.prompt(); setInstallEvt(null); }}>
            📱 Tambahkan ke Layar Utama
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          {wallet ? `${wallet.cards.length} kartu holder · ${wallet.notifications.length} peristiwa terbaru` : "memuat…"}
        </span>
      </div>

      {!wallet ? <Skeleton className="h-72 w-full" /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* CAROUSEL KARTU (ID-1) */}
          <div className="space-y-3">
            <div ref={carouselRef} className="flex snap-x gap-3 overflow-x-auto pb-2">
              {wallet.cards.map((c, i) => (
                <button
                  key={c.id}
                  className={`min-w-[260px] snap-center rounded-xl bg-gradient-to-br ${CARD_THEME[c.typeCode] ?? CARD_THEME.UMUM} p-4 text-left text-white shadow-md transition ${i === idx ? "ring-2 ring-emerald-400" : "opacity-80 hover:opacity-100"}`}
                  style={{ aspectRatio: "1.586" }}
                  onClick={() => setIdx(i)}
                >
                  <div className="flex items-start justify-between text-[10px] uppercase tracking-widest opacity-80">
                    <span>MUHDIN · {c.typeCode.replace("_", " ")}</span>
                    <span>{c.holderKind === "COMPANY" ? "Perusahaan" : "Personil"}</span>
                  </div>
                  <div className="mt-3 line-clamp-2 text-sm font-extrabold leading-tight">{c.holderName}</div>
                  <div className="mt-1 font-mono text-[11px] opacity-90">{c.cardNo}</div>
                  <div className="mt-auto flex items-end justify-between pt-3 text-[10px]">
                    <span>{c.status}</span>
                    <span>{c.expiresAt ? `s.d. ${c.expiresAt.slice(0, 10)}` : "tanpa masa habis"}</span>
                  </div>
                </button>
              ))}
              {!wallet.cards.length && (
                <div className="grid h-40 w-full place-items-center rounded-xl border text-sm text-muted-foreground">Belum ada kartu untuk holder ini.</div>
              )}
            </div>

            {/* DETAIL KARTU TERPILIH */}
            {card && (
              <div className="rounded-lg border p-3 text-sm">
                <div className="flex items-center justify-between">
                  <div className="font-bold">{card.holderName}</div>
                  <Badge className={`text-[10px] ${STATUS_BADGE[card.status] ?? ""}`}>{card.status}</Badge>
                </div>
                <div className="mt-1 grid grid-cols-2 gap-1 text-xs text-muted-foreground">
                  <span>Nomor: <span className="font-mono text-foreground">{card.cardNo}</span></span>
                  <span>Terbit: {card.issuedAt.slice(0, 10)}</span>
                  <span>Masa habis: {card.expiresAt ? card.expiresAt.slice(0, 10) : "—"}</span>
                  <span>Templat: {card.templateVersion}</span>
                  {card.membership && <span className="col-span-2">Keanggotaan: {card.membership}</span>}
                  {card.license && <span className="col-span-2">Izin: {card.license}</span>}
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => showQr(card)}>QR Verifikasi</Button>
                  <Button size="sm" variant="outline" onClick={() => setTokenFor(card)}>QR Token (sekali-lihat)</Button>
                  <a href={`/api/credentials/${card.id}/pdf`} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="outline">Unduh PDF</Button>
                  </a>
                  <Button size="sm" variant="outline" onClick={() => setReqFor({ card, kind: "RENEWAL" })}>Ajukan Perpanjangan</Button>
                  <Button size="sm" variant="outline" onClick={() => setReqFor({ card, kind: "REISSUE" })}>Terbit Ulang</Button>
                  <Button size="sm" variant="destructive" onClick={() => setReqFor({ card, kind: "LOST" })}>Lapor Hilang</Button>
                </div>

                {/* HISTORI KARTU */}
                <div className="mt-3">
                  <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Histori</div>
                  <div className="mt-1 max-h-40 space-y-1 overflow-y-auto text-xs">
                    {(wallet.history[card.cardNo] ?? []).slice(0, 12).map((h, i) => (
                      <div key={`${h.at}-${i}`} className="rounded border px-2 py-1">
                        <span className="text-muted-foreground">{formatDateTime(h.at)}</span> · <b>{h.action}</b> — {h.detail}
                      </div>
                    ))}
                    {!(wallet.history[card.cardNo] ?? []).length && <div className="text-muted-foreground">Belum ada peristiwa.</div>}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* NOTIFIKASI + PENGAJUAN MENUNGGU */}
          <div className="space-y-4">
            {wallet.requests.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30">
                <div className="font-bold text-amber-800 dark:text-amber-300">Pengajuan menunggu diproses ({wallet.requests.length})</div>
                <div className="mt-2 space-y-1 text-xs">
                  {wallet.requests.map((r, i) => (
                    <div key={`${r.at}-${i}`} className="rounded border border-amber-300 px-2 py-1 dark:border-amber-800">
                      <b>{KIND_LABEL[r.kind] ?? r.kind}</b> · <span className="font-mono">{r.cardNo}</span> — {r.note || "tanpa catatan"} ({formatDateTime(r.at)})
                    </div>
                  ))}
                </div>
                <div className="mt-2 text-[11px] text-muted-foreground">Diproses oleh petugas penerbit melalui panel Kartu Digital (perubahan status / terbit ulang).</div>
              </div>
            )}
            <div className="rounded-lg border">
              <div className="border-b px-3 py-2 text-sm font-bold">Notifikasi peristiwa kartu</div>
              <div className="max-h-80 space-y-1 overflow-y-auto p-3 text-xs">
                {wallet.notifications.map((n, i) => (
                  <div key={`${n.at}-${i}`} className="rounded border px-2 py-1">
                    <span className="text-muted-foreground">{formatDateTime(n.at)}</span> · <b>{n.action}</b> · <span className="font-mono">{n.cardNo}</span>
                    {n.detail && <div className="text-muted-foreground">{n.detail}</div>}
                  </div>
                ))}
                {!wallet.notifications.length && <div className="text-muted-foreground">Belum ada peristiwa.</div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG QR NOMOR */}
      <Dialog open={!!qrUrl} onOpenChange={(o) => !o && setQrUrl(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>QR Verifikasi Nomor Kartu</DialogTitle></DialogHeader>
          {qrUrl && <img src={qrUrl} alt="QR verifikasi" className="mx-auto rounded-lg" />}
          <p className="text-center text-xs text-muted-foreground">Pindai menuju halaman verifikasi publik nomor kartu (verifikasi lama tetap jalan).</p>
        </DialogContent>
      </Dialog>

      {/* DIALOG TOKEN (kewenangan penerbit) */}
      {tokenFor && (
        <TokenDialog credentialId={tokenFor.id} cardNo={tokenFor.cardNo} open={!!tokenFor} onOpenChange={(o) => !o && setTokenFor(null)} />
      )}

      {/* DIALOG PENGAJUAN */}
      <Dialog open={!!reqFor} onOpenChange={(o) => !o && setReqFor(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{reqFor ? KIND_LABEL[reqFor.kind] : ""} — {reqFor?.card.cardNo}</DialogTitle>
          </DialogHeader>
          {reqFor?.kind === "LOST" && (
            <div className="rounded-md border border-red-300 bg-red-50 p-2 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
              Kartu yang dilaporkan hilang akan dinonaktifkan oleh petugas untuk mencegah penyalahgunaan, lalu diterbitkan ulang.
            </div>
          )}
          <div>
            <Label htmlFor="wallet-note">Catatan (opsional)</Label>
            <Textarea id="wallet-note" className="mt-1" value={reqNote} onChange={(e) => setReqNote(e.target.value)} placeholder="Mis. kartu terlipat, ganti penanggung jawab, masa habis 30 hari lagi…" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReqFor(null)}>Batal</Button>
            <Button disabled={busy} onClick={submitRequest}>{busy ? "Mengirim…" : "Kirim Pengajuan"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
