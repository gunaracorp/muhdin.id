/**
 * SMART IDENTITY PHASE 1 — barrel domain identitas.
 * Semua modul murni DI (klien Prisma dioper sebagai parameter) → dapat dipakai
 * API route, CMS, maupun skrip CLI/evaluasi tanpa perlu konteks Next.js.
 */
export * from "./numbering";
export * from "./company";
export * from "./membership";
export * from "./license";
export * from "./relationship";
export * from "./backfill";
