# 🏠🏠 PANDUAN DUA RUMAH — MUHDIN (Vercel `muhdin.id` + Shared Hosting `muhdin.web.id`)

> Ditulis untuk pemula — tanpa istilah rumit. Satu prinsip:
> **Vercel itu "rumah depan" (toko buka untuk umum), shared hosting itu "rumah belakang"
> (gudang, brankas, kantor surat, dan ruang latihan).** Dua-duanya dipakai, tidak ada yang nganggur.
>
> 🧭 **Kaidah Dua Domain (v15.4.3, ditegaskan pemilik pada v15.6.1)** — satu asosiasi, dua pintu:
> **`muhdin.id` = PUBLIK** (portal yang menghadap jamaah & masyarakat — SEO, QR, go-live),
> **`muhdin.web.id` = SISTEM INTERNAL** (brankas, surat kantor `*@muhdin.web.id`, gudang, mirror,
> panggung uji). Dokumen ini sudah disesuaikan: SEMUA alamat di bawah memakai domain internal
> untuk fungsi internal. *(Catatan operator: jika akun cPanel kamu terikat host/domain lain,
> sesuaikan `FTP_HOST` — prinsipnya tidak berubah: aset internal berdiam di domain internal.)*

---

## 1. Konsep Satu Menit

```
                            Pengunjung & Anggota
                                     │
       https://muhdin.id  (domain PUBLIK)   https://muhdin.web.id  (INTERNAL)
                    │                              │
                    └──────────────┬───────────────┘
                                     │
        ┌────────────────────────────┴────────────────────────────┐
        │              RUMAH DEPAN — VERCEL (portal utama)        │
        │  Next.js + Prisma Postgres (database cloud permanen)    │
        │  Pendaftaran anggota, CMS, marketplace, forum, kartu    │
        └───────────────┬─────────────────────────────┬───────────┘
                        │  setiap malam otomatis      │  email notifikasi
                        ▼                             ▼
        ┌───────────────────────────────────────────────────────────┐
        │           RUMAH BELAKANG — SHARED HOSTING (cPanel, domain internal muhdin.web.id)        │
        │  1. BRANKAS CADANGAN : snapshot database harian via FTP   │
        │  2. SURAT KANTOR     : email resmi @muhdin.web.id         │
        │  3. GUDANG BERKAS    : galeri, dokumen PDF, sertifikat    │
        │  4. MIRROR DARURAT   : salinan statis portal (read-only)  │
        │  5. PANGGUNG UJI     : tempat mencoba fitur baru dulu     │
        └───────────────────────────────────────────────────────────┘
```

**Kenapa begini dan bukan sebaliknya?**

| Pertanyaan | Jawaban jujur |
|---|---|
| Kenapa portal utama di Vercel? | Portal butuh JavaScript penuh + database selalu menyala. Vercel gratis untuk ini, otomatis HTTPS, dan update 1 klik (push GitHub → langsung tayang). |
| Kenapa database utama bukan PostgreSQL cPanel? | Shared hosting umumnya **menutup pintu database dari luar** — Vercel (komputer lain) tidak bisa mengaksesnya jarak jauh, versi PostgreSQL-nya juga sering tua. Jadi cPanel PostgreSQL kita pakai sebagai **arsip kedua** (import manual SQL snapshot), bukan database harian. Ini bukan penurunan — ini keputusan keamanan yang benar. |
| Kalau begitu shared hosting buat apa? | Justru untuk hal-hal yang **shared hosting paling jago**: menyimpan berkas dengan aman bertahun-tahun, mengurus surat (email), dan jadi salinan darurat. Iuran hosting-mu terpakai penuh. |

---

## 2. Peta Isi (Apa yang Dipakai Apa)

| # | Fungsi di shared hosting | Status | Berguna untuk |
|---|---|---|---|
| 1 | **Brankas Cadangan** — snapshot database tiap malam | ✅ KODE SUDAH JADI (lihat Bagian 3) | Kalau database hilang/rusak/hack → pulihkan 1 perintah |
| 2 | **Surat Kantor** — email resmi `sekretariat@muhdin.web.id` dst. | 📝 Langkah 10 menit (Bagian 4) | Kredibilitas asosiasi + notifikasi portal gratis |
| 3 | **Gudang Berkas** — galeri/PDF/sertifikat | 📝 Pakai File Manager saja | Hemat bandwidth portal; arsip tak ternilai hilang |
| 4 | **Mirror Darurat** — salinan statis portal | ✅ Jalur C sudah ada (`PANDUAN-SHARED-HOSTING.md`) | Kalau Vercel/jaringan US down, anggota tetap lihat info |
| 5 | **Panggung Uji** — coba fitur baru sebelum tayang | 📝 Pakai preview URL Vercel atau folder `/beta` | Aman eksperimen tanpa risiko produksi |
| 6 | **Arsip kedua PostgreSQL cPanel** | 📝 Opsional — import SQL snapshot via phpPgAdmin | Lapisan cadangan paling dalam |

