"use client";

/**
 * SMART IDENTITY PHASE 5 — Panel CMS "Profil Publik" (Trust Passport 360°).
 * Daftar perusahaan + editor konten (about/logo/kontak) & TINGKAT TRANSPARANSI
 * (privacy settings per blok) + status verifikasi per blok + taut profil publik.
 * PATCH parsial ke /api/company/[slug]/profile (kunci tak dikirim tak terhapus).
 */

import { useCallback, useEffect, useState } from "react";
import { apiGet, apiSend, formatDate } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";

interface ProfileRow {
  slug: string; name: string; legalEntity: string; city: string;
  verification: {
    identity: { level: string; label: string };
    membership: { level: string; label: string } | null;
    licenses: { level: string; label: string } | null;
    overall: { level: string; label: string };
  };
  about: string | null;
  contacts: { web: string; phone: string; email: string };
  show: { address: boolean; licenses: boolean; membership: boolean; persons: boolean; stats: boolean };
}

interface CompanyLite { id: string; slug: string; name: string; legalEntity: string; city: string; publicProfile?: unknown }

const LEVEL_BADGE: Record<string, string> = {
  VERIFIED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  SELF_DECLARED: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  UNVERIFIED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

const SHOW_LABELS: Array<{ key: keyof ProfileRow["show"]; label: string }> = [
  { key: "membership", label: "Blok keanggotaan (kategori/status/nomor)" },
  { key: "licenses", label: "Blok izin (jenis/nomor/status)" },
  { key: "address", label: "Provinsi (alamat ringkas)" },
  { key: "persons", label: "Personil terdaftar (hanya inisial)" },
  { key: "stats", label: "Statistik kartu aktif" },
];

export function AdminPublicProfile() {
  const { toast } = useToast();
  const [companies, setCompanies] = useState<CompanyLite[] | null>(null);
  const [sel, setSel] = useState<ProfileRow | null>(null);
  const [draft, setDraft] = useState<{ about: string; web: string; phone: string; email: string; show: ProfileRow["show"] } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadCompanies = useCallback(() => {
    apiGet<{ rows: CompanyLite[] }>("/api/identity/companies?pageSize=100")
      .then((r) => setCompanies(r.rows))
      .catch(() => setCompanies([]));
  }, []);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const openEditor = async (slug: string) => {
    setSel(null);
    try {
      const p = await apiGet<ProfileRow>(`/api/company/${slug}/profile`);
      setSel(p);
      setDraft({
        about: p.about ?? "",
        web: p.contacts?.web ?? "",
        phone: p.contacts?.phone ?? "",
        email: p.contacts?.email ?? "",
        show: { ...p.show },
      });
    } catch (e) {
      toast({ title: "Gagal memuat profil", description: (e as Error).message, variant: "destructive" });
    }
  };

  const save = async () => {
    if (!sel || !draft) return;
    setBusy(true);
    try {
      await apiSend(`/api/company/${sel.slug}/profile`, "PATCH", {
        about: draft.about,
        contacts: { web: draft.web, phone: draft.phone, email: draft.email },
        show: draft.show,
      });
      toast({ title: "Profil publik tersimpan ✓", description: "Perubahan langsung tampil di halaman publik." });
      await openEditor(sel.slug);
    } catch (e) {
      toast({ title: "Simpan gagal", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  if (!companies) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
        <b className="text-foreground">Trust Passport 360°</b> — profil publik <code>/company/&lt;slug&gt;</code> dengan
        tingkat transparansi terkontrol. Level verifikasi dihitung dari data nyata (jejak sistem lama, keanggotaan,
        Pindai Izin 360°) — bukan klaim.
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border">
          <div className="border-b px-3 py-2 text-sm font-bold">Perusahaan ({companies.length})</div>
          <div className="max-h-[420px] overflow-y-auto">
            {companies.map((c) => (
              <button
                key={c.id}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted ${sel?.slug === c.slug ? "bg-muted" : ""}`}
                onClick={() => openEditor(c.slug)}
              >
                <span>
                  <span className="font-semibold">{c.name}</span>
                  <span className="block text-xs text-muted-foreground">{c.legalEntity} · {c.city || "—"} · /{c.slug}</span>
                </span>
                <Badge variant="outline" className="text-[10px]">pilih</Badge>
              </button>
            ))}
            {!companies.length && <div className="px-3 py-6 text-center text-sm text-muted-foreground">Belum ada perusahaan.</div>}
          </div>
        </div>

        <div className="rounded-lg border">
          {!sel || !draft ? (
            <div className="grid h-full min-h-[280px] place-items-center px-3 text-center text-sm text-muted-foreground">
              Pilih perusahaan di kiri untuk mengatur profil publiknya.
            </div>
          ) : (
            <div className="space-y-3 p-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold">{sel.name}</div>
                <a className="text-xs font-semibold text-emerald-700 underline dark:text-emerald-300" href={`/company/${sel.slug}`} target="_blank" rel="noreferrer">
                  Lihat profil publik →
                </a>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Badge className={`text-[10px] ${LEVEL_BADGE[sel.verification.identity.level]}`}>Identitas: {sel.verification.identity.label}</Badge>
                <Badge className={`text-[10px] ${LEVEL_BADGE[sel.verification.membership?.level ?? "UNVERIFIED"]}`}>Keanggotaan: {sel.verification.membership?.label ?? "—"}</Badge>
                <Badge className={`text-[10px] ${LEVEL_BADGE[sel.verification.licenses?.level ?? "UNVERIFIED"]}`}>Izin: {sel.verification.licenses?.label ?? "—"}</Badge>
              </div>

              <div>
                <Label htmlFor="tp-about">Tentang perusahaan</Label>
                <textarea
                  id="tp-about"
                  className="mt-1 h-24 w-full rounded-md border bg-transparent px-3 py-2 text-sm"
                  maxLength={2000}
                  value={draft.about}
                  onChange={(e) => setDraft({ ...draft, about: e.target.value })}
                  placeholder="Deskripsi singkat yang tampil di profil publik…"
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <Label htmlFor="tp-web">Web</Label>
                  <Input id="tp-web" className="mt-1" value={draft.web} onChange={(e) => setDraft({ ...draft, web: e.target.value })} placeholder="https://…" />
                </div>
                <div>
                  <Label htmlFor="tp-phone">Telepon</Label>
                  <Input id="tp-phone" className="mt-1" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
                </div>
                <div>
                  <Label htmlFor="tp-email">Email</Label>
                  <Input id="tp-email" className="mt-1" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
                </div>
              </div>

              <div className="rounded-md border p-2">
                <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Tingkat transparansi (privacy settings)</div>
                <div className="mt-2 space-y-1.5">
                  {SHOW_LABELS.map((s) => (
                    <label key={s.key} className="flex items-center justify-between gap-2 text-xs">
                      <span>{s.label}</span>
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={draft.show[s.key]}
                        onChange={(e) => setDraft({ ...draft, show: { ...draft.show, [s.key]: e.target.checked } })}
                      />
                    </label>
                  ))}
                </div>
              </div>

              <Button size="sm" disabled={busy} onClick={save}>
                {busy ? "Menyimpan…" : "Simpan & Publikasikan"}
              </Button>
            </div>
          )}
        </div>
      </div>
      {sel && (
        <div className="text-[11px] text-muted-foreground">
          Diperiksa terakhir: profil dibaca langsung dari data nyata setiap permintaan (SSR, tanpa cache) — {formatDate(new Date().toISOString())}.
        </div>
      )}
    </div>
  );
}
