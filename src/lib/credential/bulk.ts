/**
 * SMART IDENTITY PHASE 2 — Penerbitan massal + ZIP (M4/M6).
 *
 * PENTING (M4 §3): penerbitan massal memakai LOOP BERURUTAN (bukan Promise
 * paralel) — pola sama dengan issueMissingCards() existing — karena kunci tulis
 * SQLite. Kartu gagal per-baris TIDAK menghentikan batch (error dicatat per item).
 *
 * ZIP dibangun dengan jszip (in-memory, ±50 kartu × ±30KB PDF aman).
 */
import JSZip from "jszip";
import type { PrismaClient } from "@prisma/client";
import { issueCredential, type CredentialTypeCode } from "./credential";
import { renderCredentialPdf } from "./pdf";

export interface BulkResultItem {
  companyId?: string;
  personId?: string;
  cardNo?: string;
  status?: string;
  error?: string;
}

export interface BulkResult {
  issued: number;
  failed: number;
  scanned: number;
  items: BulkResultItem[];
}

/** Terbitkan banyak kartu sekaligus — SEKUENSIAL, satu perusahaan/person per kartu. */
export async function bulkIssueCredentials(
  client: PrismaClient,
  opts: {
    typeCode: CredentialTypeCode;
    companyIds?: string[];
    personIds?: string[];
    approved?: boolean;
    byUser?: string;
    withToken?: boolean;
  }
): Promise<BulkResult> {
  const ids = opts.companyIds ?? opts.personIds ?? [];
  const holderKind = opts.companyIds ? "COMPANY" : "PERSON";
  const result: BulkResult = { issued: 0, failed: 0, scanned: ids.length, items: [] };

  for (const id of ids) {
    try {
      const r = await issueCredential(client, {
        holderKind,
        companyId: holderKind === "COMPANY" ? id : undefined,
        personId: holderKind === "PERSON" ? id : undefined,
        typeCode: opts.typeCode,
        approved: opts.approved,
        byUser: opts.byUser,
        withToken: opts.withToken,
      });
      result.issued += 1;
      result.items.push({ companyId: holderKind === "COMPANY" ? id : undefined, personId: holderKind === "PERSON" ? id : undefined, cardNo: r.credential.cardNo, status: r.credential.status });
    } catch (e) {
      result.failed += 1;
      result.items.push({ companyId: holderKind === "COMPANY" ? id : undefined, personId: holderKind === "PERSON" ? id : undefined, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return result;
}

/** Bungkus PDF depan/belakang beberapa kartu menjadi satu ZIP (peran berhak saja — dijaga API). */
export async function zipCredentialPdfs(
  client: PrismaClient,
  credentialIds: string[],
  verifyBaseUrl: string
): Promise<{ zip: Buffer; filenames: string[] }> {
  const zip = new JSZip();
  const filenames: string[] = [];
  for (const id of credentialIds) {
    const cred = await client.credential.findUnique({
      where: { id },
      include: {
        company: { select: { name: true, city: true, province: true } },
        person: { select: { fullName: true } },
        membership: { select: { category: true } },
      },
    });
    if (!cred) continue;
    const holderName = cred.company?.name ?? cred.person?.fullName ?? "Holder";
    const pdf = await renderCredentialPdf({
      cardNo: cred.cardNo,
      typeCode: cred.typeCode,
      status: cred.status,
      holderName,
      holderSub: cred.company ? [cred.company.city, cred.company.province].filter(Boolean).join(", ") : undefined,
      category: cred.membership?.category,
      issuedAt: cred.issuedAt,
      expiresAt: cred.expiresAt,
      templateVersion: cred.templateVersion,
      verifyBaseUrl,
    });
    zip.file(`${cred.cardNo}-depan.pdf`, pdf.front);
    zip.file(`${cred.cardNo}-belakang.pdf`, pdf.back);
    filenames.push(`${cred.cardNo}-depan.pdf`, `${cred.cardNo}-belakang.pdf`);
  }
  const zipBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return { zip: zipBuf as Buffer, filenames };
}
