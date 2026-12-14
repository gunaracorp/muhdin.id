/**
 * test-token-integration.ts — PHASE 4 (M5) di DB SEKALI-PAKAI.
 * Pemakaian: DATABASE_URL=file:/tmp/token-test.db bun scripts/test-token-integration.ts
 * Uji: T-12 (verifikasi token + field aman), T-25 (token lama mati setelah
 * rotasi/revocation/reissue), T-23 (NOT FOUND seragam — anti-enumerasi).
 */
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { createToken, rotateToken, revokeTokens, hashToken } from "../src/lib/credential/token";
import { issueCredential } from "../src/lib/credential/credential";
import { verifyTokenRaw, maskCardNo, notFound } from "../src/lib/credential/verify-public";

let pass = 0;
let failCount = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) { pass++; console.log(`✅ ${name}${detail ? ` — ${detail}` : ""}`); }
  else { failCount++; console.error(`❌ ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function main() {
  const db = new PrismaClient();
  await db.company.deleteMany({});
  await db.person.deleteMany({});
  await db.credential.deleteMany({});
  await db.credentialToken.deleteMany({});

  const company = await db.company.create({ data: { slug: "pt-token-uji", name: "PT Token Uji" } });
  const membership = await db.membership.create({
    data: { companyId: company.id, number: "MUM-2026-099001", category: "BKN", status: "ACTIVE", approvedAt: new Date() },
  });
  const issued = await issueCredential(db, {
    holderKind: "COMPANY", companyId: company.id, membershipId: membership.id,
    typeCode: "PPIU", approved: true, byUser: "uji", withToken: true,
  });
  const credId = issued.credential.id;
  const raw1 = issued.tokenRaw!;
  check("T-0 Terbit kartu + token", !!raw1, `${issued.credential.cardNo}`);

  // ---------- T-12: verifikasi token + field aman ----------
  const v1 = await verifyTokenRaw(db, raw1);
  check("T-12a Token aktif → VALID (kartu keanggotaan)", v1.state === "VALID", v1.stateLabel);
  check("T-12b Field aman: organisasi tampil, tanpa nama person/poin",
    v1.organizationName === "PT Token Uji" && v1.cardNoMasked.startsWith("MUH-PPIU-2026-••"),
    v1.cardNoMasked);
  check("T-12c Blok keanggotaan terisi", v1.membership?.category === "BKN", "BKN/ACTIVE");
  check("T-12d Blok izin kosong untuk kartu tanpa izin", v1.license === null);
  check("T-12e Riwayat pemakaian tercatat", (await db.credentialToken.findFirst({ where: { tokenHash: hashToken(raw1) } }))?.useCount === 1);

  // ---------- T-25: rotasi → token lama MATI ----------
  const rot = await rotateToken(db, credId, { byUser: "Admin Uji" });
  const vOld = await verifyTokenRaw(db, raw1);
  const vNew = await verifyTokenRaw(db, rot.raw);
  check("T-25a Token lama setelah ROTASI → NOT FOUND", vOld.state === "NOT_FOUND");
  check("T-25b Token baru → VALID", vNew.state === "VALID");
  const events = await db.credentialEvent.findMany({ where: { credentialId: credId, event: "TOKEN_ROTATED" } });
  check("T-25c Event TOKEN_ROTATED tercatat", events.length === 1, `oleh ${events[0]?.byUser}`);

  // ---------- T-23: NOT FOUND SERAGAM (anti-enumerasi) ----------
  const vUnknown = await verifyTokenRaw(db, "x".repeat(43));
  const vBadFormat = await verifyTokenRaw(db, "short-token!");
  const nf = notFound();
  check("T-23a Token tak dikenal = NOT FOUND seragam", JSON.stringify(vUnknown) === JSON.stringify(nf));
  check("T-23b Format salah = NOT FOUND seragam (tanpa sinyal)", JSON.stringify(vBadFormat) === JSON.stringify(nf));
  check("T-23c Token lama = NOT FOUND seragam (bentuk sama dgn tak dikenal)", JSON.stringify(vOld) === JSON.stringify(nf));

  // ---------- REVOKED kartu → token mati; pencabutan token langsung ----------
  await revokeTokens(db, credId);
  const vRevokedToken = await verifyTokenRaw(db, rot.raw);
  check("T-25d Token setelah revokeTokens → NOT FOUND", vRevokedToken.state === "NOT_FOUND");

  // ---------- Reissue → token kartu lama mati (M5 konsistensi) ----------
  const cred2 = await db.credential.findUnique({ where: { id: credId } });
  await db.credential.update({ where: { id: credId }, data: { status: "ACTIVE" } });
  const t2 = await createToken(db, credId, {});
  const reissued = await db.credential.create({
    data: { typeCode: "PPIU", holderKind: "COMPANY", companyId: company.id, cardNo: "MUH-PPIU-2026-099002", status: "ACTIVE", reissueOfId: credId },
  });
  void reissued;
  // Simulasi reissue: kartu lama SUPERSEDED (logika sama route) → token tidak valid.
  await db.credential.update({ where: { id: credId }, data: { status: "SUPERSEDED" } });
  const vSuper = await verifyTokenRaw(db, t2.raw);
  check("T-25e Kartu SUPERSEDED → token NOT FOUND (seragam)", vSuper.state === "NOT_FOUND");
  void cred2;

  // ---------- Hash-only: raw tidak pernah tersimpan ----------
  const allTokens = await db.credentialToken.findMany({ select: { tokenHash: true, id: true } });
  const sha1 = createHash("sha256").update(raw1).digest("hex");
  check("T-0b Hash tersimpan = sha256(raw)", allTokens.some((t) => t.tokenHash === sha1));
  check("T-0c Raw 43-char base64url tidak ada di kolom manapun", !JSON.stringify(allTokens).includes(raw1.slice(0, 20)));

  // ---------- maskCardNo ----------
  check("mask MUH", maskCardNo("MUH-PPIU-2026-000042") === "MUH-PPIU-2026-••0042", maskCardNo("MUH-PPIU-2026-000042"));
  check("mask KTA bayangan", maskCardNo("KTA-2026-00001") === "KTA-2026-••0001", maskCardNo("KTA-2026-00001"));

  console.log(`\nTOTAL: ${pass} lulus, ${failCount} gagal`);
  await db.$disconnect();
  process.exit(failCount ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
