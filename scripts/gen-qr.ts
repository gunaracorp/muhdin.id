/**
 * Task 38 → Task 55 (v15.7.0) — QR code statis menuju situs PUBLIK MUHDIN.
 * Kaidah dua domain: QR yang menghadap masyarakat mengarah ke muhdin.id
 * (muhdin.web.id = internal — jangan diberikan ke publik).
 * Dipanggil sekali saat pengembangan: bun scripts/gen-qr.ts
 * Output: public/images/qr-muhdin-id.png (PNG 1024px) + .webp (rapat untuk web).
 */
import QRCode from "qrcode";
import sharp from "sharp";
import path from "node:path";

const TARGET_URL = "https://muhdin.id";
const OUT_PNG = path.resolve(import.meta.dir, "../public/images/qr-muhdin-id.png");
const OUT_WEBP = path.resolve(import.meta.dir, "../public/images/qr-muhdin-id.webp");

await QRCode.toFile(OUT_PNG, TARGET_URL, {
  errorCorrectionLevel: "H",
  margin: 2,
  width: 1024,
  color: { dark: "#0B3D2Eff", light: "#FFFFFFff" },
});
await sharp(OUT_PNG).webp({ quality: 92 }).toFile(OUT_WEBP);
console.log("QR saved:", OUT_PNG, "+", OUT_WEBP, "| target:", TARGET_URL);
