/**
 * SMART IDENTITY PHASE 8 — Benefit & Business Network (ROADMAP fase 8).
 * Integrasi mesin benefit/merchant existing (PointLedger + awardPoints + tier,
 * Benefit + BenefitRedemption, MerchantPartner + MerchantRedemption, Academy
 * + Certificate) dengan identitas baru Credential — TANPA tabel baru.
 *
 * GUARDRAIL ROADMAP fase 8:
 *  • "ledger tetap audit-friendly"  → semua pergerakan poin tetap lewat
 *    PointLedger (delta, reason, note, balanceAfter) yang append-only; lib ini
 *    hanya MEMBACA dan MENGALIHKAN — tidak pernah menulis ledger langsung.
 *  • "poin ≠ izin"                  → poin/tier kartu TIDAK pernah mengubah
 *    status Credential, verifyStatus lisensi, atau RBAC; dan status izin tidak
 *    pernah mengubah poin. Tautan ke kartu poin bersifat read-only resolve:
 *    tidak ada pembuatan kartu otomatis dari izin.
 */

import type { PrismaClient } from "@prisma/client";

export interface LoyaltyLink {
  linked: boolean;
  credential: {
    id: string;
    cardNo: string;
    typeCode: string;
    holderKind: string;
    status: string;
    holderName: string;
  } | null;
  card: {
    id: string;
    cardNo: string;
    tier: string;
    points: number;
    status: string;
    memberName: string;
  } | null;
  reason?: string;
}

/**
 * Resolve titik poin (MemberCard) dari nomor Credential — TIGA jalur taut:
 *  1) legacyCardId (adapter kartu lama KTA pada Credential);
 *  2) holder PERSON → email person → member (email) → kartu KTA;
 *  3) selain itu → belum ditaut (linked:false) — TIDAK dibuat otomatis.
 * Read-only: tidak pernah menulis/mengubah status apa pun (poin ≠ izin).
 */
export async function resolveLoyaltyByCredential(db: PrismaClient, rawNo: string): Promise<LoyaltyLink | null> {
  const no = rawNo.trim().toUpperCase();
  const credential = await db.credential.findUnique({
    where: { cardNo: no },
    include: { company: { select: { name: true } }, person: { select: { fullName: true, email: true } } },
  });
  if (!credential) return null;

  const base = {
    linked: false,
    credential: {
      id: credential.id,
      cardNo: credential.cardNo,
      typeCode: credential.typeCode,
      holderKind: credential.holderKind,
      status: credential.status,
      holderName: credential.company?.name ?? credential.person?.fullName ?? "-",
    },
    card: null,
  } satisfies LoyaltyLink;

  // Jalur 1 — adapter kartu lama.
  if (credential.legacyCardId) {
    const card = await db.memberCard.findUnique({
      where: { id: credential.legacyCardId },
      include: { member: { select: { name: true } } },
    });
    if (card) return { ...base, linked: true, card: cardView(card.cardNo, card.tier, card.points, card.status, card.member.name) };
  }

  // Jalur 2 — holder person dengan email member yang cocok.
  const email = credential.person?.email?.trim();
  if (email) {
    const member =
      (await db.member.findFirst({ where: { email }, include: { card: true } })) ??
      (email.toLowerCase() !== email
        ? await db.member.findFirst({ where: { email: email.toLowerCase() }, include: { card: true } })
        : null);
    if (member?.card) {
      return {
        ...base,
        linked: true,
        card: cardView(member.card.cardNo, member.card.tier, member.card.points, member.card.status, member.name),
      };
    }
    return { ...base, reason: "Email holder belum terdaftar sebagai member KTA — poin belum ditaut (tidak dibuat otomatis)." };
  }

  return { ...base, reason: "Credential ini belum memiliki jalur taut ke kartu poin (kartu lama / email person)." };
}

function cardView(cardNo: string, tier: string, points: number, status: string, memberName: string) {
  return { id: cardNo, cardNo, tier, points, status, memberName };
}

export type CertVerdict = "VALID_MANIFEST" | "ANOMALI";

export interface CertCrossCheck {
  enrollmentFound: boolean;
  enrollmentStatus: string | null;
  enrollmentScore: number | null;
  scorePass: boolean | null; // skor enrollment ≥ passScore kursus
  scoreMatch: boolean | null; // skor sertifikat == skor enrollment
  verdict: CertVerdict;
  note: string;
}

