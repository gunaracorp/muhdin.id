# USER GUIDE — MUHDIN SMART IDENTITY (untuk Pemilik Proyek)

> Ditulis dengan bahasa sederhana. Ini menjelaskan **apa yang sudah ada hari ini**, **apa yang akan berubah**, dan **apa yang perlu Anda putuskan**.

## 1. Kondisi Sistem Hari Ini (yang sudah berjalan)
- **KTA Digital** sudah ada: satu perusahaan anggota = satu kartu (nomor `KTA-2026-00001` dst.), dengan poin loyalty, tier (KLASIK/VERIFIED/PLATINUM), kode referal, dan halaman verifikasi publik (`#/verifikasi-kta`).
- **E-Paspor jamaah** (`HajjPassport`) dan **kartu jamaah** (`PilgrimCard`) sudah ada dengan pola serupa.
- **Pindai Izin 360°** sudah matang: memeriksa kelengkapan izin a–l (NIB, BPW, PPIU, PIHK, IATA, dst.), memberi skor A–E dan riwayat.
- **Benefit & poin** berjalan lewat buku besar yang bisa diaudit.
- Dashboard admin menampilkan **angka asli dari database** (bukan angka palungan).

## 2. Masalah yang Ditemukan Audit (dan akan kita tutup)
1. **Nomor kartu dibuat dengan cara "hitung dulu baru +1"** — kalau dua petugas menerbitkan kartu di detik yang sama, bisa bentrok/dobel. → Diganti dengan penghitung aman berbasis transaksi.
2. **Satu perusahaan hanya boleh punya satu kartu** — padahal perusahaan bisa punya BPW + PPIU + PIHK sekaligus. → Dibuat sistem banyak kartu (inilah "multi-card").
3. **Verifikasi QR hanya bergantung pada nomor berurutan** — orang lain bisa menebak nomor dan melihat info anggota. → Diberi token rahasia yang bisa diputar/dimatikan.
4. **Nomor izin hanya satu kolom teks** — tidak bisa mencatat BPW+PPIU+PIHK beserta tanggal dan status pemeriksaannya. → Dibuat tabel izin terpisah dari keanggotaan.
5. **Dua "buku perusahaan" berbeda** (anggota vs izin) tidak terhubung. → Dijadikan satu identitas perusahaan dengan dua sumber data yang ditautkan.
6. **Kartu belum punya PDF cetak, masa berlaku, terbit ulang, atau riwayat lengkap.** → Ditambahkan di fase kartu.

## 3. Apa yang TIDAK berubah
- Semua KTA yang sudah terbit **tetap sah dan tetap bisa diverifikasi** (nomor lama tetap dikenal, minimal 12 bulan masa transisi).
- Poin, tier, benefit, leaderboard, dashboard, Pindai Izin 360° — semuanya tetap jalan.
- Tidak ada data lama yang dihapus; sistem baru **menambah**, bukan mengganti.
- Main branch GitHub tidak disentuh — semua kerja di branch `feature/muhdin-smart-identity` untuk direview dulu.

## 4. Delapan Jenis Kartu (peluncuran bertahap)
1. **KTA BPW** — kartu anggota badan usaha perjalanan wisata.
2. **KTA PPIU** — anggota penyelenggara umrah (izin dicek terpisah dari status anggota).
3. **KTA PIHK** — anggota penyelenggara haji khusus (hanya terbit setelah pemeriksaan, bukan karena klaim).
4. **Authorized Person** — kartu orang (direktur/PIC/staff) yang terhubung ke perusahaan anggota; kalau orangnya keluar, afiliasi dimatikan tapi histori tetap.
5. **Professional** — kartu profesional; gelar hanya muncul kalau bukti kompetensi terverifikasi.
6. **Trip Operator Pass** — kartu penugasan untuk perjalanan tertentu, punya masa berlaku mengikuti penugasan.
7. **Event & Partner Pass** — kartu acara dengan QR check-in.
8. **Digital Pilgrim Card** — kartu jamaah; data sensitif (paspor, kontak darurat) **tidak** tampil di halaman publik.

Setiap kartu: nomor unik, token QR unik, status sendiri (aktif/ditinjakan/kedaluwarsa/dicabut), masa berlaku sendiri, riwayat, bisa dicabut & diterbitkan ulang.

## 5. Keputusan yang Perlu Pengesahan Pengurus MUHDIN (ditandai jelas — tidak kami karang)
- [ ] **Format nomor kartu final** (usulan: `MUH-BPW-2026-000001`; nomor lama tetap berlaku).
- [ ] **Kategori keanggotaan & syaratnya** per jenis kartu (aturan organisasi ≠ perizinan pemerintah).
- [ ] **Kebijakan masa berlaku** kartu keanggotaan (berapa tahun, perpanjangan).
- [ ] **Siapa yang boleh menerbitkan vs memeriksa** (pemisahan tugas; daftar nama/petugas).
- [ ] **Tingkat transparansi profil publik perusahaan** (data mana yang boleh tampil).
- [ ] Jalur produksi permanen: tetap SQLite hosting sekarang, atau pindah Prisma Postgres (disarankan sebelum 1.000+ anggota aktif).

## 6. Cara Membaca Kemajuan
- Setiap fase selesai → Anda menerima laporan singkat: apa yang dibangun, file apa yang berubah, hasil ujian, risiko, langkah berikutnya.
- Bukti ujian: jumlah uji lulus, hasil crawl otomatis, dan halaman yang bisa Anda buka sendiri.
- Dokumen teknis lengkap ada di `docs/smart-identity/` di branch fitur.

## 7. Kata-Kata yang Perlu Pahami (istilah sederhana)
- **Credential** = "kartu" digital (bisa banyak per perusahaan/orang).
- **Token QR** = kode rahasia di dalam QR; yang dipindai publik adalah token, bukan nomor urut.
- **Backfill** = mengisi data baru dari data lama **tanpa** mengubah data lama.
- **Migrasi aditif** = hanya menambah tabel/kolom baru; tidak ada penghapusan.
- **Separation of duties** = yang menerbitkan kartu bukan orang yang sama yang memeriksa izinnya.
- **MFA/2FA (TOTP)** = kode 6 detik-detikan dari aplikasi authenticator — wajib untuk peran penerbit/pemeriksa; batas pendaftarannya tampil di banner CMS.

## 8. Bila Terjadi Kejadian Darurat (kebocoran/insiden)
Ikuti prosedur satu halaman **INCIDENT-RESPONSE.md**: deteksi (monitoring & Log
Aktivitas) → kurangi akses (nonaktifkan akun, cabut token QR, rotasi kunci) →
notifikasi (owner/DPO; subjek data bila data pribadi terpapar) → laporan &
pemulihan (restore-test dulu, baru restore backup). Untuk kehilangan
authenticator 2FA ada SOP khusus di dokumen yang sama.
