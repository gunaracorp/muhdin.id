/**
 * SMART IDENTITY PHASE 2 — MULTI-CARD ENGINE (MIGRATION-PLAN.md M4).
 *
 * Core: penerbitan kartu Credential generik.
 *  - Nomor baru `MUH-<TYPE>-YYYY-######` dari sequencer IdSequence (scope MUH-<TYPE>)
 *    — aman konkurensi (menutup K-1 untuk kartu, lanjutan PHASE 1).
 *  - SATU holder boleh memegang BANYAK kartu (BPW + PPIU + PIHK sekaligus) —
 *    menutup K-2 (kartu 1:1).
 *  - Setiap perubahan status tercatat sebagai CredentialEvent DI DALAM transaksi
 *    yang sama → tidak ada kartu tanpa event (T-22).
 *  - Kartu lama (MemberCard KTA-…) menjadi "bayangan" aktif via shadowFromLegacyCard
 *    — MemberCard TETAP sumber poin/tier sampai PHASE 6 (dual-run, M4).
 *
 * Murni DI (klien Prisma dioper sebagai parameter) — API route & skrip CLI sama
 *-sama memakainya. Bulk memakai loop BERURUTAN (kunci tulis SQLite), M4 §3.
 */
import type { PrismaClient } from "@prisma/client";
import { nextSequenceValue } from "../identity/numbering";
import { createToken, revokeTokens } from "./token";

export const CREDENTIAL_TYPE_CODES = [
  "BPW", "PPIU", "PIHK", "AUTH_PERSON", "PROFESSIONAL", "UMUM",
] as const;
export type CredentialTypeCode = (typeof CREDENTIAL_TYPE_CODES)[number];

export const CREDENTIAL_STATUSES = [
  "DRAFT", "PENDING", "ACTIVE", "SUSPENDED", "EXPIRED", "REVOKED", "SUPERSEDED",
] as const;

export const TEMPLATE_VERSION = "TPL-2026-A";

type IssueInput = {
  holderKind: "COMPANY" | "PERSON";
  companyId?: string;
  personId?: string;
  typeCode: CredentialTypeCode;
  membershipId?: string; // kartu keanggotaan: wajib terikat Membership
  licenseId?: string; // kartu izin (opsional)
  approved?: boolean; // true → langsung ACTIVE; false → PENDING (menunggu persetujuan)
  byUser?: string;
  expiresInDays?: number;
  withToken?: boolean; // token QR ber-hash (mentah dikembalikan SEKALI)
};

export interface IssueResult {
  credential: { id: string; cardNo: string; status: string; typeCode: string };
  tokenRaw?: string; // HANYA sekali ini — tidak pernah disimpan/log
  eventLogged: boolean;
}

/** Terbitkan kartu baru (nomor MUH-…). Semua tulisan dalam SATU transaksi. */
export async function issueCredential(client: PrismaClient, input: IssueInput): Promise<IssueResult> {
  const status = input.approved ? "ACTIVE" : "PENDING";
  const expiresAt = input.expiresInDays
    ? new Date(Date.now() + input.expiresInDays * 86400e3)
    : null;

  return client.$transaction(async (tx) => {
    const cardNo = await nextSequenceValue(tx, `MUH-${input.typeCode}`);
    const credential = await tx.credential.create({
      data: {
        typeCode: input.typeCode,
        holderKind: input.holderKind,
        companyId: input.holderKind === "COMPANY" ? (input.companyId ?? null) : null,
        personId: input.holderKind === "PERSON" ? (input.personId ?? null) : null,
        membershipId: input.membershipId ?? null,
        licenseId: input.licenseId ?? null,
        cardNo,
        status,
        issuedAt: new Date(),
        expiresAt,
        templateVersion: TEMPLATE_VERSION,
      },
    });
    // Event ISSUED dalam transaksi yang sama (T-11/T-22: tidak ada kartu tanpa event).
    await tx.credentialEvent.create({
      data: {
        credentialId: credential.id,
        event: "ISSUED",
        byUser: input.byUser ?? "sistem",
        note: status === "ACTIVE" ? "Terbit aktif via jalur baru" : "Diterbitkan — menunggu persetujuan",
      },
    });

    let tokenRaw: string | undefined;
    if (input.withToken) {
      const t = await createToken(tx, credential.id, { kind: "PERMANENT" });
      tokenRaw = t.raw;
    }
    return {
      credential: { id: credential.id, cardNo, status, typeCode: input.typeCode },
      tokenRaw,
      eventLogged: true,
    };
  });
}

