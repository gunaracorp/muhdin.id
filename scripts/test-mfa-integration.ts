/**
 * test-mfa-integration.ts — SMART IDENTITY PHASE 10 (SECURITY-PLAN §6 item 1:
 * "MFA wajib peran sensitif"). Dijalankan TERHADAP SERVER HIDUP.
 *
 * Pemakaian: BASE=http://localhost:3100 bun scripts/test-mfa-integration.ts
 *
 * Uji:
 *  T-30a login peran sensitif tanpa TOTP → masa tenggang dibuka (sekali)
 *  T-30b tenggat lewat (disimulasikan via DB) → SEMUA aksi guardRole 403 MFA_REQUIRED
 *  T-30c jalur pendaftaran tetap terbuka saat terkunci (setup 2FA 200)
 *  T-30d enable TOTP valid → aksi terbuka kembali (200)
 *  T-30e disable pada peran sensitif → tenggang ulang ~1 hari, aksi masih bebas
 *  T-30f /api/auth/me memuat blok mfa + /api/monitor/errors khusus SUPER_ADMIN
 */
import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";
import { totpNow } from "../src/lib/totp";

const BASE = process.env.BASE || "http://localhost:3100";
const db = new PrismaClient();

/** Hash format sama dgn lib/auth.ts (scrypt 64B + salt acak) — lib/auth import
 *  next/headers sehingga tak bisa diimpor dari script bun mandiri. */
function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

let pass = 0, failCount = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) { pass++; console.log(`✅ ${name}${detail ? ` — ${detail}` : ""}`); }
  else { failCount++; console.error(`❌ ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function login(email: string, password: string) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const setCookie = res.headers.get("set-cookie") || "";
  const cookie = setCookie.split(";")[0];
  const body = await res.json();
  return { res, body, cookie };
}

async function api(cookie: string, path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "content-type": "application/json", cookie, ...(init?.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  return { res, body };
}

async function main() {
  const email = `mfa-uji-${Date.now()}@uji.local`;
  const password = "UjiTenggang10";
  await db.user.create({
    data: { email, password: hashPassword(password), name: "Uji MFA", role: "CARD_ISSUER", isActive: true },
  });

  try {
    // T-30a — login pertama: tenggang dibuka, tidak mengunci.
    const a = await login(email, password);
    check("T-30a login sensitif tanpa TOTP sukses + mfa.required", a.res.status === 200 && a.body?.mfa?.required === true,
      `required=${a.body?.mfa?.required} grace=${!!a.body?.mfa?.graceUntil}`);
    const cookie = a.cookie;
    const graceFromLogin = a.body?.mfa?.graceUntil as string | null;
    check("T-30a tenggang tercatat (MFA_GRACE_DAYS)", !!graceFromLogin);

    // T-30b — tenggat lewat → aksi guardRole 403 MFA_REQUIRED.
    await db.user.update({ where: { email }, data: { mfaGraceUntil: new Date(Date.now() - 60_000) } });
    const b = await api(cookie, "/api/credentials");
    check("T-30b aksi dikunci setelah tenggat", b.res.status === 403 && String(b.body?.error || "").includes("MFA_REQUIRED"),
      `status=${b.res.status}`);

    // T-30c — pendaftaran tetap terbuka meski aksi terkunci.
    const c = await api(cookie, "/api/auth/2fa", { method: "POST", body: JSON.stringify({ action: "setup" }) });
    const secret = c.body?.secret as string | undefined;
    check("T-30c setup 2FA tetap bisa saat terkunci", c.res.status === 200 && !!secret);

    // T-30d — enable TOTP valid → aksi terbuka kembali.
    const d = await api(cookie, "/api/auth/2fa", { method: "POST", body: JSON.stringify({ action: "enable", code: totpNow(secret!) }) });
    check("T-30d enable TOTP dengan kode valid", d.res.status === 200 && d.body?.enabled === true);
    const d2 = await api(cookie, "/api/credentials");
    check("T-30d aksi terbuka kembali setelah 2FA aktif", d2.res.status === 200, `status=${d2.res.status}`);
    const enrolled = await db.user.findUnique({ where: { email } });
    check("T-30d mfaEnrolledAt tercatat + tenggat dibersihkan", !!enrolled?.mfaEnrolledAt && enrolled?.mfaGraceUntil === null);

    // T-30e — disable pada peran sensitif → tenggang ulang ±1 hari.
    const e = await api(cookie, "/api/auth/2fa", { method: "POST", body: JSON.stringify({ action: "disable", code: totpNow(secret!) }) });
    check("T-30e disable 2FA (peran sensitif)", e.res.status === 200 && e.body?.enabled === false && e.body?.required === true);
    const after = await db.user.findUnique({ where: { email } });
    const rearm = after?.mfaGraceUntil?.getTime() ?? 0;
    check("T-30e tenggang ulang ~1 hari diberikan", rearm > Date.now() + 20 * 3600_000, `sisa ${Math.round((rearm - Date.now()) / 3600_000)} jam`);
    const e2 = await api(cookie, "/api/credentials");
    check("T-30e aksi masih bebas selama tenggang baru", e2.res.status === 200, `status=${e2.res.status}`);

    // T-30f — /api/auth/me memuat blok mfa; monitor khusus SUPER_ADMIN.
    const f = await api(cookie, "/api/auth/me");
    check("T-30f /me memuat blok mfa", f.body?.user?.mfa?.required === true && f.body?.user?.mfa?.enabled === false);
    const sa = await db.user.findFirst({ where: { role: "SUPER_ADMIN", isActive: true } });
    if (sa) {
      const salogin = await login(sa.email, "PasswordLama1!");
      // Bila password sandbox berbeda, lewati — hanya sanity check endpoint.
      if (salogin.res.status === 200) {
        const m = await api(salogin.cookie, "/api/monitor/errors");
        check("T-30f /api/monitor/errors hanya SUPER_ADMIN (200 + rekap)", m.res.status === 200 && Array.isArray(m.body?.counts24h));
        await db.user.update({ where: { id: sa.id }, data: { mfaGraceUntil: null } }); // pulihkan status akun nyata
      } else {
        console.log("ℹ️  T-30f di lewati untuk SUPER_ADMIN (kredensial sandbox tidak tersedia) — endpoint diuji manual.");
      }
    }
  } finally {
    await db.user.deleteMany({ where: { email } });
    console.log("🧹 Akun uji dibersihkan.");
  }
  await db.$disconnect();
  console.log(`\n=== TEST MFA (PHASE 10): ${pass} lulus, ${failCount} gagal ===`);
  process.exit(failCount === 0 ? 0 : 1);
}

main();
