/**
 * monitor.ts — SMART IDENTITY PHASE 10 (SECURITY-PLAN §6): "error monitoring
 * tanpa data sensitif".
 *
 * captureError menulis ke tabel ErrorLog (best-effort: gagal log TIDAK pernah
 * menggagalkan respons utama) dengan sanitasi ketat:
 *  - kunci sensitif (password, token, code, secret, authorization, cookie…)
 *    di-redaksi sebelum disimpan;
 *  - pesan dipotong 2KB, meta JSON maks 1KB;
 *  - path tanpa query (token QR tidak pernah masuk log).
 */
import { db } from "@/lib/db";

const REDACT_KEYS = [
  "password", "passwordlama", "passwordbaru", "newpassword", "confirm",
  "token", "totpcode", "totp", "secret", "totpsecret", "code", "pin",
  "authorization", "cookie", "session", "cardno", "kta", "nik", "passport",
  "paspor", "fileurl", "qrcode",
];

function redactValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = typeof value === "string" ? value : JSON.stringify(value);
  return (s ?? "").slice(0, 40);
}

/** Sanitasi objek meta: redaksi kunci sensitif + batas ukuran. */
function sanitizeMeta(meta: Record<string, unknown> | undefined): string | null {
  if (!meta || typeof meta !== "object") return null;
  const safe: Record<string, string> = {};
  for (const [k, v] of Object.entries(meta).slice(0, 12)) {
    if (REDACT_KEYS.includes(k.toLowerCase())) {
      safe[k] = "[REDACTED]";
    } else {
      safe[k] = redactValue(v);
    }
  }
  try {
    return JSON.stringify(safe).slice(0, 1024);
  } catch {
    return null;
  }
}

/** Pesan error yang aman disimpan: redaksi nilai token/kode di string. */
function sanitizeMessage(message: string): string {
  return message
    .replace(/([?&](?:token|code)=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(eyJ[\w-]{10,})/g, "[REDACTED]") // pola JWT/ESI
    .slice(0, 2048);
}

export function captureError(
  scope: string,
  err: unknown,
  opts?: {
    path?: string;
    userId?: string | null;
    meta?: Record<string, unknown>;
  },
) {
  try {
    const message = err instanceof Error ? err.message : String(err ?? "unknown");
    void db.errorLog
      .create({
        data: {
          scope: scope.slice(0, 80),
          message: sanitizeMessage(message || "unknown"),
          path: opts?.path ? opts.path.split("?")[0].slice(0, 300) : null,
          userId: opts?.userId ?? null,
          meta: sanitizeMeta(opts?.meta),
        },
      })
      .catch(() => undefined); // logging tidak boleh menggagalkan permintaan
  } catch {
    // dibiarkan sunyi — pemantauan tidak pernah mengganggu layanan utama
  }
}
