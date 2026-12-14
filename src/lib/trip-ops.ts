/**
 * SMART IDENTITY PHASE 9 — Event & Travel Ops (lib/trip-ops.ts).
 *
 * Mesin pass operasional:
 *  • EventPass        — tiket QR satu Event utk peserta (jamaah/petugas).
 *  • TripOperatorPass — pass petugas/operator utk manifest, check-in bus,
 *                       hotel, marshal (scopes).
 *  • PassScan         — log pemindaian APPEND-ONLY: OK maupun penolakan
 *                       (DUPLICATE/EXPIRED/SUSPENDED/REVOKED/NOT_FOUND/
 *                       WRONG_EVENT) semuanya terekam — audit-friendly.
 *
 * Token QR pass = randomBytes(32) base64url, disimpan HANYA sebagai SHA-256
 * (tokenHash) — pola sama dengan CredentialToken (PHASE 2, SECURITY-PLAN §1).
 * Token mentah dikembalikan SEKALI saat terbit/rotasi untuk di-embed ke QR
 * (URL halaman publik /ops/c/<token>).
 *
 * GUARDRAIL poin ≠ izin: lib ini TIDAK pernah membaca/menulis poin atau ledger
 * KTA. Keputusan gerbang hanya dari status Credential/PilgrimCard — dan status
 * itu dicek REAL-TIME saat check-in (credential yang baru DISUSPENSI langsung
 * menolak pass yang sudah terbit), teruji di smoke T-8.
 *
 * Murni DI — menerima PrismaClient maupun TransactionClient.
 */
