import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Geist, Geist_Mono, Plus_Jakarta_Sans, Amiri, Noto_Kufi_Arabic } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { ThemeProvider } from "@/components/theme-provider";
import { SITE_URL, BRAND } from "@/lib/constants";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
});

const amiri = Amiri({
  variable: "--font-amiri",
  subsets: ["arabic", "latin"],
  weight: ["400", "700"],
});

const kufi = Noto_Kufi_Arabic({
  variable: "--font-kufi",
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
});

// Task 55 (v15.7.0) — FAQPage JSON-LD: lima FAQ resmi portal (sumber kebenaran:
// prisma/seed.ts, kategori Umum/Keanggotaan). Dipelihara manual — bila FAQ seed
// berubah, selaraskan di sini agar rich result Google tetap akurat.
const FAQ_SCHEMA: Array<{ q: string; a: string }> = [
  {
    q: "Apa itu MUHDIN?",
    a: "MUHDIN (Masyarakat Umroh Haji Digital Indonesia) adalah asosiasi payung penyelenggara jasa ibadah Indonesia — Asosiasi di Atas Asosiasi — yang diposisikan sebagai titik koordinasi tunggal akses platform Nusuk bagi industri. MUHDIN memayungi PPIU, PIHK, KBIHU, dan mitra layanan jamaah dalam satu tata kelola terstandar dengan tagline Bersama Melayani Tamu Allah.",
  },
  {
    q: "Apa manfaat bergabung menjadi anggota MUHDIN?",
    a: "Anggota memperoleh akses ke 13 ekosistem layanan, program akses kolektif Nusuk (visa, kuota, jadwal), program sertifikasi tour leader dan mutawif, visibilitas di Direktori Anggota publik, serta jaringan perlindungan dana jamaah melalui skema escrow dan takaful. Keanggotaan menjadi tanda kredibilitas yang dapat diverifikasi calon jamaah.",
  },
  {
    q: "Bagaimana proses verifikasi anggota MUHDIN?",
    a: "Setelah mendaftar, tim sekretariat memeriksa kelengkapan dokumen paling lambat 7 hari kerja, melakukan verifikasi silang nomor izin ke Kemenag, dan bila perlu melakukan klarifikasi atau kunjungan lapangan. Setelah lulus, status berubah menjadi TERVERIFIKASI dan profil perusahaan tampil di Direktori Anggota publik.",
  },
  {
    q: "Apakah dana jamaah dilindungi?",
    a: "Ya. Standar ekosistem MUHDIN mewajibkan perlindungan dana jamaah melalui rekening escrow yang pencairannya bertahap mengikuti progres layanan, serta lapisan takaful untuk menampung risiko seperti keberangkatan tertunda dan kebutuhan medis darurat. Setiap transaksi terdokumentasi dalam kontrak elektronik yang mengikat.",
  },
  {
    q: "Bagaimana cara jamaah memeriksa legalitas penyelenggara?",
    a: "Gunakan halaman Verifikasi di portal MUHDIN: masukkan nama penyelenggara atau nomor izin, lalu periksa statusnya. TERVERIFIKASI berarti legal telah diperiksa dan layanan terstandar; PENDING berarti verifikasi masih berjalan; SUSPENDED berarti keanggotaan dihentikan sementara dan sebaiknya jangan bertransaksi.",
  },
];

