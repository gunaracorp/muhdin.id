/**
 * SMART IDENTITY PHASE 2 — PDF kartu ID-1 depan/belakang (MIGRATION-PLAN.md M6).
 *
 * Ukuran ID-1 (kartu bank): 85,6 × 53,98 mm = 242,65 × 153,08 pt (1mm = 2.8346pt).
 * Pola mengikuti src/lib/invoice-pdf.ts (pdfkit, font Helvetica AFM bawaan —
 * nol file font eksternal; QRCode → PNG buffer).
 *
 * QR payload = URL verifikasi PUBLIK yang SUDAH BERFUNGSI hari ini
 * (#/verifikasi-kta/<nomor> → /api/cards/verify) — dual verification M4 §4.
 * QR TIDAK PERNAH memuat data pribadi (SECURITY-PLAN §1).
 */
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { BRAND } from "@/lib/constants";

const EMERALD = "#064e3b";
const GOLD = "#d4af37";
const INK = "#1f2937";
const MUTED = "#6b7280";

// ID-1 dalam pt (85,6mm × 53,98mm).
export const CARD_PT: [number, number] = [242.65, 153.08];

const TYPE_LABELS: Record<string, string> = {
  BPW: "KARTU ANGGOTA BPW",
  PPIU: "KARTU ANGGOTA PPIU",
  PIHK: "KARTU ANGGOTA PIHK",
  AUTH_PERSON: "KARTU PERSONAL BERTHOOR",
  PROFESSIONAL: "KARTU PROFESIONAL",
  UMUM: "KARTU ANGGOTA UMUM",
};

export interface CredentialPdfInput {
  cardNo: string;
  typeCode: string;
  status: string;
  holderName: string;
  holderSub?: string; // kota/provinsi atau jabatan
  category?: string; // kategori keanggotaan (BKN tier)
  issuedAt: Date;
  expiresAt?: Date | null;
  templateVersion: string;
  verifyBaseUrl: string; // origin publik, mis. https://muhdin.id
}

function fmtDate(d?: Date | null): string {
  if (!d) return "—";
  const t = new Date(d.getTime() + 7 * 3600_000); // WIB
  const p = (x: number) => String(x).padStart(2, "0");
  return `${p(t.getDate())}/${p(t.getMonth() + 1)}/${t.getFullYear()}`;
}

async function qrBuffer(payload: string): Promise<Buffer> {
  return QRCode.toBuffer(payload, { width: 220, margin: 1, errorCorrectionLevel: "M" });
}