import { createHash, randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";

type PassWithEvent = Prisma.EventPassGetPayload<{
  include: { event: { select: { title: true; location: true; startsAt: true } } };
}>;

export function hashPassToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/** Token mentah pass — JANGAN disimpan/log; hanya untuk QR & sekali-lihat. */
export function makePassToken(): { raw: string; tokenHash: string } {
  const raw = randomBytes(32).toString("base64url");
  return { raw, tokenHash: hashPassToken(raw) };
}

/** Keputusan gerbang — ok=true hanya untuk result OK. */
export interface PassDecision {
  ok: boolean;
  result: "OK" | "DUPLICATE" | "EXPIRED" | "SUSPENDED" | "REVOKED" | "NOT_FOUND" | "WRONG_EVENT";
  message: string;
  pass?: {
    code: string;
    holderName: string;
    category: string;
    status: string;
    eventTitle?: string;
    eventLocation?: string;
    eventStartsAt?: string;
    scopes?: string;
    checkedInAt?: string | null;
    gate?: string | null;
  };
}

const BADGE: Record<string, string> = {
  DUPLICATE: "Sudah check-in sebelumnya",
  EXPIRED: "Pass kedaluwarsa",
  SUSPENDED: "Pass dihentikan sementara / identitas tertaut tidak aktif",
  REVOKED: "Pass dicabut",
  NOT_FOUND: "Pass tidak dikenali",
  WRONG_EVENT: "Pass bukan untuk acara ini",
};

function decision(result: PassDecision["result"], pass?: NonNullable<PassDecision["pass"]>, checkedInAt?: string | null, gate?: string | null): PassDecision {
  if (result === "OK") {
    return {
      ok: true, result, message: "Check-in berhasil",
      pass: pass ? { ...pass, status: "CHECKED_IN", checkedInAt: new Date().toISOString(), gate: gate ?? null } : undefined,
    };
  }
  if (result === "DUPLICATE") {
    return {
      ok: false, result, message: BADGE[result],
      pass: pass ? { ...pass, checkedInAt: checkedInAt ?? null, gate: gate ?? null } : undefined,
    };
  }
  return { ok: false, result, message: BADGE[result], pass };
}

/* ================= nomor pass ================= */

/** MHD-EVP-YYYY-###### — retry anti-race ala pilgrim-cards (loop 5x). */
export async function nextEventPassCode(db: PrismaClient): Promise<string> {
  const year = new Date().getFullYear();
  for (let i = 0; i < 5; i++) {
    const max = await db.eventPass.aggregate({ _max: { code: true }, where: { code: { startsWith: `MHD-EVP-${year}-` } } });
    const n = max._max.code ? parseInt(max._max.code.slice(-6), 10) + 1 : 1;
    const code = `MHD-EVP-${year}-${String(n).padStart(6, "0")}`;
    if (!(await db.eventPass.findUnique({ where: { code }, select: { id: true } }))) return code;
  }
  throw new Error("Gagal membangkitkan nomor EventPass (konflik berulang)");
}

/** MHD-TOP-YYYY-#### — pola sama. */
export async function nextTripOpCode(db: PrismaClient): Promise<string> {
  const year = new Date().getFullYear();
  for (let i = 0; i < 5; i++) {
    const max = await db.tripOperatorPass.aggregate({ _max: { code: true }, where: { code: { startsWith: `MHD-TOP-${year}-` } } });
    const n = max._max.code ? parseInt(max._max.code.slice(-4), 10) + 1 : 1;
    const code = `MHD-TOP-${year}-${String(n).padStart(4, "0")}`;
    if (!(await db.tripOperatorPass.findUnique({ where: { code }, select: { id: true } }))) return code;
  }
  throw new Error("Gagal membangkitkan nomor TripOperatorPass (konflik berulang)");
}

const PASS_OK_STATUS = "ACTIVE";

/* ================= EventPass ================= */

export interface IssueEventPassInput {
  eventId: string;
  credentialId?: string | null;
  pilgrimCardId?: string | null;
  holderName: string;
  holderPhone?: string;
  category?: string;
  validUntil?: Date | null;
  note?: string | null;
  issuedBy?: string;
}

/**
 * Terbit EventPass. GUARDRAIL penerbitan: credential/pilgrimCard tertaut
 * HARUS aktif — SUSPENDED/REVOKED/EXPIRED/SUPERSEDED ditolak di pintu terbit.
 * Token mentah hanya ada di nilai kembalikan.
 */
export async function issueEventPass(
  db: PrismaClient,
  input: IssueEventPassInput
): Promise<{ passCode: string; token: string }> {
  const event = await db.event.findUnique({ where: { id: input.eventId }, select: { id: true } });
  if (!event) throw new Error("Event tidak ditemukan");
  if (!input.holderName?.trim()) throw new Error("Nama pemegang wajib diisi");

  if (input.credentialId) {
    const cred = await db.credential.findUnique({ where: { id: input.credentialId }, select: { status: true, cardNo: true } });
    if (!cred) throw new Error("Credential tidak ditemukan");
    if (cred.status !== PASS_OK_STATUS) throw new Error(`Credential ${cred.cardNo} berstatus ${cred.status} — penerbitan pass ditolak (poin ≠ izin)`);
  }
  if (input.pilgrimCardId) {
    const card = await db.pilgrimCard.findUnique({ where: { id: input.pilgrimCardId }, select: { status: true, cardNo: true } });
    if (!card) throw new Error("Kartu jamaah tidak ditemukan");
    if (card.status !== PASS_OK_STATUS) throw new Error(`Kartu jamaah ${card.cardNo} berstatus ${card.status} — penerbitan pass ditolak`);
  }

  const code = await nextEventPassCode(db);
  const { raw, tokenHash } = makePassToken();
  const pass = await db.eventPass.create({
    data: {
      code, eventId: input.eventId,
      credentialId: input.credentialId ?? null,
      pilgrimCardId: input.pilgrimCardId ?? null,
      holderName: input.holderName.trim(), holderPhone: input.holderPhone ?? "",
      category: input.category ?? "JAMAAH", tokenHash,
      validUntil: input.validUntil ?? null, note: input.note ?? null,
      issuedBy: input.issuedBy ?? "",
    },
    select: { code: true },
  });
  return { passCode: pass.code, token: raw };
}

/** Status efektif pass: validUntil lampau → EXPIRED (tanpa tulis DB, ala PilgrimCard). */
function effectiveStatus(p: { status: string; validUntil: Date | null }): string {
  if (p.status !== "CHECKED_IN" && p.validUntil && p.validUntil.getTime() < Date.now()) return "EXPIRED";
  return p.status;
}

/**
 * Check-in EventPass via token QR. Setiap percobaan (OK & penolakan) ditulis
 * ke PassScan (append-only). Check-in ulang → DUPLICATE (idempoten, data
 * check-in pertama tetap — tidak pernah ditimpa). Status identitas tertaut
 * dicek real-time (guardrail poin ≠ izin, T-8).
 */
export async function checkinEventPass(
  db: PrismaClient,
  rawToken: string,
  opts: { gate?: string; by?: string; eventId?: string } = {}
): Promise<PassDecision> {
  const tokenHash = hashPassToken(rawToken);
  const pass = await db.eventPass.findUnique({
    where: { tokenHash },
    include: { event: { select: { title: true, location: true, startsAt: true } } },
  }) satisfies PassWithEvent | null as PassWithEvent | null;

  const view = pass ? {
    code: pass.code, holderName: pass.holderName, category: pass.category, status: effectiveStatus(pass),
    eventTitle: pass.event.title, eventLocation: pass.event.location,
    eventStartsAt: pass.event.startsAt.toISOString(), scopes: undefined,
    checkedInAt: pass.checkedInAt?.toISOString() ?? null, gate: pass.gate,
  } : undefined;

  if (!pass) {
    await db.passScan.create({
      data: { passKind: "EVENT_PASS", passId: "", passCode: "", result: "NOT_FOUND", gate: opts.gate ?? "", by: opts.by ?? "", detail: `hash=${tokenHash.slice(0, 12)}…` },
    });
    return decision("NOT_FOUND");
  }

  const eff = effectiveStatus(pass);
  const log = async (result: PassDecision["result"], detail?: string, id?: string, code?: string) => {
    await db.passScan.create({
      data: { passKind: "EVENT_PASS", passId: id ?? pass.id, passCode: code ?? pass.code, result, gate: opts.gate ?? "", by: opts.by ?? "", detail },
    });
  };

  if (eff === "REVOKED") { await log("REVOKED"); return decision("REVOKED", view); }
  if (eff === "SUSPENDED") { await log("SUSPENDED"); return decision("SUSPENDED", view); }
  if (eff === "EXPIRED") { await log("EXPIRED", `validUntil=${pass.validUntil?.toISOString() ?? "-"}`); return decision("EXPIRED", view); }
  if (opts.eventId && opts.eventId !== pass.eventId) { await log("WRONG_EVENT", `dipinta=${opts.eventId}`); return decision("WRONG_EVENT", view); }

  // GUARDRAIL real-time: identitas tertaut harus masih aktif SAAT check-in.
  if (pass.credentialId) {
    const cred = await db.credential.findUnique({ where: { id: pass.credentialId }, select: { status: true, cardNo: true } });
    if (cred && cred.status !== PASS_OK_STATUS && cred.status !== "SUPERSEDED") {
      await log("SUSPENDED", `credential ${cred.cardNo} kini ${cred.status}`);
      return decision("SUSPENDED", view);
    }
  }
  if (pass.pilgrimCardId) {
    const card = await db.pilgrimCard.findUnique({ where: { id: pass.pilgrimCardId }, select: { status: true, cardNo: true } });
    if (card && card.status !== PASS_OK_STATUS) {
      await log("SUSPENDED", `pilgrimCard ${card.cardNo} kini ${card.status}`);
      return decision("SUSPENDED", view);
    }
  }

  if (pass.status === "CHECKED_IN") {
    await log("DUPLICATE", `gate pertama=${pass.gate ?? "-"}`);
    return decision("DUPLICATE", view, pass.checkedInAt?.toISOString() ?? null, pass.gate);
  }

  const gate = opts.gate ?? "";
  const [updated] = await db.$transaction([
    db.eventPass.update({
      where: { id: pass.id },
      data: { status: "CHECKED_IN", checkedInAt: new Date(), checkedInBy: opts.by ?? "", gate },
      include: { event: { select: { title: true, location: true, startsAt: true } } },
    }),
    db.passScan.create({ data: { passKind: "EVENT_PASS", passId: pass.id, passCode: pass.code, result: "OK", gate, by: opts.by ?? "", detail: `credential=${pass.credentialId ?? "-"} card=${pass.pilgrimCardId ?? "-"}` } }),
  ]);
  return decision("OK", {
    code: updated.code, holderName: updated.holderName, category: updated.category, status: "CHECKED_IN",
    eventTitle: updated.event.title, eventLocation: updated.event.location, eventStartsAt: updated.event.startsAt.toISOString(),
  }, null, gate);
}

/** Rotasi token QR EventPass — token lama otomatis gugur (hash diganti). */
export async function rotateEventPassToken(db: PrismaClient, passId: string): Promise<string> {
  const pass = await db.eventPass.findUnique({ where: { id: passId }, select: { code: true } });
  if (!pass) throw new Error("Pass tidak ditemukan");
  const { raw, tokenHash } = makePassToken();
  await db.$transaction([
    db.eventPass.update({ where: { id: passId }, data: { tokenHash } }),
    db.passScan.create({ data: { passKind: "EVENT_PASS", passId, passCode: pass.code, result: "OK", by: "sistem", detail: "TOKEN_ROTATED — token lama gugur" } }),
  ]);
  return raw;
}

/* ================= TripOperatorPass ================= */

const TRIP_SCOPES = ["MANIFEST", "CHECKIN", "TRANSPORT", "HOTEL", "MARSHAL"] as const;

export interface IssueTripOpPassInput {
  holderKind?: "OPERATOR" | "PETUGAS";
  memberId?: string | null;
  credentialId?: string | null;
  packageId?: string | null;
  groupId?: string | null;
  scopes: string[]; // subset TRIP_SCOPES
  validFrom?: Date | null;
  validUntil?: Date | null;
  note?: string | null;
  issuedBy?: string;
}

export async function issueTripOperatorPass(
  db: PrismaClient,
  input: IssueTripOpPassInput
): Promise<{ passCode: string; token: string }> {
  const scopes = input.scopes.filter((s) => (TRIP_SCOPES as readonly string[]).includes(s));
  if (!scopes.length) throw new Error("Minimal satu scope valid diperlukan");
  if (input.memberId) {
    const m = await db.member.findUnique({ where: { id: input.memberId }, select: { id: true } });
    if (!m) throw new Error("Member (operator) tidak ditemukan");
  }
  if (input.credentialId) {
    const cred = await db.credential.findUnique({ where: { id: input.credentialId }, select: { status: true, cardNo: true } });
    if (!cred) throw new Error("Credential tidak ditemukan");
    if (cred.status !== PASS_OK_STATUS) throw new Error(`Credential ${cred.cardNo} berstatus ${cred.status} — penerbitan pass ditolak (poin ≠ izin)`);
  }
  if (input.packageId) {
    const p = await db.tourPackage.findUnique({ where: { id: input.packageId }, select: { id: true } });
    if (!p) throw new Error("Paket keberangkatan tidak ditemukan");
  }
  if (input.groupId) {
    const g = await db.travelGroup.findUnique({ where: { id: input.groupId }, select: { id: true } });
    if (!g) throw new Error("Grup perjalanan tidak ditemukan");
  }

  const code = await nextTripOpCode(db);
  const { raw, tokenHash } = makePassToken();
  const pass = await db.tripOperatorPass.create({
    data: {
      code, holderKind: input.holderKind ?? "OPERATOR",
      memberId: input.memberId ?? null, credentialId: input.credentialId ?? null,
      packageId: input.packageId ?? null, groupId: input.groupId ?? null,
      scopes: scopes.join(","), tokenHash,
      validFrom: input.validFrom ?? null, validUntil: input.validUntil ?? null,
      note: input.note ?? null, issuedBy: input.issuedBy ?? "",
    },
    select: { code: true },
  });
  return { passCode: pass.code, token: raw };
}

/** Verifikasi pass operator di lapangan (bukan check-in peserta) — teraudit. */
export async function verifyTripOperatorPass(
  db: PrismaClient,
  rawToken: string,
  opts: { by?: string } = {}
): Promise<PassDecision> {
  const tokenHash = hashPassToken(rawToken);
  const pass = await db.tripOperatorPass.findUnique({
    where: { tokenHash },
    include: {
      member: { select: { name: true, licenseNo: true } },
      pkg: { select: { title: true } },
      group: { select: { name: true, code: true } },
    },
  });
  const view = pass ? {
    code: pass.code, holderName: pass.member?.name ?? pass.holderKind,
    category: pass.scopes, status: effectiveStatus(pass),
    scopes: pass.scopes,
    eventTitle: pass.group ? `Rombongan ${pass.group.name} (${pass.group.code})` : pass.pkg?.title,
    checkedInAt: null as string | null, gate: null as string | null,
  } : undefined;

  const log = async (result: PassDecision["result"], detail?: string) => {
    await db.passScan.create({
      data: { passKind: "TRIP_OPERATOR_PASS", passId: pass?.id ?? "", passCode: pass?.code ?? "", result, by: opts.by ?? "", detail },
    });
  };

  if (!pass) {
    await db.passScan.create({ data: { passKind: "TRIP_OPERATOR_PASS", passId: "", passCode: "", result: "NOT_FOUND", by: opts.by ?? "", detail: `hash=${tokenHash.slice(0, 12)}…` } });
    return decision("NOT_FOUND");
  }
  if (pass.status === "REVOKED") { await log("REVOKED"); return decision("REVOKED", view); }
  if (pass.status === "SUSPENDED") { await log("SUSPENDED"); return decision("SUSPENDED", view); }
  if (effectiveStatus(pass) === "EXPIRED") { await log("EXPIRED", `validUntil=${pass.validUntil?.toISOString() ?? "-"}`); return decision("EXPIRED", view); }

  // GUARDRAIL real-time: credential operator harus masih aktif.
  if (pass.credentialId) {
    const cred = await db.credential.findUnique({ where: { id: pass.credentialId }, select: { status: true, cardNo: true } });
    if (cred && cred.status !== PASS_OK_STATUS && cred.status !== "SUPERSEDED") {
      await log("SUSPENDED", `credential ${cred.cardNo} kini ${cred.status}`);
      return decision("SUSPENDED", view);
    }
  }

  await log("OK", `scopes=${pass.scopes}`);
  return decision("OK", view);
}

export async function rotateTripOpToken(db: PrismaClient, passId: string): Promise<string> {
  const pass = await db.tripOperatorPass.findUnique({ where: { id: passId }, select: { code: true } });
  if (!pass) throw new Error("Pass tidak ditemukan");
  const { raw, tokenHash } = makePassToken();
  await db.$transaction([
    db.tripOperatorPass.update({ where: { id: passId }, data: { tokenHash } }),
    db.passScan.create({ data: { passKind: "TRIP_OPERATOR_PASS", passId, passCode: pass.code, result: "OK", by: "sistem", detail: "TOKEN_ROTATED — token lama gugur" } }),
  ]);
  return raw;
}