---

## 3. BRANKAS CADANGAN — Sudah Jadi, Tinggal Pasang (±10 menit)

Yang sudah ada di repo:

- `scripts/backup-snapshot.mjs` — ambil seluruh isi database → tulis **JSON utuh** + **SQL portabel** → kirim via **FTP** ke shared hosting + simpan salinan di GitHub.
- `scripts/restore-snapshot.mjs` — kembalikan snapshot ke database mana pun, satu perintah.
- `.github/workflows/backup.yml` — otomatis **setiap malam jam 00:00 WIB** dari GitHub.

### Langkah sekali pasang:

1. **cPanel → FTP Accounts → Add FTP Account** — buat akun khusus, contoh:
   - Login: `brankas@muhdin.web.id`, password kuat, Directory: `/backups-brankas`
2. **cPanel → File Manager** — buat folder `backups-brankas` di dalam `public_html`
   *(agar FTP sanggup menjangkau; lihat catatan keamanan di bawah)*, lalu salin isi
   `shared-hosting/brankas-cadangan/.htaccess` (dari repo) ke folder itu.
   Berkas `.htaccess` ini **menutup akses internet** — snapshot hanya bisa diambil lewat cPanel/FTP.
3. **GitHub → repo `muhdin.id` → Settings → Secrets and variables → Actions → New repository secret**, isi 5 rahasia:

   | Nama secret | Isinya (contoh bentuk) |
   |---|---|
   | `MUHDIN_DATABASE_URL` | URL Prisma Postgres kamu: `postgres://…db.prisma.io:5432/postgres?sslmode=require` |
   | `FTP_HOST` | `muhdin.web.id` (host cPanel domain internal — tanpa `ftp://`) |
   | `FTP_USER` | `brankas@muhdin.web.id` |
   | `FTP_PASS` | kata sandi FTP tadi |
   | `FTP_REMOTE_DIR` | `/backups-brankas` |

4. **Uji sekali**: tab **Actions → "Brankas Cadangan Harian" → Run workflow**.
   Sukses = cek File Manager cPanel: ada `muhdin-snapshot-….json`, `….sql`, dan `latest-manifest.txt`.

### Kalau musibah datang (cara pulihkan):

```bash
# unduh snapshot dari cPanel (File Manager → download), lalu:
DATABASE_URL="postgres://…database-baru…" node scripts/restore-snapshot.mjs --file muhdin-snapshot-2026-12-03T17-00-00.json
```

> 💡 **Kebiasaan emas organisasi**: 1× per bulan unduh satu snapshot terbaru ke laptop Ketum/Sekjen
> (dua-duanya). Dua rumah + dua laptop = empat salinan. Brankas nyaris mustahil hilang.

---

## 4. SURAT KANTOR — Email Resmi @muhdin.web.id (10 menit, manfaat langsung)

1. **cPanel → Email Accounts → Create** — buat minimal:
   - `sekretariat@muhdin.web.id` (surat resmi asosiasi)
   - `verifikasi@muhdin.web.id` (tim penerima pendaftaran anggota)
   - `bantuan@muhdin.web.id` (layanan anggota)
2. Surat dari domain sendiri **tidak masuk spam seperti alamat pribadi** — ini alat kredibilitas
   termurah yang kamu punya.
3. **Bonus genius**: portal MUHDIN punya fitur notifikasi email (CMS → Notifikasi).
   Isi di cPanel/`.env` portal:
   ```
   SMTP_HOST=mail.muhdin.web.id
   SMTP_PORT=465
   SMTP_USER=verifikasi@muhdin.web.id
   SMTP_PASS=<kata sandi email tadi>
   SMTP_FROM_NAME=MUHDIN — Portal Asosiasi
   NOTIFY_EMAIL_TO=verifikasi@muhdin.web.id
   ```
   → shared hostingmu langsung berprofesi jadi **kantor pos portal**: setiap ada pendaftar baru,
   verifikator dapat surat otomatis. Tanpa biaya tambahan apa pun.