/**
 * Terbit ulang (T-14): kartu baru (nomor baru) + `reissueOfId`; kartu lama →
 * SUPERSEDED di histori. Identitas keanggotaan TIDAK bertambah (kartu baru
 * terikat Membership yang sama).
 */
export async function reissueCredential(
  client: PrismaClient,
  opts: { credentialId: string; byUser?: string; note?: string; withToken?: boolean }
): Promise<IssueResult & { supersededCardNo: string }> {
  return client.$transaction(async (tx) => {
    const old = await tx.credential.findUnique({ where: { id: opts.credentialId } });
    if (!old) throw new Error("Kartu tidak ditemukan.");
    if (["REVOKED", "SUPERSEDED"].includes(old.status)) {
      throw new Error(`Kartu berstatus ${old.status} tidak dapat diterbitkan ulang.`);
    }

    const cardNo = await nextSequenceValue(tx, `MUH-${old.typeCode}`);
    const created = await tx.credential.create({
      data: {
        typeCode: old.typeCode,
        holderKind: old.holderKind,
        companyId: old.companyId,
        personId: old.personId,
        membershipId: old.membershipId,
        licenseId: old.licenseId,
        cardNo,
        status: "ACTIVE",
        issuedAt: new Date(),
        expiresAt: old.expiresAt,
        templateVersion: TEMPLATE_VERSION,
        reissueOfId: old.id,
      },
    });
    await tx.credentialEvent.create({
      data: {
        credentialId: created.id,
        event: "REISSUED",
        byUser: opts.byUser ?? "sistem",
        note: `Terbit ulang dari ${old.cardNo}${opts.note ? ` — ${opts.note}` : ""}`,
      },
    });
    await tx.credential.update({
      where: { id: old.id },
      data: { status: "SUPERSEDED", updatedAt: new Date() },
    });
    await tx.credentialEvent.create({
      data: {
        credentialId: old.id,
        event: "REISSUED",
        byUser: opts.byUser ?? "sistem",
        note: `Digantikan oleh ${cardNo} — kartu lama SUPERSEDED (T-14)`,
      },
    });
    // SMART IDENTITY PHASE 4 (M5) — token kartu lama MATI (konsisten T-25):
    // kartu SUPERSEDED bukan dokumen valid, QR-nya pun harus berhenti.
    await revokeTokens(tx, old.id);

    let tokenRaw: string | undefined;
    if (opts.withToken) {
      tokenRaw = (await createToken(tx, created.id, { kind: "PERMANENT" })).raw;
    }
    return {
      credential: { id: created.id, cardNo, status: created.status, typeCode: created.typeCode },
      tokenRaw,
      eventLogged: true,
      supersededCardNo: old.cardNo,
    };
  });
}