/** Verifikasi silang Academy↔Certificate: sertifikat harus punya jejak
 *  enrollment COMPLETED dengan skor ≥ passScore dan skor yang konsisten. */
export async function crossCheckCertificate(db: PrismaClient, certId: string, certScore: number, courseSlug: string): Promise<CertCrossCheck> {
  const enrollment = await db.academyEnrollment.findFirst({
    where: { certificateId: certId },
    orderBy: { completedAt: "desc" },
  });
  const course = await db.academyCourse.findUnique({ where: { slug: courseSlug }, select: { passScore: true } });
  if (!enrollment) {
    return {
      enrollmentFound: false, enrollmentStatus: null, enrollmentScore: null, scorePass: null, scoreMatch: null,
      verdict: "ANOMALI",
      note: "Tidak ada jejak AcademyEnrollment yang menerbitkan sertifikat ini — indikasi sertifikat tidak sah / rusak data.",
    };
  }
  const scorePass = course ? enrollment.score !== null && enrollment.score >= course.passScore : null;
  const scoreMatch = enrollment.score !== null && enrollment.score === certScore;
  const okStatus = enrollment.status === "COMPLETED";
  const valid = okStatus && scorePass !== false && scoreMatch !== false;
  return {
    enrollmentFound: true,
    enrollmentStatus: enrollment.status,
    enrollmentScore: enrollment.score,
    scorePass,
    scoreMatch,
    verdict: valid ? "VALID_MANIFEST" : "ANOMALI",
    note: valid
      ? `Jejak Academy cocok: enrollment COMPLETED (skor ${enrollment.score} ≥ pass).`
      : `Jejak Academy tidak konsisten: enrollment ${enrollment.status}${enrollment.score !== null ? `, skor ${enrollment.score}` : ""}${scoreMatch === false ? ", skor sertifikat ≠ skor enrollment" : ""}${scorePass === false ? ", skor di bawah ambang lulus" : ""} — perlu peninjauan sekretariat.`,
  };
}

export interface IntegrityFinding {
  code: string;
  holderName: string;
  courseSlug: string;
  issuedAt: Date;
  issue: "TANPA_ENROLLMENT" | "BELUM_SELESAI" | "SKOR_DI_BAWAH_AMBANG" | "SKOR_TIDAK_KONSISTEN";
  detail: string;
}

/** Pindai integritas seluruh sertifikat vs jejak Academy (admin). */
export async function scanCertificateIntegrity(db: PrismaClient): Promise<{ total: number; anomalies: IntegrityFinding[] }> {
  const certs = await db.certificate.findMany({ orderBy: { issuedAt: "desc" }, include: { enrollment: true } });
  const courses = await db.academyCourse.findMany({ select: { slug: true, passScore: true } });
  const passBy = new Map(courses.map((c) => [c.slug, c.passScore]));
  const anomalies: IntegrityFinding[] = [];
  for (const c of certs) {
    const e = c.enrollment;
    if (!e) {
      anomalies.push({ code: c.code, holderName: c.holderName, courseSlug: c.courseSlug, issuedAt: c.issuedAt, issue: "TANPA_ENROLLMENT", detail: "Tidak ada AcademyEnrollment yang menunjuk sertifikat ini." });
      continue;
    }
    const pass = passBy.get(c.courseSlug);
    if (e.status !== "COMPLETED") {
      anomalies.push({ code: c.code, holderName: c.holderName, courseSlug: c.courseSlug, issuedAt: c.issuedAt, issue: "BELUM_SELESAI", detail: `Enrollment berstatus ${e.status} — bukan COMPLETED.` });
      continue;
    }
    if (pass !== undefined && e.score !== null && e.score < pass) {
      anomalies.push({ code: c.code, holderName: c.holderName, courseSlug: c.courseSlug, issuedAt: c.issuedAt, issue: "SKOR_DI_BAWAH_AMBANG", detail: `Skor enrollment ${e.score} < passScore ${pass}.` });
      continue;
    }
    if (e.score !== null && e.score !== c.score) {
      anomalies.push({ code: c.code, holderName: c.holderName, courseSlug: c.courseSlug, issuedAt: c.issuedAt, issue: "SKOR_TIDAK_KONSISTEN", detail: `Skor sertifikat ${c.score} ≠ skor enrollment ${e.score}.` });
    }
  }
  return { total: certs.length, anomalies };
}
