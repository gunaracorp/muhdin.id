import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { fail, guardRole } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { zipCredentialPdfs } from "@/lib/credential/bulk";

/**
 * SMART IDENTITY PHASE 2 — Unduh ZIP berisi PDF depan/belakang banyak kartu.
 * POST {ids:[credentialId…]} → application/zip.
 * RBAC-MATRIX: bulk download ZIP = hak CARD ISSUANCE ADMIN (+SUPER_ADMIN/ADMIN).
 */
export async function POST(req: NextRequest) {
  const denied = await guardRole(["SUPER_ADMIN", "ADMIN", "CARD_ISSUER"]);
  if (denied) return denied;
  try {
    const body = await req.json();
    const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 200) : [];
    if (!ids.length) return fail("Sertakan ids (credentialId) untuk diunduh.");
    const { zip, filenames } = await zipCredentialPdfs(
      db,
      ids,
      new URL(req.url).origin
    );
    if (!filenames.length) return fail("Tidak ada kartu valid pada ids yang diberikan.", 404);
    void logAudit(req, {
      action: "CREDENTIAL_ZIP_DOWNLOADED",
      entity: "Credential",
      entityId: `zip-${filenames.length / 2}-kartu`,
      detail: filenames.slice(0, 6).join(", ") + (filenames.length > 6 ? " …" : ""),
    });
    return new Response(new Uint8Array(zip), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="muhdin-kartu-${new Date().toISOString().slice(0, 10)}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Gagal membuat ZIP kartu.", 500);
  }
}
