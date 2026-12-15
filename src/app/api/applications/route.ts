import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { guardAdmin, ok, fail } from "@/lib/api-helpers";
import { notifyMembershipApplication } from "@/lib/whatsapp";
import { notifyEmailApplication } from "@/lib/email"; // Task 60 — notifikasi email sekretariat
import { rateLimit } from "@/lib/ratelimit";
import { broadcastRegistration } from "@/lib/live-gateway"; // Task 53 — push realtime
import { recordFunnel } from "@/lib/funnel"; // R-093 — funnel pendaftaran
import { safeBody, ApplicationSchema } from "@/lib/validation"; // R-081
import { pesanGangguanDb } from "@/lib/db-error"; // R-fix 2026-12-15

/**
 * Task 53 — Penugasan nomor urut ATOMIK.
 *
 * SQLite menserialisasi penulis, namun transaksi Prisma (deferred) tetap
 * bisa saling menabrak pada pembacaan _max → tulis ulang nomor sama →
 * pelanggaran UNIQUE. Strategi: baca max + create dalam SATU transaksi,
 * dan bila konflik (P2002) ulangi hingga 6× — nomor tetap monoton tanpa
 * celah ganda, mirip keajaiban INSERT ... SELECT max(id)+1.
 */
async function createWithQueueNumber(data: Parameters<typeof db.membershipApplication.create>[0]["data"]) {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      return await db.$transaction(async (tx) => {
        const agg = await tx.membershipApplication.aggregate({ _max: { queueNumber: true } });
        const next = (agg._max.queueNumber ?? 0) + 1;
        return tx.membershipApplication.create({ data: { ...data, queueNumber: next } });
      });
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === "P2002") {
        lastErr = e;
        continue; // tabrakan nomor — coba lagi dengan max terbaru
      }
      throw e;
    }
  }
  throw lastErr ?? new Error("Gagal menugaskan nomor urut.");
}

// Task 18 — alfabet kode tiket: A-Z tanpa I/O + angka 2-9 (hindari salah baca).
const TICKET_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Task 18 — kode tiket unik MHD-XXXXXX (loop cek unik di DB). */
async function generateTicketCode(): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = "MHD-";
    for (let i = 0; i < 6; i++) {
      code += TICKET_CHARS[Math.floor(Math.random() * TICKET_CHARS.length)];
    }
    const exists = await db.membershipApplication.findUnique({ where: { ticketCode: code } });
    if (!exists) return code;
  }
  // Cadangan (praktis tak terpakai): turunkan dari timestamp, tetap charset-sah.
  let n = Date.now();
  let fallback = "";
  for (let i = 0; i < 6; i++) {
    fallback = TICKET_CHARS[n % TICKET_CHARS.length] + fallback;
    n = Math.floor(n / TICKET_CHARS.length);
  }
  return `MHD-${fallback}`;
}

export async function GET() {
  const denied = await guardAdmin();
  if (denied) return denied;
  try {
    const applications = await db.membershipApplication.findMany({ orderBy: { createdAt: "desc" } });
    return ok(applications);
  } catch {
    return fail("Gagal memuat pendaftaran.", 500);
  }
}

export async function POST(req: NextRequest) {
  // Task 18 — rem spam: maksimal 5 pendaftaran/menit per IP.
  if (!rateLimit(req, "applications")) {
    return fail("Terlalu banyak percobaan. Coba lagi beberapa saat.", 429);
  }
  try {
    const body = await req.json();
    // Task 33 (ROLE 08) — No. izin hanya wajib untuk jenis berizin (PPIU/PIHK/KBIHU);
    // peran individu/penyedia/teknologi/partner boleh tanpa nomor izin.
    const LICENSED_TYPES = ["PPIU", "PIHK", "KBIHU"];
    // R-081 — bentuk payload divalidasi Zod di gerbang.
    const parsed = safeBody(ApplicationSchema, body);
    if (!parsed.ok) return fail(parsed.error);
    if (LICENSED_TYPES.includes(parsed.data.type) && !parsed.data.licenseNo) {
      return fail("Kolom licenseNo wajib diisi untuk jenis PPIU/PIHK/KBIHU.");
    }
    const ticketCode = await generateTicketCode();
    const app = await createWithQueueNumber({
      orgName: parsed.data.orgName,
      type: parsed.data.type,
      contactName: parsed.data.contactName,
      email: parsed.data.email,
      phone: parsed.data.phone,
      city: parsed.data.city,
      province: parsed.data.province,
      licenseNo: parsed.data.licenseNo,
      message: parsed.data.message || null,
      pdpConsent: true,
      pdpConsentAt: new Date(),
      ticketCode, // Task 18 — kode pelacakan publik
    });
    // R-093 — funnel: pendaftaran terkirim (gagal-aman).
    recordFunnel("DAFTAR_SUBMIT", ticketCode);
    // Task 15-d/18 — notifikasi WhatsApp (fire-and-forget, gagal-aman).
    void notifyMembershipApplication({
      orgName: app.orgName,
      type: app.type,
      contactName: app.contactName,
      email: app.email,
      phone: app.phone,
      city: app.city,
      licenseNo: app.licenseNo,
      ticketCode: app.ticketCode,
      queueNumber: app.queueNumber, // Task 60 — nomor urut di pesan WA
    });
    // Task 60 — notifikasi email ke sekretariat (asosiasi.muhdin@gmail.com &
    // muhdin.indonesia@gmail.com), lengkap semua kolom formulir.
    void notifyEmailApplication({
      queueNumber: app.queueNumber,
      ticketCode: app.ticketCode,
      orgName: app.orgName,
      type: app.type,
      contactName: app.contactName,
      email: app.email,
      phone: app.phone,
      city: app.city,
      province: app.province,
      licenseNo: app.licenseNo,
      message: app.message,
      createdAt: app.createdAt,
      refId: app.id,
    });
    // Task 53 — push realtime ke semua pengunjung (gagal-aman).
    const total = await db.membershipApplication.count({ where: { status: { not: "REJECTED" } } });
    broadcastRegistration({
      n: app.queueNumber ?? 0,
      type: app.type,
      city: app.city,
      at: app.createdAt.toISOString(),
      status: app.status,
      total,
    });
    return ok(app, 201);
  } catch (e) {
    // R-fix 2026-12-15 — gangguan DB (mis. DATABASE_URL Vercel belum diset)
    // diberi pesan jujur + langkah perbaikan, bukan "gagal mengirim" buta.
    const dbMsg = pesanGangguanDb(e);
    return fail(dbMsg ?? "Gagal mengirim pendaftaran.", dbMsg ? 503 : 500);
  }
}
