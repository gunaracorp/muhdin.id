import type { Metadata } from "next";
import { headers } from "next/headers";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/ratelimit";
import { verifyTokenRaw } from "@/lib/credential/verify-public";

/**
 * SMART IDENTITY PHASE 4 (M5) — Halaman verifikasi token QR PUBLIK.
 * SSR, TANPA data pribadi (SECURITY-PLAN §1): hanya status + organisasi +
 * nomor bertopeng + blok Keanggotaan ≠ blok Izin. Anti-enumerasi (T-23):
 * token tak dikenal/bermasalah → tampilan NOT FOUND seragam. Rate limit per IP.
 * URL token bersifat unik & rahasia → noindex.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verifikasi Kartu — MUHDIN Indonesia",
  description: "Verifikasi keaslian kartu anggota MUHDIN melalui token QR.",
  robots: { index: false, follow: false },
};

const STATE_STYLE: Record<string, string> = {
  ACTIVE: "bg-emerald-600",
  VALID: "bg-emerald-600",
  PENDING: "bg-blue-600",
  EXPIRED: "bg-slate-600",
  SUSPENDED: "bg-amber-600",
  REVOKED: "bg-red-600",
  VERIFICATION_REQUIRED: "bg-amber-600",
  NOT_FOUND: "bg-red-700",
};

export default async function VerifyTokenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const h = await headers();
  const req = new NextRequest("https://internal/verify", { headers: h });

  if (!rateLimit(req, "verify-token", 30, 60_000)) {
    void logAudit(req, { action: "VERIFY_TOKEN_RATE_LIMITED", entity: "Credential", detail: "halaman publik" });
    return <VerifyShell state="LIMITED" />;
  }

  const result = await verifyTokenRaw(db, decodeURIComponent(token));
  void logAudit(req, {
    action: "VERIFY_TOKEN_SCAN",
    entity: "Credential",
    detail: `status=${result.state} (token tidak pernah dicatat mentah)`,
  });

  return <VerifyShell state={result.state} result={result} />;
}

function VerifyShell({
  state,
  result,
}: {
  state: string;
  result?: Awaited<ReturnType<typeof verifyTokenRaw>>;
}) {
  if (state === "LIMITED") {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-4">
        <div className="w-full rounded-xl border p-6 text-center">
          <div className="text-3xl">⏳</div>
          <h1 className="mt-2 text-lg font-bold">Terlalu banyak permintaan</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Batas verifikasi tercapai. Silakan coba lagi beberapa saat lagi.
          </p>
        </div>
      </main>
    );
  }

  const nf = !result || result.state === "NOT_FOUND";
  const label = nf ? "NOT FOUND" : result!.stateLabel;
  const style = STATE_STYLE[result?.state ?? "NOT_FOUND"] ?? "bg-slate-600";

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col px-4 py-10">
      <header className="mb-6 flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-lg bg-emerald-900 text-lg font-bold text-amber-300">M</div>
        <div>
          <div className="text-sm font-bold">MUHDIN INDONESIA</div>
          <div className="text-xs text-muted-foreground">Verifikasi Kartu Digital</div>
        </div>
      </header>

      <section className="overflow-hidden rounded-xl border">
        <div className={`${style} px-5 py-4 text-white`}>
          <div className="text-xs opacity-80">Status kartu</div>
          <div className="text-2xl font-extrabold tracking-wide">{label}</div>
        </div>
        {nf ? (
          <div className="px-5 py-6 text-sm text-muted-foreground">
            Token tidak dikenal atau tidak lagi berlaku. Kartu terbaru memuat token aktif —
            minta penerbit kartu untuk regenerasi QR bila perlu.
          </div>
        ) : (
          <div className="space-y-4 px-5 py-5 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Jenis kartu" value={result!.typeLabel} />
              <Field label="Nomor" value={result!.cardNoMasked} mono />
              <Field label="Pemegang" value={result!.organizationName ?? "Personal"} />
              <Field label="Tahun terbit" value={String(result!.issuedYear ?? "-")} />
              <Field label="Berlaku s.d." value={result!.expiresAt ?? "Tanpa batas"} />
              <Field label="Templat" value={result!.templateVersion} mono />
            </div>

            <div className="rounded-lg border p-3">
              <div className="text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">Keanggotaan</div>
              {result!.membership ? (
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <Field label="Kategori" value={result!.membership.category} />
                  <Field label="Status" value={result!.membership.status} />
                </div>
              ) : (
                <div className="mt-1 text-muted-foreground">Bukan kartu keanggotaan.</div>
              )}
            </div>

            <div className="rounded-lg border p-3">
              <div className="text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">Izin (terpisah dari keanggotaan)</div>
              {result!.license ? (
                <div className="mt-1 grid grid-cols-3 gap-2">
                  <Field label="Tipe izin" value={result!.license.type} />
                  <Field label="Pemeriksaan" value={result!.license.verifyStatus} />
                  <Field label="Nomor" value={result!.license.numberMasked || "—"} mono />
                </div>
              ) : (
                <div className="mt-1 text-muted-foreground">Tidak terikat izin pada kartu ini.</div>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              Halaman ini hanya menampilkan field aman — tanpa data pribadi. Keanggotaan dan
              izin diperiksa melalui jalur berbeda (Blok Keanggotaan ≠ Blok Izin).
            </p>
          </div>
        )}
      </section>

      <footer className="mt-6 text-center text-xs text-muted-foreground">
        MUHDIN INDONESIA — Trusted Pilgrim Ecosystem · Pemindaian dicatat tanpa menyimpan token.
      </footer>
    </main>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={mono ? "font-mono text-sm" : "text-sm font-semibold"}>{value || "—"}</div>
    </div>
  );
}
