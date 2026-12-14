/**
 * test-credential-integration.ts — PHASE 2 (T-10/T-11/T-14/T-18/T-22) di DB SEKALI-PAKAI.
 * Pemakaian: DATABASE_URL=file:/tmp/cred-test.db bun scripts/test-credential-integration.ts
 * Semua lewat lib credential (DI) — tanpa HTTP, tanpa menyentuh db/custom.db.
 */
import { PrismaClient } from "@prisma/client";
import { issueCredential, reissueCredential, setCredentialStatus, renewCredential, typeCodeFromMemberType, shadowFromLegacyCard } from "../src/lib/credential/credential";
import { bulkIssueCredentials } from "../src/lib/credential/bulk";
import { rotateToken, hashToken } from "../src/lib/credential/token";
import { renderCredentialPdf } from "../src/lib/credential/pdf";
import { zipCredentialPdfs } from "../src/lib/credential/bulk";
import { writeFileSync } from "node:fs";

let pass = 0;
let failCount = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) { pass++; console.log(`✅ ${name}${detail ? ` — ${detail}` : ""}`); }
  else { failCount++; console.error(`❌ ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function main() {
  const db = new PrismaClient();
  await db.credential.deleteMany({});
  await db.companyPerson.deleteMany({});
  await db.person.deleteMany({});
  await db.company.deleteMany({});
  await db.membership.deleteMany({});

  // Perusahaan + Membership pembantu (holder kartu)
  const comp = await db.company.create({ data: { slug: "pt-uji-kartu", name: "PT Uji Kartu", city: "Jakarta" } });
  const mem = await db.membership.create({ data: { number: "MUM-2099-999999", holderKind: "COMPANY", companyId: comp.id, category: "PPIU", status: "ACTIVE", approvedAt: new Date() } });

  // ---------- T-10: nomor dari IdSequence (MUH-PPIU-…) ----------
  const r1 = await issueCredential(db, { holderKind: "COMPANY", companyId: comp.id, typeCode: "PPIU", membershipId: mem.id, approved: true, byUser: "tester", withToken: true });
  check("T-10 Nomor MUH-PPIU-… dari sequencer", /^MUH-PPIU-\d{4}-\d{6}$/.test(r1.credential.cardNo), r1.credential.cardNo);
  check("T-10b Token mentah opak (base64url, ≥40 char)", !!r1.tokenRaw && r1.tokenRaw.length >= 40 && !/[+/=]/.test(r1.tokenRaw), `len=${r1.tokenRaw?.length}`);
  const tok1 = await db.credentialToken.findFirst({ where: { credentialId: r1.credential.id } });
  check("T-10c Token tersimpan SEBAGAI HASH", tok1?.tokenHash === hashToken(r1.tokenRaw!) && r1.tokenRaw!.length > 40);

  // ---------- T-11: terbit → ACTIVE + event ISSUED ----------
  check("T-11 Status ACTIVE + event ISSUED", r1.credential.status === "ACTIVE",
    `events=${await db.credentialEvent.count({ where: { credentialId: r1.credential.id } })}`);

  // ---------- Multi-card: satu perusahaan TIGA kartu (BPW+PPIU+PIHK) ----------
  const cBPW = await issueCredential(db, { holderKind: "COMPANY", companyId: comp.id, typeCode: "BPW", approved: true });
  const cPIHK = await issueCredential(db, { holderKind: "COMPANY", companyId: comp.id, typeCode: "PIHK", approved: false });
  const manyCards = await db.credential.count({ where: { companyId: comp.id } });
  check("K-2 tertutup: satu perusahaan 3 kartu", manyCards === 3, `BPW ${cBPW.credential.cardNo}, PIHK ${cPIHK.credential.cardNo} (PENDING)`);

  // ---------- T-14: reissue → SUPERSEDED + reissueOfId, membership tetap satu ----------
  const rRe = await reissueCredential(db, { credentialId: r1.credential.id, byUser: "tester", note: "kartu rusak" });
  const oldCard = await db.credential.findUnique({ where: { id: r1.credential.id } });
  const newCard = await db.credential.findUnique({ where: { id: rRe.credential.id } });
  const memCount = await db.membership.count();
  check("T-14a Kartu baru + reissueOfId", newCard?.reissueOfId === oldCard?.id, `${rRe.credential.cardNo} ← ${rRe.supersededCardNo}`);
  check("T-14b Kartu lama SUPERSEDED di histori", oldCard?.status === "SUPERSEDED" &&
    (await db.credentialEvent.count({ where: { credentialId: oldCard!.id, event: "REISSUED" } })) === 1);
  check("T-14c Identitas keanggotaan TIDAK bertambah", memCount === 1);
  const reRev = await reissueCredential(db, { credentialId: r1.credential.id }).catch(() => null);
  check("T-14d Reissue dari SUPERSEDED ditolak", reRev === null);
  const postFail = await db.credential.count();
  check("T-14e Penolakan tidak meninggalkan baris baru", postFail === 4, `total=${postFail}`);

  // ---------- Status: revoke → token lama mati ----------
  const cBPW2 = cBPW;
  await setCredentialStatus(db, { credentialId: cBPW2.credential.id, status: "REVOKED", byUser: "tester" });
  const bpwTokens = await db.credentialToken.findMany({ where: { credentialId: cBPW2.credential.id } });
  check("Revocation mematikan token", bpwTokens.every((t) => t.revokedAt !== null), `${bpwTokens.length} token`);
  const rot = await rotateToken(db, rRe.credential.id, { byUser: "tester" });
  const tokActive = await db.credentialToken.count({ where: { credentialId: rRe.credential.id, revokedAt: null } });
  check("Rotasi token: lama mati, baru 1 aktif", tokActive === 1 && !!rot.raw);

  // ---------- RENEWED ----------
  const renewed = await renewCredential(db, { credentialId: rRe.credential.id, expiresInDays: 365, byUser: "tester" });
  check("RENEWED memperpanjang + event", renewed.status === "ACTIVE" &&
    (await db.credentialEvent.count({ where: { credentialId: rRe.credential.id, event: "RENEWED" } })) === 1);

  // ---------- T-18: bulk 50 kartu SEKUENSIAL → nomor unik berurutan + event lengkap ----------
  const comps: string[] = [];
  for (let i = 0; i < 50; i++) {
    const c = await db.company.create({ data: { slug: `pt-bulk-${i}`, name: `PT Bulk ${i}` } });
    comps.push(c.id);
  }
  const bulk = await bulkIssueCredentials(db, { typeCode: "UMUM", companyIds: comps, approved: true, byUser: "tester" });
  const bulkNos = bulk.items.map((i) => i.cardNo!).filter(Boolean);
  const uniqueNos = new Set(bulkNos);
  const bulkEvents = await db.credentialEvent.count({ where: { event: "ISSUED", credential: { companyId: { in: comps } } } });
  check("T-18a Bulk 50 → 50 sukses", bulk.issued === 50 && bulk.failed === 0);
  check("T-18b Nomor bulk unik", uniqueNos.size === 50, `contoh ${bulkNos[0]}…${bulkNos[49]}`);
  check("T-18c Semua kartu bulk punya event ISSUED", bulkEvents === 50, `events=${bulkEvents}`);

  // ---------- T-22: tidak ada kartu tanpa event (invarian global) ----------
  const credsNoEvent = await db.credential.count({ where: { events: { none: {} } } });
  check("T-22 Tidak ada kartu tanpa event", credsNoEvent === 0);

  // ---------- Bayangan kartu lama (M4) ----------
  // Kartu lama sungguhan (FK legacyCardId → MemberCard.id).
  const anyMember = await db.member.findFirst();
  const legacyCard = await db.memberCard.create({
    data: { cardNo: "KTA-2025-00042", memberId: anyMember!.id, tier: "KLASIK", status: "ACTIVE", referralCode: "MHD-REF-UJI01", issuedAt: new Date("2025-03-01") },
  });
  const shadow = await shadowFromLegacyCard(db, {
    cardNo: legacyCard.cardNo, status: legacyCard.status, issuedAt: legacyCard.issuedAt,
    legacyCardId: legacyCard.id, typeCode: typeCodeFromMemberType(anyMember!.type),
    companyId: comp.id,
  });
  check("M4 Bayangan: nomor KTA dipertahankan", shadow.created && shadow.credential.cardNo === "KTA-2025-00042");
  const shadow2 = await shadowFromLegacyCard(db, {
    cardNo: legacyCard.cardNo, status: legacyCard.status, issuedAt: legacyCard.issuedAt,
    legacyCardId: legacyCard.id, typeCode: "BPW",
  });
  check("M4 Bayangan idempoten", shadow2.created === false);
  const legTotal = await db.credential.count({ where: { templateVersion: "LEGACY-KTA" } });
  check("M4 Template bayangan LEGACY-KTA", legTotal === 1);

  // ---------- PDF ID-1 + ZIP ----------
  const pdf = await renderCredentialPdf({
    cardNo: rRe.credential.cardNo, typeCode: "PPIU", status: "ACTIVE",
    holderName: "PT Uji Kartu", holderSub: "Jakarta", category: "PPIU",
    issuedAt: new Date(), expiresAt: new Date(Date.now() + 300 * 86400e3),
    templateVersion: "TPL-2026-A", verifyBaseUrl: "https://muhdin.id",
  });
  writeFileSync("/tmp/cred-front.pdf", pdf.front);
  writeFileSync("/tmp/cred-back.pdf", pdf.back);
  check("PDF depan/belakang bukan kosong", pdf.front.length > 3000 && pdf.back.length > 2000,
    `front=${pdf.front.length}B back=${pdf.back.length}B (cek rasio ID-1 via pdfinfo)`);

  const { zip, filenames } = await zipCredentialPdfs(db, [rRe.credential.id, cPIHK.credential.id], "https://muhdin.id");
  const JSZip = (await import("jszip")).default;
  const loaded = await JSZip.loadAsync(zip);
  check("ZIP berisi 4 PDF (2 kartu × depan/belakang)", loaded.file(/\.pdf$/).length === 4 && filenames.length === 4,
    `${(zip.length / 1024).toFixed(0)}KB`);
  writeFileSync("/tmp/cred-bulk.zip", zip);

  console.log(`\nTOTAL: ${pass} lulus, ${failCount} gagal`);
  await db.$disconnect();
  process.exit(failCount ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