export const metadata: Metadata = {
  title: {
    default: "MUHDIN INDONESIA — Trusted Pilgrim Ecosystem",
    template: "%s | MUHDIN INDONESIA",
  },
  description:
    "MUHDIN INDONESIA (Masyarakat Umroh Haji Digital Indonesia) — Trusted Pilgrim Ecosystem. ASOSIASI HAJI UMROH DIGITAL PERTAMA DI INDONESIA — tanpa biaya pendaftaran di fase awal; model biaya transparan & berkelanjutan. Verifikasi, direktori penyelenggara & penyedia, akademi.",
  keywords: [
    "MUHDIN",
    "MUHDIN Indonesia",
    "Trusted Pilgrim Ecosystem",
    "umroh",
    "haji",
    "Nusuk",
    "PPIU",
    "PIHK",
    "KBIHU",
    "IPHI",
    "travel umroh terpercaya",
    "ekosistem umroh digital",
    "ekosistem umroh haji digital termurah bergaransi",
    "umroh murah bergaransi",
    "paket umroh haji digital",
    "asosiasi umroh iuran termurah",
    "asosiasi haji umroh digital pertama gratis",
    "verifikasi penyelenggara umroh",
    "muhdin verified",
    "transformasi digital umroh",
  ],
  authors: [{ name: "MUHDIN" }],
  manifest: "/manifest.webmanifest",
  // Task 55 (v15.7.0) — kanonik utama + autodiscovery feed RSS di reader mesin pencari.
  alternates: {
    canonical: "/",
    types: { "application/rss+xml": "/api/rss" },
  },
  // Task 55 (v15.7.0 «SEO GOD MODE») — instruksi indexing eksplisit + kode
  // verifikasi Webmaster Tools dari env (isi di .env produksi; kosong = tanpa tag).
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    yandex: process.env.YANDEX_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION
      ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION }
      : undefined,
  },
  // R-057 — basis URL kanonik untuk semua metadata & kartu share.
  metadataBase: new URL(SITE_URL),
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "MUHDIN",
    statusBarStyle: "black-translucent",
  },
  openGraph: {
    title: "MUHDIN INDONESIA — Trusted Pilgrim Ecosystem",
    description:
      "EKOSISTEM UMROH HAJI DIGITAL — asosiasi digital pertama di Indonesia; pendaftaran tanpa biaya di fase awal — model biaya transparan & berkelanjutan. One Ecosystem. One Data. One Standard. One Trust. One Journey.",
    siteName: "MUHDIN INDONESIA",
    type: "website",
    locale: "id_ID",
    // R-057 — kartu share dirender dinamis (next/og) dan dapat dipersonalisasi.
    images: [{ url: "/api/og", width: 1200, height: 630, alt: "MUHDIN INDONESIA — Trusted Pilgrim Ecosystem" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "MUHDIN INDONESIA — Trusted Pilgrim Ecosystem",
    description:
      "Satu Ekosistem. Satu Data. Satu Standar. Satu Trust.",
    images: ["/api/og"],
  },
};

export const viewport: Viewport = {
  themeColor: "#0b5c3f",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Locale dari cookie (diset oleh LocaleSwitcher) → html lang/dir SSR konsisten.
  // Mode BUILD_STATIC (export shared hosting) tidak punya request scope →
  // default "id"; provider i18n klien menegaskan kembali lang/dir dari cookie.
  let locale: "id" | "en" | "ar" = "id";
  if (process.env.BUILD_STATIC !== "1") {
    const store = await cookies();
    const raw = store.get("muhdin-locale")?.value;
    if (raw === "en" || raw === "ar") locale = raw;
  }

  return (
    <html
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      suppressHydrationWarning
    >
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${jakarta.variable} ${amiri.variable} ${kufi.variable} antialiased bg-background text-foreground`}
      >
        <ThemeProvider>
          {/* R-057 — JSON-LD Organization + WebSite (rich result mesin pencari). */}
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify({
                "@context": "https://schema.org",
                "@graph": [
                  {
                    "@type": "Organization",
                    "@id": `${SITE_URL}/#organization`,
                    name: BRAND.fullName,
                    legalName: BRAND.legalName,
                    url: SITE_URL,
                    slogan: BRAND.tagline,
                    description: BRAND.promise,
                    contactPoint: {
                      "@type": "ContactPoint",
                      telephone: `+${BRAND.whatsappIntl}`,
                      contactType: "customer service",
                      availableLanguage: ["id", "en", "ar"],
                    },
                  },
                  {
                    "@type": "WebSite",
                    "@id": `${SITE_URL}/#website`,
                    url: SITE_URL,
                    name: BRAND.fullName,
                    publisher: { "@id": `${SITE_URL}/#organization` },
                    inLanguage: locale,
                  },
                  // Task 55 (v15.7.0) — FAQPage dari FAQ resmi portal (sumber:
                  // prisma/seed.ts) → tampilan rich result FAQ di Google/Bing
                  // dan konten jawaban langsung di mesin pencari AI.
                  {
                    "@type": "FAQPage",
                    "@id": `${SITE_URL}/#faq`,
                    mainEntity: FAQ_SCHEMA.map((f) => ({
                      "@type": "Question",
                      name: f.q,
                      acceptedAnswer: { "@type": "Answer", text: f.a },
                    })),
                  },
                ],
              }),
            }}
          />
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
