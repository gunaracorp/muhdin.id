import { getSessionUser } from "@/lib/auth";
import { ok } from "@/lib/api-helpers";
import { isSensitiveRole, mfaBlocked } from "@/lib/roles";

/**
 * GET /api/auth/me — identitas sesi + status MFA (SMART IDENTITY PHASE 10).
 * Banner CMS memakai blok `mfa` untuk memaksa pendaftaran 2FA peran sensitif.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return ok({ user: null });
  const required = isSensitiveRole(user.role);
  return ok({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isActive: user.isActive,
      mfa: {
        required,
        enabled: user.totpEnabled,
        graceUntil: required && !user.totpEnabled ? user.mfaGraceUntil : null,
        locked: mfaBlocked(user),
      },
    },
  });
}
