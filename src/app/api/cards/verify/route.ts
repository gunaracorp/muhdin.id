import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/ratelimit";

/**
 * v11 — Verifikasi publik KTA Digital (target QR kartu).
 * GET /api/cards/verify?no=KTA-2026-00001
 * Field privasi keras: hanya status kartu + identitas publik member.
 *
 * SMART IDENTITY PHASE 2 (M4 §4) — kompatibilitas diperluas SECARA ADITIF:
 *  - Jalur KTA-… lama TIDAK berubah (T-12a: kartu lama tetap terverifikasi).
 *  - Nomor baru MUH-<TYPE>-YYYY-###### diverifikasi dari tabel Credential
 *    (respons bentuk SAMA; kartu tidak menyatakan izin — Keanggotaan ≠ Izin).
 */
export async function GET(req: NextRequest) {
  if (!rateLimit(req, "cards-verify", 30, 60_000)) {
    return fail("Terlalu banyak percobaan. Coba lagi beberapa saat.", 429);
  }
  try {
    const no = new URL(req.url).searchParams.get("no") || "";
    const cardNo = no.trim().toUpperCase();
    if (!/^(KTA-\d{4}-\d{5}|MUH-[A-Z_]+-\d{4}-\d{6})$/.test(cardNo)) {
      return fail("Format nomor kartu tidak valid.", 400);
    }

    const card = await db.memberCard.findUnique({
      where: { cardNo },
      include: {
        member: {
          select: {
            name: true, type: true, city: true, province: true,
            licenseNo: true, status: true, memberSince: true,
          },
        },
      },
    });

    // ---- Jalur baru: nomor MUH-… dari tabel Credential (bukan MemberCard) ----
    if (!card && cardNo.startsWith("MUH-")) {
      const cred = await db.credential.findUnique({
        where: { cardNo },
        include: {
          company: { select: { name: true, city: true, province: true, status: true, createdAt: true } },
          person: { select: { fullName: true, status: true } },
          membership: { select: { category: true } },
        },
      });
      if (!cred) return fail("Kartu tidak ditemukan / tidak terdaftar.", 404);
      return ok({
        cardNo: cred.cardNo,
        tier: cred.membership?.category ?? cred.typeCode,
        status: cred.status,
        issuedAt: cred.issuedAt,
        member: {
          name: cred.company?.name ?? cred.person?.fullName ?? "-",
          type: cred.typeCode,
          city: cred.company?.city ?? "",
          province: cred.company?.province ?? "",
          licenseNo: "", // kartu keanggotaan tidak menyatakan izin (Keanggotaan ≠ Izin)
          status: cred.company?.status ?? cred.person?.status ?? cred.status,
          memberSince: cred.company?.createdAt ?? cred.issuedAt,
        },
      });
    }

    if (!card) return fail("Kartu tidak ditemukan / tidak terdaftar.", 404);

    // Catat verifikasi (agar audit keaslian kartu terpantau).
    await db.memberCard.update({
      where: { id: card.id },
      data: { verificationCount: { increment: 1 }, lastVerifiedAt: new Date() },
    });

    return ok({
      cardNo: card.cardNo,
      tier: card.tier,
      status: card.status,
      issuedAt: card.issuedAt,
      member: card.member,
    });
  } catch {
    return fail("Gagal memverifikasi kartu.", 500);
  }
}
