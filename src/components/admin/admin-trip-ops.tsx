"use client";

/**
 * SMART IDENTITY PHASE 9 — Event & Travel Ops (panel CMS).
 *  1. Event Pass   — terbit tiket QR per event (jalur credential MUH-… /
 *     kartu jamaah MHD-JM-… / manual), daftar + aksi (suspend/revoke/
 *     reactivate/rotate), QR pratinjau berisi URL /ops/c/<token>.
 *  2. Gate Check-in — gerbang pemindaian: token → keputusan teraudit.
 *  3. Trip Operator Pass — pass petugas/operator (scopes: MANIFEST/CHECKIN/
 *     TRANSPORT/HOTEL/MARSHAL) utk member/paket/rombongan.
 *  4. Log Scan — riwayat pemindaian append-only (OK maupun penolakan).
 *
 * GUARDRAIL: poin ≠ izin — panel tidak menyediakan jalur mengubah status
 * credential dari poin; check-in hanya menuruti status pass + identitas
 * tertaut yang dicek real-time oleh lib/trip-ops.
 */

import { useCallback, useEffect, useState } from "react";
import { apiGet, apiSend, formatDateTime } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import QRCode from "react-qr-code";

interface EventRow { id: string; title: string; startsAt: string; location: string }
interface PassRow {
  id: string; code: string; holderName: string; holderPhone: string; category: string;
  status: string; eventTitle: string; checkedInAt: string | null; gate: string | null;
  validUntil: string | null; issuedBy: string;
}
interface TopRow {
  id: string; code: string; holderKind: string; scopes: string; status: string;
  memberName: string | null; licenseNo: string | null; pkgTitle: string | null;
  groupName: string | null; groupCode: string | null; validUntil: string | null; issuedBy: string;
}
interface ScanRow { id: string; passKind: string; passCode: string; result: string; gate: string; by: string; detail: string | null; at: string }
interface Decision {
  ok: boolean; result: string; message: string;
  pass?: { code: string; holderName: string; category: string; status: string; eventTitle?: string; checkedInAt?: string | null; gate?: string | null; scopes?: string };
}
interface IssueResp { pass: { code: string }; token: string }

const RESULT_CLASS: Record<string, string> = {
  OK: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  DUPLICATE: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  EXPIRED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  SUSPENDED: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  REVOKED: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  NOT_FOUND: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  WRONG_EVENT: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300",
};
const STATUS_CLASS: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  CHECKED_IN: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  SUSPENDED: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  EXPIRED: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  REVOKED: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
};

const SCOPES = ["MANIFEST", "CHECKIN", "TRANSPORT", "HOTEL", "MARSHAL"] as const;
const CATEGORIES = ["JAMAAH", "PETUGAS", "PENDAMPING", "VIP", "MEDIA"] as const;