---

## 5. GUDANG BERKAS — Arsip yang Bertahan Bertahun

- Foto kegiatan, sertifikat anggota, PDF kajian/izin, banner kampanye → simpan di
  **cPanel → File Manager → `public_html/berkas/…`** dengan penamaan rapi
  (`2026-12-pelatihan-mutawif/…`).
- Portal cukup menautkan URL berkasnya. Berkas statis di shared hosting sangat murah
  dibandingkan mengeload server aplikasi.
- Backup folder `berkas/` ini sudah otomatis tercakup **cPanel → JetBackup/Backup** milik host
  (cek penyedia hostingmu) — dan kalau mau, masukkan juga ke snapshot rutin.

---

## 6. MIRROR DARURAT — Salinan Portal Tanpa Server

Jalur C yang sudah ada (`bun run hosting:build` + `hosting:pack`) menghasilkan versi portal
statis + backend PHP — pas untuk **informasi yang harus selalu terbaca**: profil, pengurus,
layanan, direktori anggota.

- Pasang di subdomain, contoh **`mirror.muhdin.web.id`** (domain internal) (cPanel → Domains → Create Subdomain).
- Kalau suatu saat Vercel bermasalah, cukup arahkan `muhdin.id` sementara ke mirror —
  anggota tetap dilayani, tidak ada kepanikan.
- Panduan lengkap ada di `PANDUAN-SHARED-HOSTING.md` (Jalur C).

---

## 7. PANGGUNG UJI — Tempat Belajar Tanpa Takut Rusak

Karena kamu sedang belajar bikin website, ini area bermainmu:

1. **Cara paling aman**: setiap push GitHub, Vercel membuat **Preview URL** sendiri
   (mis. `muhdin-git-feature.vercel.app`) — coba dulu di sana, baru klik "Promote to Production".
2. Folder `/beta` di shared hosting untuk eksperimen PHP/HTML sederhana.
3. Aturan satu-satunya: **jangan pernah menguji langsung di `muhdin.id` (produksi publik)** — panggung uji ada di sisi internal.

---

## 8. Arsip Kedua di PostgreSQL cPanel (Opsional, Lapisan Terdalam)

- Snapshot rutin berformat `.sql` bisa di-import ke PostgreSQL cPanel:
  **cPanel → phpPgAdmin → pilih database → tab SQL → tempel isi berkas `.sql`**.
- Karena snapshot idempoten (`ON CONFLICT DO NOTHING`), import berulang aman.
- Ini bukan database harian — ini **relic paling dalam**: kalau Vercel, GitHub, DAN FTP
  semuanya bermasalah bersamaan (sangat kecil kemungkinannya), masih ada satu pintu lagi.

---

## 9. Ringkasan: Domain & Alamat

| Alamat | Isinya | Rumah |
|---|---|---|
| `muhdin.id` + `www` | **PUBLIK** — portal utama (semua fitur hidup) | Vercel |
| `muhdin.web.id` | **INTERNAL** — CMS verifikasi & panggung uji | Vercel (env internal) |
| `mail.muhdin.web.id` | Surat resmi @muhdin.web.id | Shared hosting |
| `mirror.muhdin.web.id` | Salinan statis darurat | Shared hosting |
| `/backups-brankas` | Brankas snapshot (tertutup dari internet) | Shared hosting |
| `/berkas` | Gudang galeri & dokumen | Shared hosting |

---

## 10. Checklist Pemula (Urut Mengerjakan)

- [ ] Buat akun FTP `brankas@muhdin.web.id` + folder `backups-brankas` + salin `.htaccess`
- [ ] Isi 5 secrets di GitHub → jalankan workflow sekali → cek berkas masuk cPanel
- [ ] Buat 3 email resmi → pasang SMTP di notifikasi portal
- [ ] Buat folder `berkas/` dan mulai arsipkan dokumen organisasi
- [ ] (Nanti, tak buru-buru) pasang mirror statis di `mirror.muhdin.web.id`
- [ ] (Nanti) import sekali `.sql` ke PostgreSQL cPanel sebagai arsip kedua
- [ ] Kalender: tiap tanggal 1 unduh 1 snapshot ke laptop Ketum & Sekjen

> Satu kalimat penutup: **Vercel menjaga portal tetap hidup setiap detik;
> shared hosting menjaga ingatan MUHDIN tetap hidup selamanya.** 🕋
