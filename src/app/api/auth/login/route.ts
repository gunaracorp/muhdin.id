import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { verifyPassword, createSession } from "@/lib/auth";
import { ok, fail } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/ratelimit";
import { lockState, recordFail, clearFails } from "@/lib/password-lockout";
import { verifyTotp } from "@/lib/totp";
import { isSensitiveRole, mfaBlocked, mfaGraceDays } from "@/lib/roles";
import { logAudit } from "@/lib/audit";
import { captureError } from "@/lib/monitor";
import { pesanGangguanDb } from "@/lib/db-error"; // R-fix 2026-12-15

/**
 * POST /api/auth/login — v12.3 «AMANAH»:
 *  1. Rate-limit per-IP (10/menit) — lapis 1.
 *  2. Lockout brute-force per-Email (5 gagal/15 menit → kunci 15 menit) — lapis 2.
 *  3. Verifikasi password + akun aktif.
 *  4. 2FA TOTP (RFC 6238) bila aktif: tanpa kode → { needTotp } (tanpa sesi),
 *     kode salah dihitung sebagai kegagalan lockout.
 */
export async function POST(req: NextRequest) {
  if (!rateLimit(req, "login", 10, 60_000)) {
    return fail("Terlalu banyak percobaan dari jaringan Anda. Tunggu sebentar.", 429);
  }
  try {
    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const totpCode = String(body.totpCode || "").trim();
    if (!email || !password) return fail("Email dan password wajib diisi.");

    const lock = lockState(email);
    if (lock.locked) {
      return fail(
        `Akun terkunci sementara karena terlalu banyak percobaan gagal. Coba lagi dalam ${lock.minutes} menit.`,
        423,
      );
    }

    const user = await db.user.findUnique({ where: { email } });
    if (!user || !verifyPassword(password, user.password)) {
      const justLocked = recordFail(email);
      if (justLocked) void logAudit(req, { action: "LOGIN_LOCKOUT", entity: "User", entityId: email, detail: "5 kegagalan berturut — akun dikunci 15 menit" });
      return fail("Email atau password salah.", 401);
    }
    // Multi-admin (Task 15-c): akun nonaktif ditolak.
    if (!user.isActive) {
      return fail("Akun Anda dinonaktifkan. Hubungi Super Admin.", 403);
    }
    // v12.3 — 2FA TOTP: tantangan tanpa membuat sesi.
    if (user.totpEnabled && user.totpSecret) {
      if (!totpCode) return ok({ needTotp: true });
      if (!verifyTotp(user.totpSecret, totpCode)) {
        const justLocked = recordFail(email);
        if (justLocked) void logAudit(req, { action: "LOGIN_LOCKOUT", entity: "User", entityId: email, detail: "Kode 2FA salah berulang — akun dikunci 15 menit" });
        return fail("Kode autentikasi (2FA) salah atau kedaluwarsa.", 401);
      }
    }
    clearFails(email);
    // SMART IDENTITY PHASE 10 — MFA wajib peran sensitif: login pertama tanpa
    // TOTP membuka masa tenggang pendaftaran (tidak pernah diputar ulang agar
    // tenggang tak bisa di-reset dengan logout/login). Tenggat lewat → login
    // tetap dibuka (untuk mendaftarkan 2FA), tetapi semua aksi CMS dikunci.
    const mfaRequired = isSensitiveRole(user.role);
    let mfaGraceUntil: Date | null = user.mfaGraceUntil ?? null;
    if (mfaRequired && !user.totpEnabled && !mfaGraceUntil) {
      mfaGraceUntil = new Date(Date.now() + mfaGraceDays() * 24 * 60 * 60 * 1000);
      await db.user
        .update({ where: { id: user.id }, data: { mfaGraceUntil } })
        .catch(() => {});
    }
    const mfa = {
      required: mfaRequired,
      enabled: user.totpEnabled,
      graceUntil: mfaRequired && !user.totpEnabled ? mfaGraceUntil : null,
      locked: mfaBlocked(user),
    };
    // R-077 — rekam perangkat & IP pada sesi baru (device management).
    const fwd = req.headers.get("x-forwarded-for") || "";
    await createSession(user.id, {
      userAgent: req.headers.get("user-agent"),
      ip: (fwd.split(",")[0] || "").trim() || req.headers.get("x-real-ip") || null,
    });
    await db.user
      .update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
      .catch(() => {});
    return ok({ user: { id: user.id, email: user.email, name: user.name, role: user.role, isActive: user.isActive }, mfa });
  } catch (e) {
    captureError("auth.login", e, { path: req.url });
    // R-fix 2026-12-15 — gangguan DB diberi pesan jujur + langkah perbaikan
    // (gejala owner: selalu "Terjadi kesalahan pada server." padahal akar
    // masalahnya DATABASE_URL Vercel belum diset / tidak valid).
    const dbMsg = pesanGangguanDb(e);
    return fail(dbMsg ?? "Terjadi kesalahan pada server.", dbMsg ? 503 : 500);
  }
}
