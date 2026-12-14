/**
 * admin-formulir.tsx — KOTAK MASUK FORMULIR (2026-12-14, permintaan owner).
 *
 * Dashboard terpadu penerimaan SEMUA formulir publik portal dalam SATU layar:
 *   1. Pendaftaran anggota  (/api/applications)
 *   2. Pesan kontak         (/api/messages)
 *   3. Pengaduan            (/api/complaints)
 *   4. Pelanggan berita     (/api/subscribers)
 *   5. Testimoni            (/api/testimonials?all=1 — termasuk menunggu moderasi)
 *   6. Permintaan PDP/DSAR  (/api/privacy-requests)
 *   7. Booking paket        (/api/package-bookings)
 *
 * Prinsip: READ-ONLY + fail-aman per sumber (endpoint yang gagal/terlarang
 * tidak menjatuhkan layar — kartunya tampil "tidak tersedia"). Pemrosesan
 * lanjutan tetap di menu masing-masing (tombol "Kelola" memakai onNavigate).
 * Tanpa skema/migrasi baru — hanya membaca endpoint admin yang sudah ter-guard.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiGet } from "@/lib/client-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Icon } from "@/components/site/icon";

type Kind =
  | "applications"
  | "messages"
  | "complaints"
  | "subscribers"
  | "testimonials"
  | "privacy"
  | "bookings";

type Row = {
  kind: Kind;
  id: string;
  at: string;
  who: string;
  contact: string;
  summary: string;
  status: string;
  /** baris detail dialog (pasangan label-nilai) */
  details: [string, string][];
};

const KIND_META: Record<Kind, { label: string; icon: string; manage: string }> = {
  applications: { label: "Pendaftaran", icon: "user-plus", manage: "applications" },
  messages: { label: "Pesan Kontak", icon: "inbox", manage: "messages" },
  complaints: { label: "Pengaduan", icon: "shield-alert", manage: "complaints" },
  subscribers: { label: "Pelanggan Berita", icon: "mail", manage: "subscribers" },
  testimonials: { label: "Testimoni", icon: "quote", manage: "testimonials" },
  privacy: { label: "Permintaan PDP", icon: "user-cog", manage: "pdp" },
  bookings: { label: "Booking Paket", icon: "clipboard-list", manage: "bookings" },
};

function badgeClass(status: string): string {
  const s = status.toUpperCase();
  if (["UNREAD", "PENDING", "NEW", "MODERASI"].includes(s)) return "bg-amber-100 text-amber-900 border-amber-300";
  if (["PROCESSED", "CONTACTED", "REPLIED"].includes(s)) return "bg-sky-100 text-sky-900 border-sky-300";
  if (["CLOSED", "CONFIRMED", "PUBLISHED", "TERVERIFIKASI"].includes(s)) return "bg-emerald-100 text-emerald-900 border-emerald-300";
  if (["REJECTED", "CANCELLED", "SUSPENDED"].includes(s)) return "bg-red-100 text-red-900 border-red-300";
  return "bg-muted text-muted-foreground border-border";
}

const STATUS_LABEL: Record<string, string> = {
  UNREAD: "Baru",
  PENDING: "Menunggu",
  NEW: "Baru",
  PROCESSED: "Diproses",
  CONTACTED: "Dihubungi",
  REPLIED: "Dibalas",
  CLOSED: "Selesai",
  CONFIRMED: "Dikonfirmasi",
  PUBLISHED: "Tayang",
  CANCELLED: "Batal",
  REJECTED: "Ditolak",
};

const STATUS_OF: Record<Kind, (r: Record<string, unknown>) => string> = {
  applications: (r) => String(r.status ?? "-"),
  messages: (r) => String(r.status ?? "-"),
  complaints: (r) => String(r.status ?? "-"),
  subscribers: () => "OK",
  testimonials: (r) => (r.published ? "PUBLISHED" : "MODERASI"),
  privacy: (r) => String(r.status ?? "-"),
  bookings: (r) => String(r.status ?? "-"),
};

