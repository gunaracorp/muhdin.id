import type { Metadata } from "next";
import { headers } from "next/headers";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/ratelimit";
import { hashPassToken } from "@/lib/trip-ops";
import { OpsCheckinButton } from "@/components/views/ops-checkin-button";

/**
 * SMART IDENTITY PHASE 9 — halaman publik pass QR: /ops/c/<token>.
 * URL dari QR pass (sekali-lihat token). Halaman READ-ONLY: menampilkan
 * status pass + data aman (tanpa telepon/email). Check-in dilakukan lewat
 * tombol (client) yang memanggil /api/passes/checkin — barulah PassScan
 * tercatat. Token tak dikenal → tampilan NOT FOUND seragam (anti-enumerasi).
 * noindex — URL token bersifat unik & rahasia.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pass Operasional — MUHDIN Indonesia",
  description: "Status pass Event & Travel Ops.",
  robots: { index: false, follow: false },
};

const BADGE: Record<string, string> = {
  ACTIVE: "bg-emerald-600",
  CHECKED_IN: "bg-blue-600",
  SUSPENDED: "bg-amber-600",
  EXPIRED: "bg-slate-600",
  REVOKED: "bg-red-600",
};

export default async function OpsPassPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const gate = typeof sp.gate === "string" ? sp.gate : "";
  const h = await headers();
  const req = new NextRequest("https://internal/ops", { headers: h });

  if (!rateLimit(req, "ops-pass-view", 30, 60_000)) {
    return (
      <Shell>
        <NotFoundBox title="Terlalu banyak permintaan" text="Batas akses tercapai — coba lagi beberapa saat lagi." />
      </Shell>
    );
  }

  const tokenHash = hashPassToken(decodeURIComponent(token));
  void logAudit(req, { action: "OPS_PASS_VIEW", entity: "EventPass", detail: `status view (token tidak dicatat mentah)` });

  const pass = await db.eventPass.findUnique({
    where: { tokenHash },
    include: { event: { select: { title: true, location: true, startsAt: true } } },
  });

  if (!pass) {
    const top = await db.tripOperatorPass.findUnique({
      where: { tokenHash },
      include: {
        member: { select: { name: true, licenseNo: true } },
        pkg: { select: { title: true } },
        group: { select: { name: true, code: true } },
      },
    });
    if (!top) {
      return (
        <Shell>
          <NotFoundBox title="Pass tidak dikenali" text="Periksa QR / tautan pass, atau hubungi petugas MUHDIN." />
        </Shell>
      );
    }
    const scopes = top.scopes.split(",");
    return (
      <Shell>
        <section className="overflow-hidden rounded-xl border">
          <div className={`${BADGE[top.status] ?? "bg-slate-600"} px-4 py-3 text-white`}>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em]">Trip Operator Pass</p>
            <p className="text-lg font-black">{top.code}</p>
          </div>
          <dl className="space-y-2 px-4 py-4 text-sm">
            <Row k="Status"><b>{top.status}</b></Row>
            <Row k="Operator"><b>{top.member?.name ?? "—"}</b>{top.member?.licenseNo ? ` · ${top.member.licenseNo}` : ""}</Row>
            <Row k="Kewenangan">{scopes.join(" · ")}</Row>
            <Row k="Penugasan">{top.group ? `${top.group.name} (${top.group.code})` : top.pkg?.title ?? "—"}</Row>
            {top.validUntil && <Row k="Berlaku s.d.">{top.validUntil.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</Row>}
          </dl>
        </section>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Pass operator tidak melakukan check-in peserta — gunakan panel Gate Check-in.
        </p>
      </Shell>
    );
  }

  const eff = pass.validUntil && pass.validUntil.getTime() < Date.now() && pass.status !== "CHECKED_IN" ? "EXPIRED" : pass.status;
  const fmt = (d: Date) => d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

  return (
    <Shell>
      <section className="overflow-hidden rounded-xl border">
        <div className={`${BADGE[eff] ?? "bg-slate-600"} px-4 py-3 text-white`}>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em]">Event Pass</p>
          <p className="text-lg font-black">{pass.code}</p>
        </div>
        <dl className="space-y-2 px-4 py-4 text-sm">
          <Row k="Status"><b>{eff}</b></Row>
          <Row k="Pemegang"><b>{pass.holderName}</b>{pass.holderPhone ? "" : ""}</Row>
          <Row k="Kategori">{pass.category}</Row>
          <Row k="Acara"><b>{pass.event.title}</b></Row>
          <Row k="Lokasi">{pass.event.location || "—"}</Row>
          <Row k="Waktu">{fmt(pass.event.startsAt)}</Row>
          {pass.checkedInAt && <Row k="Check-in">{fmt(pass.checkedInAt)} · {pass.gate ?? "-"}</Row>}
          {pass.validUntil && <Row k="Berlaku s.d.">{fmt(pass.validUntil)}</Row>}
        </dl>
      </section>
      {eff === "ACTIVE" || eff === "CHECKED_IN" ? (
        <div className="mt-4">
          <OpsCheckinButton token={decodeURIComponent(token)} initialGate={gate} alreadyIn={pass.status === "CHECKED_IN"} checkedAt={pass.checkedInAt ? fmt(pass.checkedInAt) : null} />
        </div>
      ) : (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-center text-xs font-bold text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          Check-in tidak tersedia — pass berstatus {eff}. Hubungi petugas.
        </p>
      )}
      <p className="mt-4 text-center text-xs text-muted-foreground">
        GUARDRAIL — poin keanggotaan tidak pernah membuka gerbang; keputusan hanya dari status pass &amp; identitas tertaut.
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col px-4 py-10">
      <header className="mb-6 flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-lg bg-emerald-900 text-lg font-bold text-amber-300">M</div>
        <div>
          <div className="text-sm font-bold">MUHDIN INDONESIA</div>
          <div className="text-xs text-muted-foreground">Event &amp; Travel Ops — Pass Digital</div>
        </div>
      </header>
      {children}
    </main>
  );
}

function NotFoundBox({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center dark:border-red-900 dark:bg-red-950/40">
      <div className="text-3xl">🚫</div>
      <h1 className="mt-2 text-lg font-bold">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-xs uppercase tracking-wide text-muted-foreground">{k}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}
