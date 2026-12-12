/**
 * Task 18 → Task 55 (v15.7.0 «SEO GOD MODE») — robots.txt penuh daya.
 *
 * • Kaidah dua domain: base = SITE_URL (muhdin.id) — sebelumnya fallback
 *   salah ke muhdin.web.id (internal) sehingga sitemap di robots.txt lari
 *   ke domain internal. Sudah diperbaiki.
 * • Semua halaman publik boleh diindeks; area API ditutup — KECUALI
 *   /api/og (kartu share harus dirender crawler) dan /api/rss (feed).
 * • Mesin pencari AI diberi aturan eksplisit (GPTBot/OpenAI, Claude/Anthropic,
 *   Perplexity, Google-Extended, Applebot, Meta, Amazon, Bytespider, dst.)
 *   supaya portal terbaca di jawaban ChatGPT, Perplexity, Claude, Copilot,
 *   Google AI Overviews, dan Alexa — kaidah "SEO mesin pencari AI".
 */
import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/constants";

// Statis murni — kompatibel mode BUILD_STATIC (shared hosting export).
export const dynamic = "force-static";

// Mesin pencari & mesin jawaban AI — semua diizinkan eksplisit (dokumentasi niat).
const AI_CRAWLERS = [
  "GPTBot", // OpenAI — korpus jawaban ChatGPT
  "OAI-SearchBot", // ChatGPT Search
  "ChatGPT-User", // permintaan langsung pengguna ChatGPT
  "PerplexityBot", // Perplexity Search
  "Perplexity-User",
  "ClaudeBot", // Anthropic — Claude & korpus jawaban
  "Claude-Web",
  "Claude-SearchBot",
  "anthropic-ai",
  "Google-Extended", // Gemini / AI Overviews (indeks web tetap oleh Googlebot)
  "Applebot", // Siri & Spotlight
  "Applebot-Extended",
  "meta-externalagent", // Meta AI
  "Amazonbot", // Alexa / Rufus
  "Bytespider", // TikTok/Doubao
  "YouBot", // You.com
  "cohere-ai",
  "DuckAssistBot", // DuckDuckGo AI
  "MistralAI-User",
  "PanguBot", // Huawei
];

export default function robots(): MetadataRoute.Robots {
  const base = SITE_URL.replace(/\/+$/, "");
  return {
    rules: [
      { userAgent: "*", allow: ["/", "/api/og", "/api/rss"], disallow: "/api/" },
      ...AI_CRAWLERS.map((userAgent) => ({
        userAgent,
        allow: ["/", "/api/og", "/api/rss"],
        disallow: "/api/",
      })),
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