export function AdminTripOps() {
  const { toast } = useToast();

  // data master
  const [events, setEvents] = useState<EventRow[]>([]);
  const [eventId, setEventId] = useState("");
  const [packages, setPackages] = useState<{ id: string; title: string }[]>([]);
  const [groups, setGroups] = useState<{ id: string; name: string; code: string }[]>([]);

  // event pass
  const [passes, setPasses] = useState<PassRow[]>([]);
  const [passStats, setPassStats] = useState({ total: 0, checkedIn: 0, active: 0 });
  const [credNo, setCredNo] = useState("");
  const [cardNo, setCardNo] = useState("");
  const [holderName, setHolderName] = useState("");
  const [holderPhone, setHolderPhone] = useState("");
  const [category, setCategory] = useState<string>("JAMAAH");
  const [issued, setIssued] = useState<{ code: string; token: string } | null>(null);

  // gate
  const [gate, setGate] = useState("GATE-A");
  const [tokenIn, setTokenIn] = useState("");
  const [decision, setDecision] = useState<Decision | null>(null);

  // trip operator
  const [tops, setTops] = useState<TopRow[]>([]);
  const [topStats, setTopStats] = useState({ total: 0, active: 0, suspended: 0 });
  const [topLic, setTopLic] = useState("");
  const [topCred, setTopCred] = useState("");
  const [topPkg, setTopPkg] = useState("");
  const [topGroup, setTopGroup] = useState("");
  const [topScopes, setTopScopes] = useState<string[]>(["MANIFEST"]);
  const [topToken, setTopToken] = useState<{ code: string; token: string } | null>(null);

  // log
  const [scans, setScans] = useState<ScanRow[]>([]);

  const loadScans = useCallback(async () => {
    try { setScans((await apiGet<{ rows: ScanRow[] }>("/api/passes/scans?take=50")).rows); } catch { /* abaikan */ }
  }, []);

  const loadTops = useCallback(async () => {
    try {
      const d = await apiGet<{ stats: typeof topStats; rows: TopRow[] }>("/api/passes/trip-operator");
      setTops(d.rows); setTopStats(d.stats);
    } catch { /* abaikan */ }
  }, []);

  const loadPasses = useCallback(async (id: string) => {
    if (!id) { setPasses([]); return; }
    try {
      const d = await apiGet<{ stats: typeof passStats; rows: PassRow[] }>(`/api/passes/event?eventId=${encodeURIComponent(id)}`);
      setPasses(d.rows); setPassStats(d.stats);
    } catch { /* abaikan */ }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [ev, pk, gr] = await Promise.all([
          apiGet<EventRow[]>("/api/events?all=1"),
          apiGet<{ id: string; title: string }[]>("/api/packages?status=all"),
          apiGet<{ id: string; name: string; code: string }[]>("/api/travel-groups"),
        ]);
        setEvents(ev); setPackages(pk); setGroups(gr);
        if (ev.length) { setEventId(ev[0].id); void loadPasses(ev[0].id); }
      } catch { /* abaikan */ }
      await Promise.all([loadTops(), loadScans()]);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const issuePass = async () => {
    if (!eventId) { toast({ title: "Pilih event dulu", variant: "destructive" }); return; }
    try {
      const d = await apiSend<IssueResp>("/api/passes/event", "POST", {
        eventId, credentialCardNo: credNo.trim() || undefined, pilgrimCardNo: cardNo.trim() || undefined,
        holderName: holderName.trim() || undefined, holderPhone: holderPhone.trim(), category,
      });
      setIssued({ code: d.pass.code, token: d.token });
      toast({ title: "Pass terbit", description: `${d.pass.code} — token QR sekali-lihat, simpan sebelum menutup` });
      setCredNo(""); setCardNo(""); setHolderName(""); setHolderPhone("");
      void loadPasses(eventId);
    } catch (e) {
      toast({ title: "Penerbitan ditolak", description: (e as Error).message, variant: "destructive" });
    }
  };

  const doCheckin = async () => {
    if (!tokenIn.trim()) return;
    try {
      const d = await apiSend<Decision>("/api/passes/checkin", "POST", { token: tokenIn.trim(), gate: gate.trim() || "GATE-A" });
      setDecision(d);
      void loadPasses(eventId); void loadScans();
    } catch (e) {
      toast({ title: "Check-in gagal", description: (e as Error).message, variant: "destructive" });
    }
  };

  const issueTop = async () => {
    try {
      const d = await apiSend<IssueResp>("/api/passes/trip-operator", "POST", {
        memberLicenseNo: topLic.trim() || undefined, credentialCardNo: topCred.trim() || undefined,
        packageId: topPkg || undefined, groupId: topGroup || undefined, scopes: topScopes,
      });
      setTopToken({ code: d.pass.code, token: d.token });
      toast({ title: "Pass operator terbit", description: d.pass.code });
      setTopLic(""); setTopCred("");
      void loadTops(); void loadScans();
    } catch (e) {
      toast({ title: "Penerbitan ditolak", description: (e as Error).message, variant: "destructive" });
    }
  };

  const patchPass = async (id: string, action: string) => {
    try {
      const d = await apiSend<{ code: string; token?: string }>(`/api/passes/event/${id}`, "PATCH", { action });
      if (d.token) setIssued({ code: d.code, token: d.token });
      toast({ title: `Pass ${d.code} → ${action}` });
      void loadPasses(eventId); void loadScans();
    } catch (e) {
      toast({ title: "Aksi gagal", description: (e as Error).message, variant: "destructive" });
    }
  };

  const patchTop = async (id: string, action: string) => {
    try {
      const d = await apiSend<{ code: string; token?: string }>(`/api/passes/trip-operator/${id}`, "PATCH", { action });
      if (d.token) setTopToken({ code: d.code, token: d.token });
      toast({ title: `Pass operator ${d.code} → ${action}` });
      void loadTops(); void loadScans();
    } catch (e) {
      toast({ title: "Aksi gagal", description: (e as Error).message, variant: "destructive" });
    }
  };

  return (
    <div className="space-y-6">
      {/* 1 — EVENT PASS */}
      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        <p className="text-xs font-extrabold uppercase tracking-[0.15em] text-gold-deep">Event &amp; Travel Ops — PHASE 9</p>
        <h2 className="mt-1 text-lg font-black">Event Pass + QR Check-in</h2>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground">
          Token QR disimpan ber-hash (SHA-256), sekali-lihat saat terbit. Setiap pemindaian — berhasil maupun
          ditolak — tercatat <b>append-only</b>. <b>Poin ≠ izin</b>: pass hanya menuruti status credential/kartu
          jamaah, dicek ulang real-time saat check-in.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <select className="rounded-md border bg-transparent px-2 py-1.5 text-xs" value={eventId}
            onChange={(e) => { setEventId(e.target.value); void loadPasses(e.target.value); }} aria-label="Pilih event">
            {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title} — {formatDateTime(ev.startsAt)}</option>)}
            {!events.length && <option value="">(belum ada event)</option>}
          </select>
          {eventId && <Badge className="text-[10px]">{passStats.checkedIn}/{passStats.total} check-in · {passStats.active} aktif</Badge>}
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <input className="rounded-md border bg-transparent px-2 py-1.5 font-mono text-xs" placeholder="Nomor credential MUH-…" value={credNo} onChange={(e) => setCredNo(e.target.value)} aria-label="Nomor credential" />
          <input className="rounded-md border bg-transparent px-2 py-1.5 font-mono text-xs" placeholder="Nomor kartu jamaah MHD-JM-…" value={cardNo} onChange={(e) => setCardNo(e.target.value)} aria-label="Nomor kartu jamaah" />
          <input className="rounded-md border bg-transparent px-2 py-1.5 text-xs" placeholder="atau nama manual" value={holderName} onChange={(e) => setHolderName(e.target.value)} aria-label="Nama pemegang" />
          <input className="rounded-md border bg-transparent px-2 py-1.5 text-xs" placeholder="Telepon (opsional)" value={holderPhone} onChange={(e) => setHolderPhone(e.target.value)} aria-label="Telepon" />
          <select className="rounded-md border bg-transparent px-2 py-1.5 text-xs" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Kategori pass">
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div className="mt-2"><Button size="sm" onClick={issuePass}>🎟️ Terbit Event Pass</Button></div>

        {issued && (
          <div className="mt-3 flex flex-col items-start gap-3 rounded-lg border p-3 sm:flex-row sm:items-center">
            <div className="rounded bg-white p-2"><QRCode value={`${typeof window !== "undefined" ? window.location.origin : ""}/ops/c/${issued.token}`} size={96} /></div>
            <div className="text-xs">
              <p className="font-mono font-bold">{issued.code}</p>
              <p className="mt-1 text-muted-foreground">Token QR (sekali-lihat — tidak disimpan):</p>
              <p className="mt-0.5 break-all font-mono text-[10px]">{issued.token}</p>
            </div>
          </div>
        )}

        {/* daftar pass */}
        <div className="mt-3 max-h-64 space-y-1 overflow-y-auto">
          {passes.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 rounded border px-2 py-1 text-xs">
              <span className="font-mono font-bold">{p.code}</span>
              <span>{p.holderName}</span>
              <Badge className={`text-[10px] ${STATUS_CLASS[p.status] ?? ""}`}>{p.status}</Badge>
              <span className="text-muted-foreground">{p.category}{p.gate ? ` · ${p.gate}` : ""}{p.checkedInAt ? ` · ${formatDateTime(p.checkedInAt)}` : ""}</span>
              <span className="ml-auto flex gap-1">
                {p.status !== "CHECKED_IN" && p.status !== "REVOKED" && <Button size="sm" variant="outline" onClick={() => patchPass(p.id, "suspend")}>Tahan</Button>}
                {p.status !== "REVOKED" && <Button size="sm" variant="outline" onClick={() => patchPass(p.id, "revoke")}>Cabut</Button>}
                {p.status === "SUSPENDED" && <Button size="sm" variant="outline" onClick={() => patchPass(p.id, "reactivate")}>Aktifkan</Button>}
                <Button size="sm" variant="outline" onClick={() => patchPass(p.id, "rotate")}>Rotasi QR</Button>
              </span>
            </div>
          ))}
          {eventId && !passes.length && <p className="text-xs text-muted-foreground">Belum ada pass utk event ini.</p>}
        </div>
      </div>

      {/* 2 — GATE CHECK-IN */}
      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-black">Gerbang Check-in</h2>
        <p className="mt-1 text-xs text-muted-foreground">Tempel/isi token QR dari URL <span className="font-mono">/ops/c/…</span> (bagian setelah <span className="font-mono">/ops/c/</span>) lalu pindai.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input className="w-24 rounded-md border bg-transparent px-2 py-1.5 text-xs font-bold" value={gate} onChange={(e) => setGate(e.target.value)} aria-label="Gerbang" />
          <input className="min-w-[240px] flex-1 rounded-md border bg-transparent px-2 py-1.5 font-mono text-xs" placeholder="token QR pass…" value={tokenIn} onChange={(e) => setTokenIn(e.target.value)} aria-label="Token pass" />
          <Button size="sm" onClick={doCheckin}>✅ Check-in</Button>
        </div>
        {decision && (
          <div className={`mt-3 rounded-lg border p-3 text-xs ${decision.ok ? "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40" : "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40"}`}>
            <Badge className={`text-[10px] ${RESULT_CLASS[decision.result] ?? ""}`}>{decision.result}</Badge>
            <p className="mt-1">{decision.message}</p>
            {decision.pass && (
              <p className="mt-1 font-mono">{decision.pass.code} · {decision.pass.holderName} · {decision.pass.status}
                {decision.pass.eventTitle ? ` · ${decision.pass.eventTitle}` : ""}
                {decision.pass.checkedInAt ? ` · ${formatDateTime(decision.pass.checkedInAt)} · ${decision.pass.gate}` : ""}</p>
            )}
          </div>
        )}
      </div>

      {/* 3 — TRIP OPERATOR PASS */}
      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-black">Trip Operator Pass</h2>
        <p className="mt-1 text-xs text-muted-foreground">Pass petugas/operator rombongan — scopes menentukan kewenangan lapangan. {topStats.active} aktif · {topStats.suspended} ditahan · {topStats.total} total.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <input className="rounded-md border bg-transparent px-2 py-1.5 font-mono text-xs" placeholder="Lisensi member (PPIU/BPW)…" value={topLic} onChange={(e) => setTopLic(e.target.value)} aria-label="Lisensi member" />
          <input className="rounded-md border bg-transparent px-2 py-1.5 font-mono text-xs" placeholder="Credential MUH-… (opsional)" value={topCred} onChange={(e) => setTopCred(e.target.value)} aria-label="Credential operator" />
          <select className="rounded-md border bg-transparent px-2 py-1.5 text-xs" value={topPkg} onChange={(e) => setTopPkg(e.target.value)} aria-label="Paket">
            <option value="">— paket (opsional)</option>
            {packages.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
          <select className="rounded-md border bg-transparent px-2 py-1.5 text-xs" value={topGroup} onChange={(e) => setTopGroup(e.target.value)} aria-label="Rombongan">
            <option value="">— rombongan (opsional)</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.code})</option>)}
          </select>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {SCOPES.map((s) => (
            <label key={s} className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={topScopes.includes(s)} onChange={(e) => setTopScopes((cur) => e.target.checked ? [...cur, s] : cur.filter((x) => x !== s))} /> {s}
            </label>
          ))}
          <Button size="sm" onClick={issueTop}>🧭 Terbit Pass Operator</Button>
        </div>

        {topToken && (
          <div className="mt-3 rounded-lg border p-3 text-xs">
            <p className="font-mono font-bold">{topToken.code}</p>
            <p className="break-all font-mono text-[10px] text-muted-foreground">{topToken.token}</p>
          </div>
        )}

        <div className="mt-3 max-h-52 space-y-1 overflow-y-auto">
          {tops.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center gap-2 rounded border px-2 py-1 text-xs">
              <span className="font-mono font-bold">{t.code}</span>
              <span>{t.memberName ?? t.holderKind}{t.groupName ? ` · ${t.groupName}` : ""}{t.pkgTitle ? ` · ${t.pkgTitle}` : ""}</span>
              <Badge className="text-[10px]">{t.scopes}</Badge>
              <Badge className={`text-[10px] ${STATUS_CLASS[t.status] ?? ""}`}>{t.status}</Badge>
              <span className="ml-auto flex gap-1">
                {t.status === "ACTIVE" && <Button size="sm" variant="outline" onClick={() => patchTop(t.id, "suspend")}>Tahan</Button>}
                {t.status !== "REVOKED" && <Button size="sm" variant="outline" onClick={() => patchTop(t.id, "revoke")}>Cabut</Button>}
                {t.status === "SUSPENDED" && <Button size="sm" variant="outline" onClick={() => patchTop(t.id, "reactivate")}>Aktifkan</Button>}
              </span>
            </div>
          ))}
          {!tops.length && <p className="text-xs text-muted-foreground">Belum ada pass operator.</p>}
        </div>
      </div>

      {/* 4 — LOG SCAN */}
      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-black">Log Pemindaian <span className="text-xs font-normal text-muted-foreground">(append-only, 50 terakhir)</span></h2>
        <div className="mt-3 max-h-60 space-y-1 overflow-y-auto">
          {scans.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-2 rounded border px-2 py-1 text-xs">
              <Badge className={`text-[10px] ${RESULT_CLASS[s.result] ?? ""}`}>{s.result}</Badge>
              <span className="font-mono">{s.passCode || "—"}</span>
              <span className="text-muted-foreground">{s.passKind === "EVENT_PASS" ? "EVENT" : "TOP"}{s.gate ? ` · ${s.gate}` : ""} · {formatDateTime(s.at)}</span>
              {s.detail && <span className="truncate text-muted-foreground">{s.detail}</span>}
            </div>
          ))}
          {!scans.length && <p className="text-xs text-muted-foreground">Belum ada pemindaian.</p>}
        </div>
      </div>
    </div>
  );
}
