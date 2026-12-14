"use client";

/**
 * SMART IDENTITY PHASE 3 — Portal Perusahaan & Identitas (RBAC-MATRIX §2.2).
 *
 * Satu modul CMS: dashboard identitas + pilih perusahaan → portal detail
 * (profil, person & penugasan, izin, keanggotaan, kartu). Kewenangan akun
 * COMPANY_STAFF dijaga SERVER-SIDE (checkCompanyAccess — T-19/T-02k); UI hanya
 * menyembunyikan yang tidak boleh, bukan pengganti keamanan.
 *
 * SoD penugasan: usul (POST) → setujui (PATCH approve) oleh pengguna berbeda
 * (SUPER_ADMIN/ADMIN/MEMBERSHIP_ADMIN); akhir penugasan (PATCH end) → kewenangan
 * hilang seketika.
 */

import { useCallback, useEffect, useState } from "react";
import { apiGet, apiSend, formatDate } from "@/lib/client-api";
import { Icon } from "@/components/site/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
// SMART IDENTITY PHASE 4 (M5) — regenerasi token QR per kartu
import { TokenDialog } from "@/components/admin/admin-token-dialog";

interface CompanyRow { id: string; name: string; slug: string; city?: string; status?: string }
interface PersonRow { id: string; fullName: string; email?: string | null; status: string }
interface Assignment {
  id: string; companyId: string; personId: string; position: string; category: string;
  status: string; startDate: string; endDate?: string | null; appointmentRef?: string | null;
  approvedBy?: string | null; createdBy?: string | null;
  person: PersonRow;
}
interface LicenseRow { id: string; type: string; number?: string | null; verifyStatus: string; issuedBy?: string | null; validUntil?: string | null }
interface MembershipRow { id: string; number: string; category: string; status: string; approvedAt?: string | null }
interface CredentialRow {
  id: string; cardNo: string; typeCode: string; status: string; issuedAt: string;
  expiresAt?: string | null; templateVersion: string; membership?: { category: string } | null;
}
interface Overview {
  company: CompanyRow;
  persons: Assignment[];
  licenses: LicenseRow[];
  memberships: MembershipRow[];
  credentials: CredentialRow[];
}

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  SUSPENDED: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  REVOKED: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  EXPIRED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  SUPERSEDED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  PENDING: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  PENDING_APPROVAL: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  ENDED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  VERIFIED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
};