/** Render sisi depan: band brand + nomor + holder + QR verifikasi aktif. */
export async function renderCredentialFront(input: CredentialPdfInput): Promise<Buffer> {
  // QR dihitung lebih dulu — executor Promise dijaga sinkron (tanpa antipattern).
  const qr = await qrBuffer(`${input.verifyBaseUrl}/#/verifikasi-kta/${encodeURIComponent(input.cardNo)}`);
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: CARD_PT, margin: 0, info: { Title: `${input.cardNo} — depan` } });
      const chunks: Buffer[] = [];
      doc.on("data", (c: Buffer) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      // Band header
      doc.rect(0, 0, CARD_PT[0], 34).fill(EMERALD);
      doc.fillColor(GOLD).font("Helvetica-Bold").fontSize(11).text(BRAND.name, 10, 8);
      doc.fillColor("#ffffff").font("Helvetica").fontSize(6.5)
        .text(BRAND.legalName, 10, 20, { width: 150 });
      doc.fillColor(GOLD).font("Helvetica-Bold").fontSize(6.5)
        .text(TYPE_LABELS[input.typeCode] ?? `KARTU ${input.typeCode}`, 150, 12, { align: "right", width: 82 });

      // Nomor kartu + holder
      doc.fillColor(INK).font("Helvetica-Bold").fontSize(12).text(input.cardNo, 10, 44);
      doc.font("Helvetica-Bold").fontSize(9).fillColor(EMERALD).text(input.holderName, 10, 64, { width: 150 });
      if (input.holderSub) {
        doc.font("Helvetica").fontSize(6.5).fillColor(MUTED).text(input.holderSub, 10, 78, { width: 150 });
      }
      // Kategori/status keanggotaan
      doc.font("Helvetica-Bold").fontSize(7).fillColor(EMERALD)
        .text(`KEANGGOTAAN: ${input.category ?? input.typeCode}`, 10, 96);
      doc.font("Helvetica").fontSize(6).fillColor(MUTED)
        .text(`Status: ${input.status}  ·  Terbit: ${fmtDate(input.issuedAt)}  ·  Berlaku s.d.: ${fmtDate(input.expiresAt)}`, 10, 108);

      // QR verifikasi (URL publik aktif — nomor, tanpa data pribadi)
      doc.image(qr, CARD_PT[0] - 62, 44, { width: 52, height: 52 });

      // Footer depan
      doc.fontSize(5.5).fillColor(MUTED)
        .text(`Verifikasi: ${input.verifyBaseUrl.replace(/^https?:\/\//, "")}/#/verifikasi-kta`, 10, CARD_PT[1] - 18, { width: CARD_PT[0] - 20 });
      doc.fontSize(5).text(`Template ${input.templateVersion}`, 10, CARD_PT[1] - 9);

      doc.end();
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

/** Render sisi belakang: disclaimer Keanggotaan ≠ Izin + ketentuan + kontak. */
export async function renderCredentialBack(input: CredentialPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: CARD_PT, margin: 0, info: { Title: `${input.cardNo} — belakang` } });
      const chunks: Buffer[] = [];
      doc.on("data", (c: Buffer) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      doc.rect(0, 0, CARD_PT[0], CARD_PT[1]).fill("#f8fafc");
      doc.rect(0, 0, CARD_PT[0], 3).fill(GOLD);

      doc.fillColor(EMERALD).font("Helvetica-Bold").fontSize(8)
        .text("KETENTUAN KARTU", 10, 10);
      doc.fillColor(INK).font("Helvetica").fontSize(6)
        .text(
          "1. Kartu ini adalah BUKTI KEANGGOTAAN organisasi MUHDIN, BUKAN izin usaha " +
          "atau legalitas pemerintah. Status izin berada pada dokumen resmi perusahaan.",
          10, 22, { width: CARD_PT[0] - 20 }
        );
      doc.fontSize(6).text(
        "2. Nomor kartu bersifat unik dan dapat diverifikasi publik kapan saja melalui " +
        "halaman verifikasi resmi; keaslian tidak bergantung pada urutan nomor.",
        10, 44, { width: CARD_PT[0] - 20 }
      );
      doc.fontSize(6).text(
        "3. Kartu tidak boleh dipindahtangankan; penyalahgunaan dicabut tanpa pemberitahuan.",
        10, 66, { width: CARD_PT[0] - 20 }
      );

      doc.fillColor(EMERALD).font("Helvetica-Bold").fontSize(7)
        .text("LAYANAN & KONTAK RESMI", 10, 84);
      doc.fillColor(INK).font("Helvetica").fontSize(6)
        .text(`WhatsApp: ${BRAND.whatsappDisplay}  ·  ${BRAND.tagline}`, 10, 94);

      doc.fillColor(MUTED).fontSize(5)
        .text(`${BRAND.poweredBy}  ·  Template ${input.templateVersion}  ·  ${input.cardNo}`, 10, CARD_PT[1] - 12);
      doc.end();
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

/** Render kedua sisi sekaligus (dipakai API PDF & bulk ZIP). */
export async function renderCredentialPdf(input: CredentialPdfInput): Promise<{ front: Buffer; back: Buffer }> {
  const front = await renderCredentialFront(input);
  const back = await renderCredentialBack(input);
  return { front, back };
}
