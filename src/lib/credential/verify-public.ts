/**
 * SMART IDENTITY PHASE 4 (M5) — Verifikasi token QR PUBLIK (SECURITY-PLAN §1).
 *
 * Token mentah (base64url 32B) di-hash SHA-256 → lookup `CredentialToken`.
 * Token mentah TIDAK PERNAH disimpan/log; di halaman & API hanya field aman
 * yang tampil (tanpa nama person, kontak, poin). Status halaman lengkap:
 * VALID / ACTIVE / PENDING / EXPIRED / SUSPENDED / REVOKED / VERIFICATION REQUIRED
 * / NOT FOUND — blok Keanggotaan ≠ blok Izin (TEST-PLAN PHASE 4, T-12).
 *
 * Anti-enumerasi (T-23): token tak dikenal, dicabut, kedaluwarsa, dan kartu
 * SUPERSEDED → SEMUA jatuh ke NOT FOUND dengan bentuk respons yang sama.
 * Murni DI — menerima PrismaClient/TransactionClient.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { hashToken } from "./token";

type TxClient = Prisma.TransactionClient | PrismaClient;

export type VerifyState =
  | "ACTIVE" | "VALID" | "PENDING" | "EXPIRED" | "SUSPENDED"
  | "REVOKED" | "VERIFICATION_REQUIRED" | "NOT_FOUND";

export interface SafeVerifyResult {
  state: VerifyState;
  /** Judul status siap-tampil (sudah memuat VALID untuk kartu keanggotaan). */
  stateLabel: string;
  cardNoMasked: string;
  typeCode: string;
  typeLabel: string;
  holderKind: string;
  /** Nama organisasi publik (perusahaan) — BUKAN data pribadi person. */
  organizationName: string | null;
  issuedYear: number | null;
  expiresAt: string | null;
  templateVersion: string;
  /** Blok Keanggotaan (terpisah dari izin). */
  membership: { category: string; status: string } | null;
  /** Blok Izin (terpisah dari keanggotaan) — VERIFICATION REQUIRED muncul di sini. */
  license: { type: string; verifyStatus: string; numberMasked: string } | null;
}

export const STATE_LABELS: Record<VerifyState, string> = {
  ACTIVE: "AKTIF",
  VALID: "VALID",
  PENDING: "MENUNGGU AKTIVASI",
  EXPIRED: "KEDALUWARSA",
  SUSPENDED: "DIHENTIKAN SEMENTARA",
  REVOKED: "DICABUT",
  VERIFICATION_REQUIRED: "PERLU VERIFIKASI",
  NOT_FOUND: "NOT FOUND",
};

/** Topeng nomor kartu: MUH-PPIU-2026-000042 → MUH-PPIU-2026-••0042; KTA-2026-00001 → KTA-2026-••0001. */
export function maskCardNo(cardNo: string): string {
  const m = cardNo.match(/^([A-Z]+(?:-[A-Z_]+)*-\d{4}-)(\d{5,6})$/);
  if (!m) return cardNo.slice(0, 9) + "••••";
  return `${m[1]}••${m[2].slice(-4)}`;
}

function typeLabel(code: string): string {
  return (
    {
      BPW: "Kartu Anggota BPW",
      PPIU: "Kartu Anggota PPIU",
      PIHK: "Kartu Anggota PIHK",
      AUTH_PERSON: "Kartu Personal Berthoor",
      PROFESSIONAL: "Kartu Profesional",
      UMUM: "Kartu Anggota Umum",
    }[code] ?? code
  );
}

/** Hasil seragam NOT FOUND — selalu objek sama (anti-enumerasi). */
export function notFound(): SafeVerifyResult {
  return {
    state: "NOT_FOUND",
    stateLabel: STATE_LABELS.NOT_FOUND,
    cardNoMasked: "",
    typeCode: "",
    typeLabel: "",
    holderKind: "",
    organizationName: null,
    issuedYear: null,
    expiresAt: null,
    templateVersion: "",
    membership: null,
    license: null,
  };
}

/** Peta status kartu → status halaman (field aman saja). */
async function toSafeResult(client: TxClient, tokenId: string): Promise<SafeVerifyResult> {
  const cred = await client.credential.findFirst({
    where: { tokens: { some: { id: tokenId } } },
    include: {
      company: { select: { name: true } },
      membership: { select: { category: true, status: true } },
      license: { select: { type: true, verifyStatus: true, number: true } },
    },
  });
  if (!cred) return notFound();

  const now = new Date();
  let state: VerifyState;
  if (cred.status === "REVOKED") state = "REVOKED";
  else if (cred.status === "SUPERSEDED") state = "NOT_FOUND"; // kartu digantikan → token mati
  else if (cred.status === "EXPIRED" || (cred.expiresAt && cred.expiresAt < now)) state = "EXPIRED";
  else if (cred.status === "SUSPENDED") state = "SUSPENDED";
  else if (cred.status === "PENDING" || cred.status === "DRAFT") state = "PENDING";
  else state = "ACTIVE";

  // Kartu keanggotaan (ada blok keanggotaan & bukan kartu izin murni) → VALID.
  const isMembershipCard = !!cred.membership;
  if (state === "ACTIVE" && isMembershipCard) state = "VALID";

  return {
    state,
    stateLabel: STATE_LABELS[state],
    cardNoMasked: maskCardNo(cred.cardNo),
    typeCode: cred.typeCode,
    typeLabel: typeLabel(cred.typeCode),
    holderKind: cred.holderKind,
    organizationName: cred.company?.name ?? null,
    issuedYear: cred.issuedAt.getFullYear(),
    expiresAt: cred.expiresAt ? cred.expiresAt.toISOString().slice(0, 10) : null,
    templateVersion: cred.templateVersion,
    membership: cred.membership
      ? { category: cred.membership.category, status: cred.membership.status }
      : null,
    license: cred.license
      ? {
          type: cred.license.type,
          verifyStatus: cred.license.verifyStatus,
          numberMasked: maskCardNo(cred.license.number ?? ""),
        }
      : null,
  };
}

/**
 * Verifikasi token mentah dari QR. Token tak dikenal / dicabut / kedaluwarsa /
 * kartu SUPERSEDED → NOT FOUND seragam. Token aktif → field aman kartu.
 */
export async function verifyTokenRaw(client: TxClient, rawToken: string): Promise<SafeVerifyResult> {
  const trimmed = (rawToken ?? "").trim();
  // Bentuk token kita: base64url 32B = 43 char. Format lain → NOT FOUND seragam
  // (tanpa pesan "format salah" — jangan beri sinyal enumerasi).
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(trimmed)) return notFound();
  const tokenHash = hashToken(trimmed);
  const token = await client.credentialToken.findUnique({
    where: { tokenHash },
    select: { id: true, revokedAt: true, expiresAt: true },
  });
  if (!token || token.revokedAt || (token.expiresAt && token.expiresAt < new Date())) {
    return notFound(); // T-25/T-23: bentuk sama untuk SEMUA kasus gagal token
  }
  // Riwayat pemindaian di lapis token (ROADMAP PHASE 4): hitung + cap waktu.
  await client.credentialToken.update({
    where: { id: token.id },
    data: { useCount: { increment: 1 }, lastUsedAt: new Date() },
  });
  return toSafeResult(client, token.id);
}