function StatusBadge({ value }: { value: string }) {
  return <span className={cn("inline-block rounded px-2 py-0.5 text-xs font-semibold", STATUS_BADGE[value] ?? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300")}>{value}</span>;
}

const POSITIONS = ["DIREKTUR", "PEMILIK", "PIC", "MANAJER", "STAFF", "TOUR_LEADER", "PENANGGUNG_JAWAB"];
const CATEGORIES = ["KEPEMILIKAN", "PENANGGUNG_JAWAB", "OPERASIONAL"];
const TYPE_CODES = ["BPW", "PPIU", "PIHK", "AUTH_PERSON", "PROFESSIONAL", "UMUM"];

export function AdminIdentity() {
  const { toast } = useToast();
  const [companies, setCompanies] = useState<CompanyRow[] | null>(null);
  const [selected, setSelected] = useState<Overview | null>(null);
  const [tab, setTab] = useState<"person" | "izin" | "keanggotaan" | "kartu">("person");
  const [persons, setPersons] = useState<PersonRow[]>([]);
  const [newPerson, setNewPerson] = useState({ fullName: "", email: "", phone: "" });
  const [assign, setAssign] = useState({ personId: "", position: "STAFF", category: "OPERASIONAL", appointmentRef: "" });
  const [issueType, setIssueType] = useState("PPIU");
  // SMART IDENTITY PHASE 4 (M5) — dialog token QR per kartu
  const [tokenCard, setTokenCard] = useState<CredentialRow | null>(null);

  const loadCompanies = useCallback(() => {
    apiGet<{ rows: CompanyRow[] }>("/api/identity/companies?pageSize=100")
      .then((d) => setCompanies(d.rows))
      .catch(() => setCompanies([]));
  }, []);

  const loadPersons = useCallback(() => {
    apiGet<{ rows: PersonRow[] }>("/api/identity/persons?pageSize=200")
      .then((d) => setPersons(d.rows))
      .catch(() => setPersons([]));
  }, []);

  const openCompany = useCallback((id: string) => {
    apiGet<Overview>(`/api/portal/companies/${id}/overview`)
      .then(setSelected)
      .catch((e) => toast({ title: "Tidak dapat membuka portal", description: (e as Error).message, variant: "destructive" }));
  }, [toast]);

  useEffect(() => {
    loadCompanies();
    loadPersons();
  }, [loadCompanies, loadPersons]);

  const refreshSelected = () => {
    if (selected) openCompany(selected.company.id);
  };

  const addPerson = async () => {
    if (!newPerson.fullName.trim()) return;
    try {
      await apiSend("/api/identity/persons", "POST", newPerson);
      setNewPerson({ fullName: "", email: "", phone: "" });
      loadPersons();
      toast({ title: "Person ditambahkan ✓" });
    } catch (e) {
      toast({ title: "Gagal menambah person", description: (e as Error).message, variant: "destructive" });
    }
  };

  const proposeAssignment = async () => {
    if (!selected || !assign.personId) return;
    try {
      await apiSend("/api/identity/company-persons", "POST", { companyId: selected.company.id, ...assign });
      setAssign({ personId: "", position: "STAFF", category: "OPERASIONAL", appointmentRef: "" });
      openCompany(selected.company.id);
      toast({ title: "Penugasan diusulkan ✓", description: "Menunggu persetujuan pemberi kewenangan berbeda (SoD)." });
    } catch (e) {
      toast({ title: "Gagal mengusulkan penugasan", description: (e as Error).message, variant: "destructive" });
    }
  };

  const decideAssignment = async (a: Assignment, action: "approve" | "end") => {
    try {
      await apiSend(`/api/identity/company-persons/${a.id}`, "PATCH", { action });
      refreshSelected();
      toast({
        title: action === "approve" ? "Penugasan disetujui ✓" : "Penugasan diakhiri",
        description: action === "end"
          ? "Kewenangan perusahaan akun terkait hilang seketika (T-02k)."
          : `${a.person.fullName} kini ${a.position} aktif.`,
      });
    } catch (e) {
      toast({ title: "Keputusan gagal", description: (e as Error).message, variant: "destructive" });
    }
  };

  const issueCard = async () => {
    if (!selected) return;
    try {
      const r = await apiSend<{ credential: CredentialRow }>("/api/credentials", "POST", {
        holderKind: "COMPANY", companyId: selected.company.id, typeCode: issueType, approved: true,
      });
      refreshSelected();
      toast({ title: `Kartu terbit ✓ ${r.credential.cardNo}`, description: `Nomor ${r.credential.status}` });
    } catch (e) {
      toast({ title: "Penerbitan gagal", description: (e as Error).message, variant: "destructive" });
    }
  };

  const cardAction = async (c: CredentialRow, action: "reissue" | "SUSPENDED" | "REVOKED" | "ACTIVE") => {
    try {
      if (action === "reissue") {
        const r = await apiSend<{ credential: CredentialRow; supersededCardNo: string }>(`/api/credentials/${c.id}/reissue`, "POST", {});
        toast({ title: `Terbit ulang ✓ ${r.credential.cardNo}`, description: `${r.supersededCardNo} → SUPERSEDED` });
      } else {
        await apiSend(`/api/credentials/${c.id}`, "PATCH", { status: action });
        toast({ title: `Status kartu → ${action}` });
      }
      refreshSelected();
    } catch (e) {
      toast({ title: "Aksi kartu gagal", description: (e as Error).message, variant: "destructive" });
    }
  };

  const downloadZip = async () => {
    if (!selected) return;
    const ids = selected.credentials.filter((c) => c.status !== "SUPERSEDED").map((c) => c.id);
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
      a.download = `kartu-${selected.company.slug}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "ZIP kartu diunduh ✓", description: `${ids.length} kartu (depan+belakang)` });
    } catch (e) {
      toast({ title: "Unduhan gagal", description: (e as Error).message, variant: "destructive" });
    }
  };

  if (!companies) return <Skeleton className="h-96 w-full" />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold flex items-center gap-2"><Icon name="building-2" className="h-5 w-5" /> Portal Perusahaan & Identitas</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Lapis identitas MUHDIN — kewenangan akun staf mengikuti penugasan AKTIF (ENDED → hilang seketika). Keanggotaan ≠ Izin.
        </p>
      </div>

      <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
        {(companies.length ? companies : []).map((c) => (
          <button
            key={c.id}
            onClick={() => openCompany(c.id)}
            className={cn(
              "rounded-lg border p-3 text-left transition hover:border-emerald-500",
              selected?.company.id === c.id && "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30"
            )}
          >
            <div className="font-semibold">{c.name}</div>
            <div className="text-xs text-muted-foreground">{c.slug} · {c.city ?? "—"}</div>
          </button>
        ))}
        {!companies.length && <p className="text-sm text-muted-foreground">Belum ada perusahaan — jalankan backfill identitas.</p>}
      </div>

      {selected && (
        <div className="rounded-lg border">
          <div className="flex flex-wrap items-center gap-2 border-b p-3">
            <div className="font-semibold">{selected.company.name}</div>
            <StatusBadge value={selected.company.status ?? "ACTIVE"} />
            <div className="ml-auto flex flex-wrap gap-1 text-xs text-muted-foreground">
              <span>{selected.persons.length} penugasan</span>·<span>{selected.licenses.length} izin</span>·
              <span>{selected.memberships.length} keanggotaan</span>·<span>{selected.credentials.length} kartu</span>
            </div>
          </div>
          <div className="flex gap-1 border-b px-3 pt-2">
            {([["person", "Person & Penugasan"], ["izin", "Izin"], ["keanggotaan", "Keanggotaan"], ["kartu", "Kartu"]] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={cn("rounded-t px-3 py-2 text-sm font-medium", tab === id ? "border-b-2 border-emerald-600 text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "person" && (
            <div className="space-y-4 p-4">
              <Table>
                <TableHeader><TableRow><TableHead>Person</TableHead><TableHead>Posisi</TableHead><TableHead>Kategori</TableHead><TableHead>Status</TableHead><TableHead>Bukti/Persetujuan</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader>
                <TableBody>
                  {selected.persons.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>{a.person.fullName}<div className="text-xs text-muted-foreground">{a.person.email ?? "—"}</div></TableCell>
                      <TableCell>{a.position}</TableCell>
                      <TableCell>{a.category}</TableCell>
                      <TableCell><StatusBadge value={a.status} /></TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {a.appointmentRef ?? "tanpa bukti"}<br />
                        {a.approvedBy ? `disetujui: ${a.approvedBy}` : a.createdBy ? `pengusul: ${a.createdBy}` : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {a.status === "PENDING_APPROVAL" && (
                          <Button size="sm" onClick={() => decideAssignment(a, "approve")}>Setujui</Button>
                        )}
                        {a.status === "ACTIVE" && (
                          <Button size="sm" variant="outline" onClick={() => decideAssignment(a, "end")}>Akhiri</Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {!selected.persons.length && <TableRow><TableCell colSpan={6} className="text-sm text-muted-foreground">Belum ada penugasan.</TableCell></TableRow>}
                </TableBody>
              </Table>

              <div className="grid gap-3 rounded border p-3 md:grid-cols-2">
                <div className="space-y-2">
                  <div className="text-sm font-semibold">Tambah Person</div>
                  <Input placeholder="Nama lengkap" value={newPerson.fullName} onChange={(e) => setNewPerson({ ...newPerson, fullName: e.target.value })} />
                  <Input placeholder="Email" value={newPerson.email} onChange={(e) => setNewPerson({ ...newPerson, email: e.target.value })} />
                  <Input placeholder="Telepon/WA" value={newPerson.phone} onChange={(e) => setNewPerson({ ...newPerson, phone: e.target.value })} />
                  <Button size="sm" onClick={addPerson}>Simpan Person</Button>
                </div>
                <div className="space-y-2">
                  <div className="text-sm font-semibold">Usulkan Penugasan</div>
                  <select className="w-full rounded border bg-background p-2 text-sm" value={assign.personId} onChange={(e) => setAssign({ ...assign, personId: e.target.value })}>
                    <option value="">— pilih person —</option>
                    {persons.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <select className="rounded border bg-background p-2 text-sm" value={assign.position} onChange={(e) => setAssign({ ...assign, position: e.target.value })}>
                      {POSITIONS.map((p) => <option key={p}>{p}</option>)}
                    </select>
                    <select className="rounded border bg-background p-2 text-sm" value={assign.category} onChange={(e) => setAssign({ ...assign, category: e.target.value })}>
                      {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </div>
                  <Input placeholder="Bukti penugasan (ref. surat/dokumen)" value={assign.appointmentRef} onChange={(e) => setAssign({ ...assign, appointmentRef: e.target.value })} />
                  <Button size="sm" onClick={proposeAssignment} disabled={!assign.personId}>Usulkan</Button>
                </div>
              </div>
            </div>
          )}

          {tab === "izin" && (
            <Table>
              <TableHeader><TableRow><TableHead>Tipe</TableHead><TableHead>Nomor</TableHead><TableHead>Status</TableHead><TableHead>Issuer</TableHead><TableHead>Berlaku s.d.</TableHead></TableRow></TableHeader>
              <TableBody>
                {selected.licenses.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell>{l.type}</TableCell><TableCell>{l.number ?? "—"}</TableCell>
                    <TableCell><StatusBadge value={l.verifyStatus} /></TableCell>
                    <TableCell>{l.issuedBy ?? "—"}</TableCell>
                    <TableCell>{l.validUntil ? formatDate(l.validUntil) : "—"}</TableCell>
                  </TableRow>
                ))}
                {!selected.licenses.length && <TableRow><TableCell colSpan={5} className="text-sm text-muted-foreground">Belum ada izin terdata — Pindai Izin 360° mengisi ini.</TableCell></TableRow>}
              </TableBody>
            </Table>
          )}

          {tab === "keanggotaan" && (
            <Table>
              <TableHeader><TableRow><TableHead>Nomor</TableHead><TableHead>Kategori</TableHead><TableHead>Status</TableHead><TableHead>Disetujui</TableHead></TableRow></TableHeader>
              <TableBody>
                {selected.memberships.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell>{m.number}</TableCell><TableCell>{m.category}</TableCell>
                    <TableCell><StatusBadge value={m.status} /></TableCell>
                    <TableCell>{m.approvedAt ? formatDate(m.approvedAt) : "—"}</TableCell>
                  </TableRow>
                ))}
                {!selected.memberships.length && <TableRow><TableCell colSpan={4} className="text-sm text-muted-foreground">Belum menjadi anggota.</TableCell></TableRow>}
              </TableBody>
            </Table>
          )}

          {tab === "kartu" && (
            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <Label className="text-xs">Tipe kartu baru</Label>
                  <select className="rounded border bg-background p-2 text-sm" value={issueType} onChange={(e) => setIssueType(e.target.value)}>
                    {TYPE_CODES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <Button size="sm" onClick={issueCard}>Terbitkan Kartu</Button>
                <Button size="sm" variant="outline" onClick={downloadZip}>Unduh ZIP Semua Kartu</Button>
              </div>
              <Table>
                <TableHeader><TableRow><TableHead>Nomor</TableHead><TableHead>Tipe</TableHead><TableHead>Status</TableHead><TableHead>Terbit</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader>
                <TableBody>
                  {selected.credentials.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-mono text-xs">{c.cardNo}</TableCell>
                      <TableCell>{c.typeCode}</TableCell>
                      <TableCell><StatusBadge value={c.status} /></TableCell>
                      <TableCell className="text-xs">{formatDate(c.issuedAt)}{c.templateVersion === "LEGACY-KTA" && <span className="ml-1 text-muted-foreground">(bayangan KTA)</span>}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <a className="rounded border px-2 py-1 text-xs hover:bg-muted" href={`/api/credentials/${c.id}/pdf?side=front`} target="_blank" rel="noreferrer">PDF</a>
                          {c.status !== "SUPERSEDED" && c.status !== "REVOKED" && (
                            <button className="rounded border px-2 py-1 text-xs hover:bg-muted" onClick={() => cardAction(c, "reissue")}>Reissue</button>
                          )}
                          <button className="rounded border px-2 py-1 text-xs hover:bg-muted" onClick={() => setTokenCard(c)}>QR Token</button>
                          {c.status === "ACTIVE" && (
                            <button className="rounded border px-2 py-1 text-xs hover:bg-muted" onClick={() => cardAction(c, "SUSPENDED")}>Suspend</button>
                          )}
                          {c.status !== "ACTIVE" && c.status !== "REVOKED" && c.status !== "SUPERSEDED" && (
                            <button className="rounded border px-2 py-1 text-xs hover:bg-muted" onClick={() => cardAction(c, "ACTIVE")}>Aktifkan</button>
                          )}
                          {c.status !== "REVOKED" && c.status !== "SUPERSEDED" && (
                            <button className="rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-50" onClick={() => cardAction(c, "REVOKED")}>Revoke</button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!selected.credentials.length && <TableRow><TableCell colSpan={5} className="text-sm text-muted-foreground">Belum ada kartu.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}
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
