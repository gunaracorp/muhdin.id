import { PrismaClient } from '@prisma/client'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'

/**
 * Resolusi DATABASE_URL saat runtime — self-healing & Vercel-ready.
 *
 * Urutan keputusan (GOD-MODE LAUNCHING):
 * 1. DATABASE_URL bukan file: (mis. Prisma Postgres postgres://) → hormati
 *    SEKETIKA, bahkan di Vercel. Database cloud persisten selalu menang —
 *    inilah jalur produksi penuh: pendaftaran anggota tersimpan permanen.
 * 2. Di Vercel/serverless TANPA database cloud (filesystem read-only,
 *    kecuali /tmp): salin database SQLite ter-bundle (db/custom.db) ke /tmp
 *    lalu gunakan salinan itu (SQLite butuh akses tulis meski hanya membaca).
 * 3. Hormati DATABASE_URL file: eksplisit SELAMA file-nya nyata ada.
 *    Path warisan yang tidak ada (mis. path absolut komputer lain) diabaikan
 *    dengan anggun — inilah yang membuat deploy berpindah mesin tetap hidup.
 * 4. Lokal/VPS: gunakan db/custom.db di root proyek (path absolut dari cwd).
 *
 * Dipanggil SEBELUM PrismaClient dibuat — Prisma membaca env saat instansiasi.
 * Catatan: Prisma Client yang dipakai di Vercel di-generate dari
 * prisma/schema.postgres.prisma (lihat vercel.json buildCommand), sehingga
 * provider sesuai dengan URL yang dipilih di sini.
 */
function resolveDatabaseUrl(): string {
  const bundled = path.join(process.cwd(), 'db', 'custom.db')

  const explicit = process.env.DATABASE_URL

  // 1. Database cloud (Postgres / Prisma Postgres) selalu menang —
  //    sebelum jalur SQLite Vercel agar produksi tersimpan permanen.
  if (explicit && !explicit.startsWith('file:')) return explicit

  // 2. Vercel tanpa database cloud → SQLite ter-bundle disalin ke /tmp.
  if (process.env.VERCEL === '1') {
    const tmpDb = '/tmp/muhdin.db'
    try {
      mkdirSync('/tmp', { recursive: true })
      if (existsSync(bundled)) copyFileSync(bundled, tmpDb)
    } catch {
      // biarkan Prisma yang melaporkan bila /tmp tak tersedia
    }
    if (existsSync(tmpDb)) return 'file:/tmp/muhdin.db'
  }

  // 3. DATABASE_URL file: eksplisit — hormati selama file-nya ada.
  if (explicit) {
    const candidate = explicit.slice('file:'.length)
    const abs = path.isAbsolute(candidate)
      ? candidate
      : path.resolve(process.cwd(), candidate)
    if (existsSync(abs)) return explicit
  }

  // 4. Fallback: SQLite lokal di root proyek.
  return `file:${bundled}`
}

process.env.DATABASE_URL = resolveDatabaseUrl()

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    // Query logging hanya di development agar log produksi/Vercel bersih.
    log: process.env.NODE_ENV === 'development' ? ['query'] : [],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
