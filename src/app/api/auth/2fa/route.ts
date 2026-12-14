import { NextRequest } from "next/server";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { generateTotpSecret, verifyTotp, otpauthUri } from "@/lib/totp";
import { isSensitiveRole } from "@/lib/roles";
import { logAudit } from "@/lib/audit";

/**
 * v12.3 «AMANAH» — R-074: Autentikasi Dua Faktor (TOTP) per akun admin.
 *
 * GET  /api/auth/2fa            → status 2FA akun sendiri (+ status MFA PHASE 10).
 * POST { action: "setup" }      → buat rahasia baru + QR (belum aktif).
 * POST { action: "enable", code } → verifikasi kode → aktifkan 2FA.
 * POST { action: "disable", code } → verifikasi kode → matikan & hapus rahasia.
 * Semua bekerja pada akun yang sedang login (bukan akun orang lain).
 *
 * SMART IDENTITY PHASE 10 — MFA wajib peran sensitif (SECURITY-PLAN §6):
 *  enable   → mfaEnrolledAt dicatat + tenggat (mfaGraceUntil) dibersihkan.
 *  disable  → peran sensitif mendapat tenggang ulang 1 hari (jendela
 *             pendaftaran ulang), lalu semua aksi CMS terkunci sampai aktif.
 */
export async function GET() {
  const user = await requireAdmin();
  if (!user) return fail("Tidak diizinkan — silakan login sebagai admin.", 401);
  const required = isSensitiveRole(user.role);
  return ok({
    enabled: user.totpEnabled,
    required,
    graceUntil: required && !user.totpEnabled ? user.mfaGraceUntil : null,
  });
}

export async function POST(req: NextRequest) {
  const user = await requireAdmin();
  if (!user) return fail("Tidak diizinkan — silakan login sebagai admin.", 401);
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");

    if (action === "setup") {
      const secret = generateTotpSecret();
      await db.user.update({ where: { id: user.id }, data: { totpSecret: secret, totpEnabled: false } });
      const uri = otpauthUri(user.email, secret);
      const qr = await QRCode.toDataURL(uri, { width: 220, margin: 1 });
      return ok({ secret, uri, qr });
    }

    if (action === "enable") {
      const code = String(body.code || "");
      if (!user.totpSecret) return fail("Jalankan setup terlebih dahulu.", 400);
      if (!verifyTotp(user.totpSecret, code)) return fail("Kode salah — coba lagi dengan kode terbaru.", 401);
      await db.user.update({
        where: { id: user.id },
        data: { totpEnabled: true, mfaEnrolledAt: new Date(), mfaGraceUntil: null },
      });
      void logAudit(req, { action: "2FA_ENABLE", entity: "User", entityId: user.id, detail: `2FA diaktifkan untuk ${user.email}` });
      return ok({ enabled: true, required: isSensitiveRole(user.role) });
    }

    if (action === "disable") {
      const code = String(body.code || "");
      if (!user.totpSecret || !verifyTotp(user.totpSecret, code))
        return fail("Kode salah — 2FA tidak dimatikan.", 401);
      // PHASE 10 — peran sensitif: matikan 2FA membuka tenggang ulang 1 hari
      // (bukan bebas selamanya); peran lain langsung bersih tanpa tenggat.
      const sensitive = isSensitiveRole(user.role);
      await db.user.update({
        where: { id: user.id },
        data: {
          totpSecret: null,
          totpEnabled: false,
          mfaGraceUntil: sensitive ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null,
        },
      });
      void logAudit(req, { action: "2FA_DISABLE", entity: "User", entityId: user.id, detail: `2FA dimatikan untuk ${user.email}${sensitive ? " — tenggang pendaftaran ulang 1 hari" : ""}` });
      return ok({ enabled: false, required: sensitive });
    }

    return fail("Aksi tidak dikenal.", 400);
  } catch {
    return fail("Gagal memproses permintaan 2FA.", 500);
  }
}
