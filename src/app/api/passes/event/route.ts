import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { issueEventPass } from "@/lib/trip-ops";
import { requireAdmin } from "@/lib/auth";

/**
 * SMART IDENTITY PHASE 9 — Event & Travel Ops: EventPass.
 * GET  admin: daftar pass per event (filter eventId/status/q) + statistik.
 * POST admin: terbit pass — jalur identitas credential MUH-… ATAU kartu
 *   jamaah MHD-JM-… ATAU manual (nama+telepon). Token QR mentah dikembalikan
 *   SEKALI (sekali-lihat, tidak disimpan/log). GUARDRAIL: credential/kartu
 *   SUSPENDED ditolak di pintu terbit (poin ≠ izin).
 */
export async function GET(req: NextRequest) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "CARD_ISSUER"]);
  if (denied) return denied;
  try {
    const sp = new URL(req.url).searchParams;
    const eventId = sp.get("eventId") ?? undefined;
    const status = sp.get("status") ?? undefined;
    const q = sp.get("q")?.trim();
    const where = {
      ...(eventId ? { eventId } : {}),
      ...(status ? { status } : {}),
      ...(q ? { OR: [{ code: { contains: q } }, { holderName: { contains: q } }] } : {}),
    };
    const [rows, total, checkedIn, active] = await Promise.all([
      db.eventPass.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 200,
        include: { event: { select: { title: true, startsAt: true } } },
      }),
      db.eventPass.count({ where }),
      db.eventPass.count({ where: { ...where, status: "CHECKED_IN" } }),
      db.eventPass.count({ where: { ...where, status: "ACTIVE" } }),
    ]);
    return ok({
      stats: { total, checkedIn, active },
      rows: rows.map((r) => ({
        id: r.id, code: r.code, holderName: r.holderName, holderPhone: r.holderPhone,
        category: r.category, status: r.status, eventId: r.eventId,
        eventTitle: r.event.title, eventStartsAt: r.event.startsAt,
        checkedInAt: r.checkedInAt, gate: r.gate, validUntil: r.validUntil,
        issuedBy: r.issuedBy, note: r.note, createdAt: r.createdAt,
      })),
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal memuat pass", 500);
  }
}

export async function POST(req: NextRequest) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "CARD_ISSUER"]);
  if (denied) return denied;
  try {
    const body = (await req.json()) as {
      eventId?: string; credentialCardNo?: string; pilgrimCardNo?: string;
      holderName?: string; holderPhone?: string; category?: string;
      validUntil?: string; note?: string;
    };
    if (!body.eventId) return fail("eventId wajib diisi");

    let credentialId: string | null = null;
    let pilgrimCardId: string | null = null;
    let holderName = (body.holderName ?? "").trim();

    if (body.credentialCardNo?.trim()) {
      const cred = await db.credential.findUnique({
        where: { cardNo: body.credentialCardNo.trim() },
        select: { id: true, person: { select: { fullName: true } }, company: { select: { name: true } } },
      });
      if (!cred) return fail("Credential dengan nomor itu tidak ditemukan", 404);
      credentialId = cred.id;
      if (!holderName) holderName = cred.person?.fullName || cred.company?.name || "";
    }
    if (body.pilgrimCardNo?.trim()) {
      const card = await db.pilgrimCard.findUnique({ where: { cardNo: body.pilgrimCardNo.trim() }, select: { id: true, fullName: true } });
      if (!card) return fail("Kartu jamaah dengan nomor itu tidak ditemukan", 404);
      pilgrimCardId = card.id;
      if (!holderName) holderName = card.fullName;
    }
    if (!credentialId && !pilgrimCardId && !holderName) {
      return fail("Isi nomor credential/kartu jamaah, atau nama pemegang manual");
    }

    const me = await requireAdmin().catch(() => null);
    const { passCode, token } = await issueEventPass(db, {
      eventId: body.eventId,
      credentialId,
      pilgrimCardId,
      holderName,
      holderPhone: body.holderPhone ?? "",
      category: body.category ?? "JAMAAH",
      validUntil: body.validUntil ? new Date(body.validUntil) : null,
      note: body.note ?? null,
      issuedBy: me?.email ?? "",
    });
    void logAudit(req, { action: "PASS_EVENT_ISSUE", entity: "EventPass", entityId: passCode, detail: `category=${body.category ?? "JAMAAH"}` });
    // token mentah hanya di respons ini — tidak pernah disimpan/log
    return ok({ pass: { code: passCode, holderName, status: "ACTIVE" }, token }, 201);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal menerbitkan pass", 400);
  }
}
