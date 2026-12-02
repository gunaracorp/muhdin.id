/**
 * GOD-MODE LAUNCHING — CARI PERUSAHAAN BERDASAR NAMA (publik).
 * GET /api/members/search?q=<nama organisasi>&limit=8
 *
 * Tujuan: saat calon anggota mendaftar di /daftar, cukup mengetik nama
 * perusahaan — seluruh 2.500+ PPIU/PIHK/KBIHU/travel registri MUHDIN
 * (termasuk Direktori Nasional 2.087 perusahaan hasil ekstraksi data
 * resmi Satu Haji/Kemenag) langsung muncul sebagai pilihan, lalu satu
 * klik mengisi otomatis nama, nomor izin, kota, provinsi, kontak.
 *
 * Pemeringkatan (berlapis, tahan salah ketik manusiawi):
 *   1) nama sama persis setelah dinormalisasi (huruf besar, tanpa
 *      prefiks PT./CV. dan tanda baca)
 *   2) nama diawali kueri
 *   3) nama mengandung kueri
 * Rate limit 60/menit/IP (autocomplete mengetik cepat — longgar tapi
 * tetap terjaga). Hanya kolom publik yang dikembalikan (setara
 * /api/members/lookup); tanpa id/internal.
 */
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, fail } from "@/lib/api-helpers";
import { rateLimit } from "@/lib/ratelimit";

const norm = (s: string) =>
  String(s || "")
    .toUpperCase()
    .replace(/\b(PT|CV|UD|YAYASAN|KOPERASI|PERSERO)\b\.?/g, "")
    .replace(/[^A-Z0-9]/g, "");

export async function GET(req: NextRequest) {
  if (!rateLimit(req, "member-search", 60, 60_000)) {
    return fail("Terlalu banyak permintaan — coba lagi sebentar lagi.", 429);
  }
  try {
    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    const limitRaw = Number(req.nextUrl.searchParams.get("limit") || "8");
    const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 8, 1), 12);
    const nq = norm(q);
    if (nq.length < 3) return ok({ found: false, results: [] });

    // Registri kecil (±2.5 rb baris) — ambil kolom publik saja, nilai di memori.
    const members = await db.member.findMany({
      select: {
        name: true, type: true, city: true, province: true,
        licenseNo: true, phone: true, email: true, status: true,
      },
      orderBy: { name: "asc" },
    });

    const scored: { m: (typeof members)[number]; rank: number }[] = [];
    for (const m of members) {
      const nm = norm(m.name);
      if (!nm) continue;
      let rank = -1;
      if (nm === nq) rank = 0;
      else if (nm.startsWith(nq)) rank = 1;
      else if (nm.includes(nq)) rank = 2;
      if (rank >= 0) scored.push({ m, rank });
    }
    scored.sort((a, b) => a.rank - b.rank || a.m.name.length - b.m.name.length || a.m.name.localeCompare(b.m.name));

    const results = scored.slice(0, limit).map(({ m }) => ({
      name: m.name, type: m.type, city: m.city, province: m.province,
      licenseNo: m.licenseNo, phone: m.phone, email: m.email, status: m.status,
    }));

    return ok({ found: results.length > 0, results });
  } catch {
    return fail("Gagal mencari registri perusahaan.", 500);
  }
}