/** Ubah status (SUSPENDED/REVOKED/ACTIVE kembali/EXPIRED) + event + revoke token saat REVOKED. */
export async function setCredentialStatus(
  client: PrismaClient,
  opts: { credentialId: string; status: "ACTIVE" | "SUSPENDED" | "REVOKED" | "EXPIRED"; byUser?: string; note?: string }
) {
  return client.$transaction(async (tx) => {
    const cred = await tx.credential.findUnique({ where: { id: opts.credentialId } });
    if (!cred) throw new Error("Kartu tidak ditemukan.");
    const revokedAt = opts.status === "REVOKED" ? new Date() : null;
    const updated = await tx.credential.update({
      where: { id: cred.id },
      data: { status: opts.status, revokedAt, updatedAt: new Date() },
    });
    const eventMap = { SUSPENDED: "SUSPENDED", REVOKED: "REVOKED", EXPIRED: "NOTED", ACTIVE: "NOTED" } as const;
    await tx.credentialEvent.create({
      data: {
        credentialId: cred.id,
        event: eventMap[opts.status],
        byUser: opts.byUser ?? "sistem",
        note:
          opts.note ??
          (opts.status === "ACTIVE" ? "Diaktifkan kembali" : `Status → ${opts.status}`),
      },
    });
    // Revocation mematikan SEMUA token (T-25 di PHASE 4 akan uji token lama mati).
    if (opts.status === "REVOKED") {
      await tx.credentialToken.updateMany({
        where: { credentialId: cred.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return updated;
  });
}

/** Perpanjang masa berlaku + event RENEWED. */
export async function renewCredential(
  client: PrismaClient,
  opts: { credentialId: string; expiresInDays: number; byUser?: string; note?: string }
) {
  return client.$transaction(async (tx) => {
    const cred = await tx.credential.findUnique({ where: { id: opts.credentialId } });
    if (!cred) throw new Error("Kartu tidak ditemukan.");
    const expiresAt = new Date(Date.now() + opts.expiresInDays * 86400e3);
    const updated = await tx.credential.update({
      where: { id: cred.id },
      data: { expiresAt, status: "ACTIVE", updatedAt: new Date() },
    });
    await tx.credentialEvent.create({
      data: {
        credentialId: cred.id,
        event: "RENEWED",
        byUser: opts.byUser ?? "sistem",
        note: opts.note ?? `Diperpanjang hingga ${expiresAt.toISOString().slice(0, 10)}`,
      },
    });
    return updated;
  });
}

/** Petakan tipe Member lama → typeCode kartu (sama dengan kategori Membership). */
export function typeCodeFromMemberType(type: string): CredentialTypeCode {
  const t = (type || "").toUpperCase();
  if (t.includes("PPIU")) return "PPIU";
  if (t.includes("PIHK")) return "PIHK";
  if (t.includes("BPW") || t.includes("BIRO") || t.includes("TRAVEL")) return "BPW";
  return "UMUM";
}

export interface ShadowInput {
  cardNo: string; // nomor lama KTA-… dipertahankan (kompatibilitas selamanya)
  status: string; // ikut status kartu lama (ACTIVE/SUSPENDED)
  issuedAt: Date;
  legacyCardId: string;
  typeCode: CredentialTypeCode;
  companyId?: string;
  personId?: string;
  membershipId?: string;
}

/** Buat "bayangan" kartu lama (backfill M4) — idempoten via legacyCardId. */
export async function shadowFromLegacyCard(
  client: PrismaClient,
  input: ShadowInput
): Promise<{ credential: { id: string; cardNo: string; status: string }; created: boolean }> {
  const existing = await client.credential.findUnique({ where: { legacyCardId: input.legacyCardId } });
  if (existing) return { credential: existing, created: false };
  // SMART IDENTITY PHASE 10 — idempotensi ganda: nomor lama KTA-… unik di
  // Credential; bila nomor itu sudah dipakai kartu smart (mis. uji/terbit
  // berulang), bayangan TIDAK dibuat ulang (skip) — backfill tak pernah
  // meledak unique-constraint dan tetap idempoten sejak kondisi apa pun.
  const sameNo = await client.credential.findUnique({ where: { cardNo: input.cardNo } });
  if (sameNo) return { credential: sameNo, created: false };

  const created = await client.$transaction(async (tx) => {
    const cred = await tx.credential.create({
      data: {
        typeCode: input.typeCode,
        holderKind: input.companyId ? "COMPANY" : "PERSON",
        companyId: input.companyId ?? null,
        personId: input.personId ?? null,
        membershipId: input.membershipId ?? null,
        cardNo: input.cardNo, // nomor lama, BUKAN MUH- baru
        status: input.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE",
        issuedAt: input.issuedAt,
        templateVersion: "LEGACY-KTA", // template lama — bukan TPL-2026-A
        legacyCardId: input.legacyCardId,
      },
    });
    await tx.credentialEvent.create({
      data: {
        credentialId: cred.id,
        event: "ISSUED",
        byUser: "backfill-m4",
        note: `Bayangan kartu lama ${input.cardNo} (issuedAt ${input.issuedAt.toISOString().slice(0, 10)}) — MemberCard tetap sumber poin/tier`,
      },
    });
    return cred;
  });
  return { credential: created, created: true };
}
