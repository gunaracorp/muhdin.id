/**
 * rotate-vault-key.ts — SMART IDENTITY PHASE 10 (SECURITY-PLAN §6: "rotasi
 * kunci vault"). Mengenkripsi-ulang seluruh field vault (prefix `enc:v1:` di
 * tabel JamaahDoc: docNo, fileUrl, note) dari kunci LAMA ke kunci BARU dalam
 * satu transaksi, lalu memverifikasi hasil terdekripsi dgn kunci baru.
 *
 * Pemakaian:
 *   Dry-run  : OLD_VAULT_KEY=... NEW_VAULT_KEY=... bun scripts/rotate-vault-key.ts --dry-run
 *   Eksekusi : OLD_VAULT_KEY=... NEW_VAULT_KEY=... bun scripts/rotate-vault-key.ts
 *   Tanpa OLD: OLD_VAULT_KEY diabaikan → field dianggap terenkripsi dgn kunci
 *              aktif saat ini (VAULT_KEY env atau fallback dev).
 *
 * Catatan: nilai tanpa `enc:v1:` (warisan plaintext) dilewati — seragamkan
 * dulu via scripts/encrypt-vault-migrate.ts bila perlu.
 */
import { createCipheriv, createDecipheriv, scryptSync, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const PREFIX = "enc:v1:";
const SALT = "muhdin-vault-v1";
const OLD = process.env.OLD_VAULT_KEY || process.env.VAULT_KEY || "muhdin-dev-fallback-key-ubah-di-produksi";
const NEW = process.env.NEW_VAULT_KEY || "";

const derive = (material: string) => scryptSync(material, SALT, 32);
const oldKey = derive(OLD);
if (!NEW) {
  console.error("NEW_VAULT_KEY wajib diisi (kunci baru).");
  process.exit(1);
}
const newKey = derive(NEW);

function decryptWith(stored: string, key: Buffer): string | null {
  const [, , ivB64, tagB64, ctB64] = stored.split(":");
  if (!ivB64 || !tagB64 || !ctB64) return null;
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const pt = Buffer.concat([decipher.update(Buffer.from(ctB64, "base64")), decipher.final()]);
  return pt.toString("utf8");
}

function encryptWith(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const db = new PrismaClient();
  const rows = await db.jamaahDoc.findMany();
  const fields = ["docNo", "fileUrl", "note"] as const;
  const plan: { id: string; data: Record<string, string> }[] = [];
  let fieldsOld = 0, legacyPlain = 0, empty = 0;

  for (const r of rows) {
    const data: Record<string, string> = {};
    for (const f of fields) {
      const v = r[f];
      if (!v) { empty++; continue; }
      if (!v.startsWith(PREFIX)) { legacyPlain++; continue; }
      const plain = decryptWith(v, oldKey);
      if (plain === null) {
        console.error(`✗ FATAL: ${r.id}.${f} gagal didekripsi kunci LAMA — rotasi dibatalkan.`);
        await db.$disconnect();
        process.exit(1);
      }
      data[f] = encryptWith(plain, newKey);
      fieldsOld++;
    }
    if (Object.keys(data).length) plan.push({ id: r.id, data });
  }
  console.log(`📋 Baris: ${rows.length} · field terenkripsi kunci lama: ${fieldsOld} · warisan plaintext: ${legacyPlain} · kosong: ${empty}`);
  if (!plan.length) {
    console.log("Tidak ada yang perlu dirotasi.");
    await db.$disconnect();
    return;
  }
  if (dryRun) {
    console.log(`DRY-RUN: ${plan.length} baris akan dienkripsi-ulang dgn kunci baru. Jalankan tanpa --dry-run untuk eksekusi.`);
    await db.$disconnect();
    return;
  }

  await db.$transaction(plan.map((p) => db.jamaahDoc.update({ where: { id: p.id }, data: p.data })));
  // Verifikasi: setiap nilai baru TERDEKRIPSI benar dengan kunci BARU.
  let verified = 0;
  for (const p of plan) {
    const after = await db.jamaahDoc.findUnique({ where: { id: p.id } });
    for (const f of fields) {
      const v = p.data[f];
      if (v && decryptWith(after![f] as string, newKey) !== null) verified++;
    }
  }
  console.log(`✅ Rotasi selesai: ${plan.length} baris, ${verified} field terverifikasi terdekripsi dgn KUNCI BARU.`);
  console.log("➡️  Jangan lupa: simpan kunci baru di penyimpanan aman + perbarui env VAULT_KEY di hosting, lalu hapus OLD dari env.");
  await db.$disconnect();
}

main();