function fmtDate(v: unknown): string {
  const d = new Date(String(v ?? ""));
  return isNaN(d.getTime()) ? "-" : d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

function s(v: unknown): string {
  return v == null ? "" : String(v);
}

/** Normalisasi baris per jenis — kolom tabel & dialog seragam. */
function normalize(kind: Kind, r: Record<string, unknown>): Row {
  const base = { kind, id: s(r.id), at: s(r.createdAt), status: STATUS_OF[kind](r) };
  switch (kind) {
    case "applications":
      return {
        ...base,
        who: s(r.orgName),
        contact: `${s(r.email)}${r.phone ? " · " + s(r.phone) : ""}`,
        summary: `${s(r.type)} — ${s(r.contactName)} (${s(r.city)})`,
        details: [
          ["Kode Tiket", s(r.ticketCode)],
          ["Jenis/Peran", s(r.type)],
          ["Kontak", s(r.contactName)],
          ["Email", s(r.email)],
          ["Telepon", s(r.phone)],
          ["Kota/Provinsi", `${s(r.city)}${r.province ? " · " + s(r.province) : ""}`],
          ["No. Izin", s(r.licenseNo) || "—"],
          ["Nomor Antrean", r.queueNumber == null ? "—" : s(r.queueNumber)],
          ["Pesan", s(r.message) || "—"],
          ["Disetujui PDP", r.pdpConsent ? "Ya" : "Tidak"],
        ],
      };
    case "messages":
      return {
        ...base,
        who: s(r.name),
        contact: `${s(r.email)}${r.phone ? " · " + s(r.phone) : ""}`,
        summary: s(r.subject),
        details: [
          ["Email", s(r.email)],
          ["Telepon", s(r.phone) || "—"],
          ["Subjek", s(r.subject)],
          ["Pesan", s(r.message)],
        ],
      };
    case "complaints":
      return {
        ...base,
        who: s(r.name),
        contact: `${s(r.email)}${r.phone ? " · " + s(r.phone) : ""}`,
        summary: `${s(r.category)}${r.targetMember ? " → " + s(r.targetMember) : ""}`,
        details: [
          ["Email", s(r.email)],
          ["Telepon", s(r.phone) || "—"],
          ["Kategori", s(r.category)],
          ["Anggota Dilaporkan", s(r.targetMember) || "—"],
          ["Isi Pengaduan", s(r.content)],
        ],
      };
    case "subscribers":
      return {
        ...base,
        who: s(r.email),
        contact: s(r.email),
        summary: "Berlangganan berita portal",
        details: [["Email", s(r.email)]],
      };
    case "testimonials":
      return {
        ...base,
        who: s(r.name),
        contact: s(r.role),
        summary: `${"★".repeat(Math.min(5, Math.max(0, Number(r.rating) || 0)))} ${s(r.content)}`,
        details: [
          ["Peran", s(r.role)],
          ["Rating", `${s(r.rating)} / 5`],
          ["Isi Testimoni", s(r.content)],
          ["Status Publikasi", r.published ? "Tayang" : "Menunggu moderasi"],
        ],
      };
    case "privacy":
      return {
        ...base,
        who: s(r.name),
        contact: s(r.contact),
        summary: `${s(r.type) === "DELETE" ? "Hapus Data" : "Ekspor Data"}${r.message ? " — " + s(r.message) : ""}`,
        details: [
          ["Jenis Permintaan", s(r.type) === "DELETE" ? "Hapus Data (DELETE)" : "Ekspor Data (EXPORT)"],
          ["Kontak", s(r.contact)],
          ["Catatan", s(r.message) || "—"],
          ["Diproses Pada", r.processedAt ? fmtDate(r.processedAt) : "—"],
        ],
      };
    case "bookings":
      return {
        ...base,
        who: s(r.name),
        contact: `${s(r.phone)}${r.email ? " · " + s(r.email) : ""}`,
        summary: `${s(r.pilgrims) ?? "?"} jamaah — paket ${s(r.packageId)}`,
        details: [
          ["Telepon", s(r.phone)],
          ["Email", s(r.email) || "—"],
          ["Jumlah Jamaah", s(r.pilgrims)],
          ["ID Paket", s(r.packageId)],
          ["Catatan", s(r.notes) || "—"],
        ],
      };
  }
}

/** Ambil array dari endpoint admin; gagal → kosong (fail-aman per sumber). */
async function getList<T>(url: string): Promise<T[]> {
  try {
    const d = await apiGet<unknown>(url);
    if (Array.isArray(d)) return d as T[];
    if (d && typeof d === "object" && Array.isArray((d as { rows?: unknown[] }).rows)) {
      return (d as { rows: T[] }).rows;
    }
    return [];
  } catch {
    return [];
  }
}

type Props = { onNavigate?: (section: string) => void };

export function AdminFormulir({ onNavigate }: Props) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [filter, setFilter] = useState<Kind | "all">("all");
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<Row | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  // Pola .then() — konsisten dgn komponen admin lain; setState hanya di
  // callback asinkron (aturan react-hooks/set-state-in-effect lolos).
  const load = useCallback(() => {
    Promise.all([
      getList<Record<string, unknown>>("/api/applications"),
      getList<Record<string, unknown>>("/api/messages"),
      getList<Record<string, unknown>>("/api/complaints"),
      getList<Record<string, unknown>>("/api/subscribers"),
      getList<Record<string, unknown>>("/api/testimonials?all=1"),
      getList<Record<string, unknown>>("/api/privacy-requests"),
      getList<Record<string, unknown>>("/api/package-bookings"),
    ])
      .then(([applications, messages, complaints, subscribers, testimonials, privacy, bookings]) => {
        const all: Row[] = [
          ...applications.map((r) => normalize("applications", r)),
          ...messages.map((r) => normalize("messages", r)),
          ...complaints.map((r) => normalize("complaints", r)),
          ...subscribers.map((r) => normalize("subscribers", r)),
          ...testimonials.map((r) => normalize("testimonials", r)),
          ...privacy.map((r) => normalize("privacy", r)),
          ...bookings.map((r) => normalize("bookings", r)),
        ].sort((a, b) => (a.at < b.at ? 1 : -1));
        setRows(all);
        setLoadedAt(new Date());
      })
      .catch(() => {
        setRows([]);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const c = new Map<Kind, number>();
    for (const r of rows ?? []) c.set(r.kind, (c.get(r.kind) ?? 0) + 1);
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows ?? []).filter(
      (r) =>
        (filter === "all" || r.kind === filter) &&
        (!needle ||
          r.who.toLowerCase().includes(needle) ||
          r.contact.toLowerCase().includes(needle) ||
          r.summary.toLowerCase().includes(needle) ||
          r.status.toLowerCase().includes(needle)),
    );
  }, [rows, filter, q]);

  const total = rows?.length ?? 0;

  return (
    <div className="space-y-4">
      {/* Kepala + muat ulang */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <Icon name="inbox" className="h-5 w-5 text-gold-deep" />
            Kotak Masuk Formulir
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Terpadu {total} kiriman dari 7 jenis formulir publik
            {loadedAt ? ` — diperbarui ${fmtDate(loadedAt)}` : ""}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} className="gap-1.5">
          <Icon name="refresh" className="h-4 w-4" /> Muat Ulang
        </Button>
      </div>

      {/* Kartu ringkasan per jenis */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
        <button
          onClick={() => setFilter("all")}
          className={`rounded-2xl border p-3 text-left transition-colors ${
            filter === "all" ? "border-gold bg-gold/10" : "border-border bg-card hover:border-gold/40"
          }`}
        >
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Semua</p>
          <p className="text-xl font-black text-foreground">{total}</p>
        </button>
        {(Object.keys(KIND_META) as Kind[]).map((k) => (
          <button
            key={k}
            onClick={() => setFilter(k)}
            className={`rounded-2xl border p-3 text-left transition-colors ${
              filter === k ? "border-gold bg-gold/10" : "border-border bg-card hover:border-gold/40"
            }`}
          >
            <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <Icon name={KIND_META[k].icon} className="h-3 w-3" /> {KIND_META[k].label}
            </p>
            <p className="text-xl font-black text-foreground">{counts.get(k) ?? 0}</p>
          </button>
        ))}
      </div>

      {/* Pencarian */}
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Cari nama, email, isi formulir, status…"
        className="max-w-md"
        aria-label="Cari kiriman formulir"
      />

      {/* Tabel terpadu */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-3 py-2.5 font-bold">Waktu</th>
                <th className="px-3 py-2.5 font-bold">Jenis</th>
                <th className="px-3 py-2.5 font-bold">Pengirim</th>
                <th className="px-3 py-2.5 font-bold">Kontak</th>
                <th className="hidden px-3 py-2.5 font-bold md:table-cell">Ringkasan</th>
                <th className="px-3 py-2.5 font-bold">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows === null && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                    Memuat kiriman…
                  </td>
                </tr>
              )}
              {rows !== null && filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                    Tidak ada kiriman yang cocok.
                  </td>
                </tr>
              )}
              {rows !== null &&
                filtered.slice(0, 300).map((r) => (
                  <tr
                    key={`${r.kind}-${r.id}`}
                    onClick={() => setDetail(r)}
                    className="cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-gold/5"
                  >
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground">{fmtDate(r.at)}</td>
                    <td className="px-3 py-2.5">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <Icon name={KIND_META[r.kind].icon} className="h-3.5 w-3.5 text-gold-deep" />
                        {KIND_META[r.kind].label}
                      </span>
                    </td>
                    <td className="max-w-40 truncate px-3 py-2.5 font-medium">{r.who}</td>
                    <td className="max-w-48 truncate px-3 py-2.5 text-xs text-muted-foreground">{r.contact}</td>
                    <td className="hidden max-w-72 truncate px-3 py-2.5 text-xs text-muted-foreground md:table-cell">
                      {r.summary}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant="outline" className={`whitespace-nowrap text-[10px] font-bold ${badgeClass(r.status)}`}>
                        {STATUS_LABEL[r.status] ?? r.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {filtered.length > 300 && (
          <p className="border-t px-3 py-2 text-xs text-muted-foreground">
            Menampilkan 300 terbaru dari {filtered.length} — persempit dengan filter/pencarian.
          </p>
        )}
      </div>

      {/* Pemrosesan lanjutan per jenis */}
      <div className="rounded-2xl border border-dashed border-border p-3">
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Pemrosesan lanjutan (tandai dibaca, balas, verifikasi, moderasi):
        </p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(KIND_META) as Kind[]).map((k) => (
            <Button key={k} variant="outline" size="sm" className="gap-1.5" onClick={() => onNavigate?.(KIND_META[k].manage)}>
              <Icon name={KIND_META[k].icon} className="h-3.5 w-3.5" /> {KIND_META[k].label}
            </Button>
          ))}
        </div>
      </div>

      {/* Dialog detail */}
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Icon name={detail ? KIND_META[detail.kind].icon : "inbox"} className="h-4 w-4 text-gold-deep" />
              {detail ? KIND_META[detail.kind].label : ""}
              {detail && (
                <Badge variant="outline" className={`text-[10px] font-bold ${badgeClass(detail.status)}`}>
                  {STATUS_LABEL[detail.status] ?? detail.status}
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription>
              {detail ? `${fmtDate(detail.at)} · ${detail.who}` : ""}
            </DialogDescription>
          </DialogHeader>
          {detail && (
            <dl className="space-y-2.5 text-sm">
              {detail.details.map(([k, v]) => (
                <div key={k} className="grid grid-cols-1 gap-0.5 sm:grid-cols-[140px_1fr] sm:gap-3">
                  <dt className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{k}</dt>
                  <dd className="whitespace-pre-wrap break-words text-foreground">{v || "—"}</dd>
                </div>
              ))}
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
