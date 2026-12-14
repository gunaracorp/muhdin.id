import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth";
import { checkCompanyAccess } from "@/lib/identity/authority";

/**
 * SMART IDENTITY PHASE 6 — Digital Wallet (ROADMAP fase 6, ARCHITECTURE §7).
 * GET /api/wallet/[companyId] → SEMUA kartu holder satu perusahaan:
 *   kartu perusahaan (KTA BPW/PPIU/PIHK) + kartu personil (Authorized/
 *   Professional/Pass/…), status, masa berlaku, histori per kartu (dari
 *   AuditLog — tanpa tabel baru), permintaan renewal/reissue/hilang yang
 *   diajukan, dan feed notifikasi. QR di wallet memakai URL verifikasi nomor
 *   (dual verification PHASE 4 — redeem tetap jalan); token QR sekali-lihat
 *   tetap via TokenDialog sesuai kewenangan penerbit.
 * Isolasi: COMPANY_STAFF hanya perusahaan dengan penugasan AKTIF (T-19/T-02k).
 */

// Roles yang boleh membuka portal perusahaan (sama dengan overview PHASE 3).
const PORTAL_ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER", "COMPANY_STAFF"];

interface WalletCard {
  id: string;
  cardNo: string;
  typeCode: string;
  holderKind: string;
  holderName: string;
  status: string;
  issuedAt: string;
  expiresAt: string | null;
  membership: string | null;
  license: string | null;
  templateVersion: string;
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ companyId: string }> }) {
  const denied = await guardRole(PORTAL_ROLES);
  if (denied) return denied;
  const { companyId } = await ctx.params;
  try {
    const user = await requireAdmin();
    const access = await checkCompanyAccess(db, user, companyId);
    if (!access.allowed) {
      void logAudit(_req, {
        action: "PORTAL_DENIED",
        entity: "Company",
        entityId: companyId,
        detail: `wallet — peran=${user?.role ?? "-"} — ${access.reason ?? "tanpa kewenangan"}`,
      });
      return fail("Tidak berhak mengakses wallet perusahaan ini.", 403);
    }
    const company = await db.company.findUnique({ where: { id: companyId } });
    if (!company) return fail("Perusahaan tidak ditemukan.", 404);

    // SEMUA kartu holder: kartu perusahaan + kartu personil terdaftar.
    const persons = await db.companyPerson.findMany({ where: { companyId }, select: { personId: true } });
    const personIds = persons.map((p) => p.personId);
    const creds = await db.credential.findMany({
      where: { OR: [{ companyId }, { personId: { in: personIds } }] },
      include: {
        company: { select: { name: true } },
        person: { select: { fullName: true } },
        membership: { select: { number: true, category: true } },
        license: { select: { type: true, number: true } },
      },
      orderBy: { issuedAt: "desc" },
    });

    const cardNoToId = new Map(creds.map((c) => [c.cardNo, c.id]));
    const cards: WalletCard[] = creds.map((c) => ({
      id: c.id,
      cardNo: c.cardNo,
      typeCode: c.typeCode,
      holderKind: c.holderKind,
      holderName: c.holderKind === "COMPANY" ? (c.company?.name ?? company.name) : (c.person?.fullName ?? "—"),
      status: c.status,
      issuedAt: c.issuedAt.toISOString(),
      expiresAt: c.expiresAt ? c.expiresAt.toISOString() : null,
      membership: c.membership ? `${c.membership.category} · ${c.membership.number}` : null,
      license: c.license ? `${c.license.type} · ${c.license.number}` : null,
      templateVersion: c.templateVersion,
    }));

    // Histori per kartu dari AuditLog (entity=Credential, entityId=cardNo).
    const cardNos = creds.map((c) => c.cardNo);
    const events = cardNos.length
      ? await db.auditLog.findMany({
          where: { entity: "Credential", entityId: { in: cardNos } },
          orderBy: { createdAt: "desc" },
          take: 300,
        })
      : [];
    const history: Record<string, Array<{ at: string; action: string; detail: string; by: string }>> = {};
    for (const e of events) {
      const key = e.entityId ?? "";
      (history[key] ??= []).push({
        at: e.createdAt.toISOString(),
        action: e.action,
        detail: e.detail ?? "",
        by: e.userName,
      });
    }

    // Permintaan wallet (renewal/reissue/hilang) — antrian tanpa tabel baru.
    // Dianggap DIPROSES bila setelah pengajuan ada tindakan admin pada kartu
    // yang sama (perubahan status / terbit ulang / token baru).
    const requests = cardNos.length
      ? await db.auditLog.findMany({
          where: { entity: "Credential", action: "WALLET_REQUEST", entityId: { in: cardNos } },
          orderBy: { createdAt: "desc" },
          take: 50,
        })
      : [];
    const processActions = ["CREDENTIAL_STATUS", "CREDENTIAL_REISSUE", "TOKEN_ROTATED", "TOKEN_REVOKED"];
    const processedAt = new Map<string, Date>();
    for (const e of events) {
      if (processActions.includes(e.action) && e.entityId) {
        const prev = processedAt.get(e.entityId);
        if (!prev || e.createdAt > prev) processedAt.set(e.entityId, e.createdAt);
      }
    }
    const openRequests = requests
      .filter((r) => {
        const p = processedAt.get(r.entityId ?? "");
        return !p || p < r.createdAt;
      })
      .map((r) => {
        let kind = "RENEWAL";
        let note = "";
        try {
          const p = JSON.parse(r.detail ?? "{}") as { kind?: string; note?: string };
          kind = p.kind ?? kind;
          note = p.note ?? "";
        } catch { /* detail tanpa JSON — biarkan default */ }
        return { cardNo: r.entityId ?? "", credentialId: cardNoToId.get(r.entityId ?? "") ?? "", kind, note, at: r.createdAt.toISOString(), by: r.userName };
      });

    // Feed notifikasi = peristiwa terbaru semua kartu holder (maks 20).
    const notifications = events.slice(0, 20).map((e) => ({
      at: e.createdAt.toISOString(),
      action: e.action,
      cardNo: e.entityId ?? "",
      detail: e.detail ?? "",
    }));

    void logAudit(_req, {
      action: "WALLET_VIEW",
      entity: "Company",
      entityId: company.slug,
      detail: `wallet dibuka oleh ${user?.name ?? "-"} (${cards.length} kartu holder)`,
    });

    return ok({ company: { id: company.id, slug: company.slug, name: company.name }, cards, history, requests: openRequests, notifications });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat wallet.", 500);
  }
}
