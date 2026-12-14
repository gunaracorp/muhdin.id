"use client";

/**
 * SMART IDENTITY PHASE 3 — UI CMS Kartu Digital (MUH- & bayangan KTA).
 *
 * Daftar semua kartu (filter status/tipe/cari nomor) + aksi: terbit (pilih
 * perusahaan), reissue (T-14), suspend/revoke/aktifkan, unduh PDF depan/belakang,
 * ZIP massal (hanya SUPER_ADMIN/ADMIN/CARD_ISSUER — dijaga server-side).
 * Detail kartu + riwayat event via /api/credentials/[id].
 */

import { useCallback, useEffect, useState } from "react";
import { apiGet, apiSend, formatDate } from "@/lib/client-api";
import { Icon } from "@/components/site/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
// SMART IDENTITY PHASE 4 (M5) — regenerasi token QR per kartu
import { TokenDialog } from "@/components/admin/admin-token-dialog";

interface CredentialRow {
  id: string; cardNo: string; typeCode: string; holderKind: string; status: string;
  issuedAt: string; templateVersion: string;
  company?: { id: string; name: string; slug: string; city?: string } | null;
  person?: { id: string; fullName: string } | null;
  membership?: { category: string; status: string } | null;
  legacyCard?: { cardNo: string; tier: string; points: number } | null;
  _count?: { events: number; tokens: number };
}
interface CompanyOption { id: string; name: string; slug: string }

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  SUSPENDED: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  REVOKED: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  EXPIRED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  SUPERSEDED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  PENDING: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
};

const TYPE_CODES = ["BPW", "PPIU", "PIHK", "AUTH_PERSON", "PROFESSIONAL", "UMUM"];

