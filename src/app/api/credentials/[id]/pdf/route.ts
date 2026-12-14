import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { renderCredentialPdf } from "@/lib/credential/pdf";

/**
 * SMART IDENTITY PHASE 2 — Unduh PDF kartu ID-1 (depan/belakang).
 * GET /api/credentials/[id]/pdf?side=front|back
 * PDF dibuat on-demand (tidak disimpan di folder publik — holder data tetap
 * hanya bisa diunduh peran berhak). QR memuat URL verifikasi publik + nomor.
 */
const READ_ROLES = ["SUPER_ADMIN", "ADMIN", "VERIFIKATOR", "MEMBERSHIP_ADMIN", "MEMBERSHIP_REVIEWER", "CARD_ISSUER"];

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardRole(READ_ROLES);
  if (denied) return denied;
  const { id } = await ctx.params;
  const side = new URL(req.url).searchParams.get("side") === "back" ? "back" : "front";
  try {
    const cred = await db.credential.findUnique({
      where: { id },
      include: {
        company: { select: { name: true, city: true, province: true } },
        person: { select: { fullName: true } },
        membership: { select: { category: true } },
      },
    });
    if (!cred) return fail("Kartu tidak ditemukan.", 404);

    const pdf = await renderCredentialPdf({
      cardNo: cred.cardNo,
      typeCode: cred.typeCode,
      status: cred.status,
      holderName: cred.company?.name ?? cred.person?.fullName ?? "Holder",
      holderSub: cred.company
        ? [cred.company.city, cred.company.province].filter(Boolean).join(", ")
        : undefined,
      category: cred.membership?.category,
      issuedAt: cred.issuedAt,
      expiresAt: cred.expiresAt,
      templateVersion: cred.templateVersion,
      verifyBaseUrl: new URL(req.url).origin,
    });

    void logAudit(req, {
      action: "CREDENTIAL_PDF_DOWNLOADED",
      entity: "Credential",
      entityId: cred.cardNo,
      detail: `sisi ${side}`,
    });

    const buf = side === "back" ? pdf.back : pdf.front;
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${cred.cardNo}-${side}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal membuat PDF kartu.", 500);
  }
}
