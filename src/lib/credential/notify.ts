/**
 * SMART IDENTITY PHASE 2 — Notifikasi penerbitan kartu (M6, jalur email/WA).
 *
 * JUJUR: sandbox ini TIDAK punya kredensial provider email/WA, jadi implementasi
 * saat ini adalah interface pluggable + pencatatan event NOTED (audit-friendly).
 * Provider nyata (WA Business API / SMTP) tinggal ditancapkan di
 * `setCredentialNotifier` saat kredensial tersedia (dipetakan PHASE 8 sesuai
 * ROADMAP) — TIDAK ada klaim "terkirim" yang tidak pernah terjadi.
 */
import type { PrismaClient, Prisma } from "@prisma/client";

export interface CredentialNotification {
  cardNo: string;
  event: string;
  recipientHint?: string; // email/WA holder — tidak wajib tersedia
}

export interface CredentialNotifier {
  /** Kirim notifikasi; implementasi nyata akan memanggil provider WA/email. */
  send(notification: CredentialNotification): Promise<"sent" | "failed" | "not-configured">;
}

/** Notifier bawaan: TIDAK mengirim apa pun — selalu "not-configured" (jujur). */
export const logOnlyNotifier: CredentialNotifier = {
  async send() {
    return "not-configured";
  },
};

let activeNotifier: CredentialNotifier = logOnlyNotifier;

/** Tancapkan provider nyata (WA Business API / SMTP) saat kredensial tersedia. */
export function setCredentialNotifier(n: CredentialNotifier) {
  activeNotifier = n;
}

type TxClient = Prisma.TransactionClient | PrismaClient;

/**
 * Catat upaya notifikasi ke CredentialEvent (event NOTED) — jejak audit jujur:
 * status "not-configured" TERCATAT APA ADANYA, tidak ada klaim palsu.
 */
export async function notifyCredential(
  client: TxClient,
  credentialId: string,
  notification: CredentialNotification
): Promise<"sent" | "failed" | "not-configured"> {
  const outcome = await activeNotifier.send(notification);
  await client.credentialEvent.create({
    data: {
      credentialId,
      event: "NOTED",
      byUser: "sistem",
      note: `Notifikasi ${notification.event}: ${outcome === "sent" ? "terkirim" : outcome === "failed" ? "GAGAL dikirim" : "provider belum dikonfigurasi (stub jujur)"}`,
    },
  });
  return outcome;
}