export function AdminCards() {
  const { toast } = useToast();
  // SMART IDENTITY PHASE 4 (M5) — dialog token QR per kartu
  const [tokenCard, setTokenCard] = useState<CredentialRow | null>(null);
  const [rows, setRows] = useState<CredentialRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState("");
  const [typeCode, setTypeCode] = useState("");
  const [q, setQ] = useState("");
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [issueCompany, setIssueCompany] = useState("");
  const [issueType, setIssueType] = useState("PPIU");

  const load = useCallback(() => {
    const params = new URLSearchParams({ pageSize: "50" });
    if (status) params.set("status", status);
    if (typeCode) params.set("typeCode", typeCode);
    if (q.trim()) params.set("q", q.trim());
    apiGet<{ rows: CredentialRow[]; total: number }>(`/api/credentials?${params}`)
      .then((d) => { setRows(d.rows); setTotal(d.total); })
      .catch(() => setRows([]));
  }, [status, typeCode, q]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    apiGet<{ rows: CompanyOption[] }>("/api/identity/companies?pageSize=100")
      .then((d) => setCompanies(d.rows))
      .catch(() => setCompanies([]));
  }, []);

  const act = async (c: CredentialRow, action: "reissue" | "SUSPENDED" | "REVOKED" | "ACTIVE") => {
    try {
      if (action === "reissue") {
        const r = await apiSend<{ credential: CredentialRow; supersededCardNo: string }>(`/api/credentials/${c.id}/reissue`, "POST", {});
        toast({ title: `Terbit ulang ✓ ${r.credential.cardNo}`, description: `${r.supersededCardNo} → SUPERSEDED; keanggotaan tak bertambah (T-14)` });
      } else {
        await apiSend(`/api/credentials/${c.id}`, "PATCH", { status: action });
        toast({ title: `Status ${c.cardNo} → ${action}` });
      }
      load();
    } catch (e) {
      toast({ title: "Aksi gagal", description: (e as Error).message, variant: "destructive" });
    }
  };

  const issue = async () => {
    if (!issueCompany) return;
    try {
      const r = await apiSend<{ credential: CredentialRow; tokenRaw?: string }>("/api/credentials", "POST", {
        holderKind: "COMPANY", companyId: issueCompany, typeCode: issueType, approved: true,
      });
      load();
      toast({ title: `Kartu terbit ✓ ${r.credential.cardNo}`, description: "Nomor dari sequencer aman; event ISSUED tercatat." });
    } catch (e) {
      toast({ title: "Penerbitan gagal", description: (e as Error).message, variant: "destructive" });
    }
  };

  const downloadZip = async (ids: string[]) => {
    if (!ids.length) return;
    try {
      const res = await fetch("/api/credentials/bulk/pdf-zip", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Gagal membuat ZIP.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `muhdin-kartu-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "ZIP diunduh ✓", description: `${ids.length} kartu × depan/belakang` });
    } catch (e) {
      toast({ title: "Unduhan gagal", description: (e as Error).message, variant: "destructive" });
    }
  };

  if (!rows) return <Skeleton className="h-96 w-full" />;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold flex items-center gap-2"><Icon name="id-card" className="h-5 w-5" /> Kartu Digital MUHDIN</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Multi-card engine — satu pemegang bisa memegang BPW + PPIU + PIHK sekaligus. Nomor lama KTA tampil sebagai kartu bayangan (poin/tier tetap di kartu lama).
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className="text-xs text-muted-foreground">Terbit baru</label>
          <div className="flex gap-1">
            <select className="rounded border bg-background p-2 text-sm" value={issueCompany} onChange={(e) => setIssueCompany(e.target.value)}>
              <option value="">— perusahaan —</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className="rounded border bg-background p-2 text-sm" value={issueType} onChange={(e) => setIssueType(e.target.value)}>
              {TYPE_CODES.map((t) => <option key={t}>{t}</option>)}
            </select>
            <Button size="sm" onClick={issue} disabled={!issueCompany}>Terbitkan</Button>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-end gap-2">
          <select className="rounded border bg-background p-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Semua status</option>
            {["ACTIVE", "PENDING", "SUSPENDED", "REVOKED", "EXPIRED", "SUPERSEDED"].map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className="rounded border bg-background p-2 text-sm" value={typeCode} onChange={(e) => setTypeCode(e.target.value)}>
            <option value="">Semua tipe</option>
            {TYPE_CODES.map((t) => <option key={t}>{t}</option>)}
          </select>
          <Input placeholder="Cari nomor…" className="w-44" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button size="sm" variant="outline" onClick={() => downloadZip(rows.filter((r) => r.status !== "SUPERSEDED").map((r) => r.id))}>
            ZIP (halaman ini)
          </Button>
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader><TableRow><TableHead>Nomor</TableHead><TableHead>Pemegang</TableHead><TableHead>Tipe</TableHead><TableHead>Status</TableHead><TableHead>Terbit</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-mono text-xs">
                  {c.cardNo}
                  {c.templateVersion === "LEGACY-KTA" && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">bayangan</span>}
                  {c.legacyCard && <div className="text-[10px] text-muted-foreground">KTA {c.legacyCard.tier} · {c.legacyCard.points} poin</div>}
                </TableCell>
                <TableCell className="text-sm">{c.company?.name ?? c.person?.fullName ?? "—"}<div className="text-xs text-muted-foreground">{c.membership ? `anggota ${c.membership.category}` : c.holderKind}</div></TableCell>
                <TableCell className="text-sm">{c.typeCode}</TableCell>
                <TableCell><span className={cn("inline-block rounded px-2 py-0.5 text-xs font-semibold", STATUS_BADGE[c.status] ?? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300")}>{c.status}</span>{c._count ? <div className="text-[10px] text-muted-foreground">{c._count.events} event · {c._count.tokens} token</div> : null}</TableCell>
                <TableCell className="text-xs">{formatDate(c.issuedAt)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <a className="rounded border px-2 py-1 text-xs hover:bg-muted" href={`/api/credentials/${c.id}/pdf?side=front`} target="_blank" rel="noreferrer">Depan</a>
                    <a className="rounded border px-2 py-1 text-xs hover:bg-muted" href={`/api/credentials/${c.id}/pdf?side=back`} target="_blank" rel="noreferrer">Belakang</a>
                    <button className="rounded border px-2 py-1 text-xs hover:bg-muted" onClick={() => setTokenCard(c)}>QR Token</button>
                    {c.status !== "SUPERSEDED" && c.status !== "REVOKED" && (
                      <button className="rounded border px-2 py-1 text-xs hover:bg-muted" onClick={() => act(c, "reissue")}>Reissue</button>
                    )}
                    {c.status === "ACTIVE" && (
                      <button className="rounded border px-2 py-1 text-xs hover:bg-muted" onClick={() => act(c, "SUSPENDED")}>Suspend</button>
                    )}
                    {c.status !== "ACTIVE" && c.status !== "REVOKED" && c.status !== "SUPERSEDED" && (
                      <button className="rounded border px-2 py-1 text-xs hover:bg-muted" onClick={() => act(c, "ACTIVE")}>Aktifkan</button>
                    )}
                    {c.status !== "REVOKED" && c.status !== "SUPERSEDED" && (
                      <button className="rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-50" onClick={() => act(c, "REVOKED")}>Revoke</button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!rows.length && <TableRow><TableCell colSpan={6} className="text-sm text-muted-foreground">Tidak ada kartu untuk filter ini.</TableCell></TableRow>}
          </TableBody>
        </Table>
        <div className="border-t px-3 py-2 text-xs text-muted-foreground">Menampilkan {rows.length} dari {total} kartu.</div>
      </div>
      {tokenCard && (
        <TokenDialog
          credentialId={tokenCard.id}
          cardNo={tokenCard.cardNo}
          open={!!tokenCard}
          onOpenChange={(v) => !v && setTokenCard(null)}
        />
      )}
    </div>
  );
}
