#!/usr/bin/env bash
# smoke-profile.sh — PHASE 5: Trust Passport 360° (profil publik + transparansi).
# Pemakaian: bash scripts/smoke-profile.sh http://localhost:3100
set -u
BASE="${1:-http://localhost:3100}"
JA=/tmp/smoke5-admin.jar; JS=/tmp/smoke5-super.jar
rm -f "$JA" "$JS" /tmp/smoke5-out.json
pass=0; fail=0
ok()  { pass=$((pass+1)); echo "✅ $1"; }
bad() { fail=$((fail+1)); echo "❌ $1"; }
code(){ curl -s -o /tmp/smoke5-out.json -w "%{http_code}" "$@"; }

for u in admin super; do
  c=$(code -c "/tmp/smoke5-$u.jar" -H 'Content-Type: application/json' -d "{\"email\":\"$u@muhdin.web.id\",\"password\":\"muhdin2026\"}" "$BASE/api/auth/login")
  [ "$c" = "200" ] && ok "T-0 Login $u 200" || bad "T-0 Login $u → $c"
done

SLUG=$(curl -s -b "$JA" "$BASE/api/identity/companies?pageSize=1" | python3 -c "import json,sys;print(json.load(sys.stdin)['rows'][0]['slug'])")
COMPID=$(curl -s -b "$JA" "$BASE/api/identity/companies?pageSize=1" | python3 -c "import json,sys;print(json.load(sys.stdin)['rows'][0]['id'])")
[ -n "$SLUG" ] && ok "T-1 Perusahaan uji: $SLUG" || bad "T-1 tidak ada perusahaan"

# Siapkan lisensi VERIFIED pada perusahaan uji (endpoint POST lisensi belum ada —
# pembuatan lewat DB dev; verifikasi level tetap diuji lewat HTTP).
bun -e "const{PrismaClient}=require('@prisma/client');const d=new PrismaClient();(async()=>{const ex=await d.companyLicense.findFirst({where:{companyId:'$COMPID'},orderBy:{createdAt:'desc'}});if(ex){await d.companyLicense.update({where:{id:ex.id},data:{verifyStatus:'VERIFIED',checkedBy:'Petugas Smoke 5',lastCheckedAt:new Date(),source:'registry-ppi-u'}});console.log('lisensi diperbarui');}else{await d.companyLicense.create({data:{companyId:'$COMPID',type:'PPIU',number:'UJI-SMOKE-5-0099',verifyStatus:'VERIFIED',checkedBy:'Petugas Smoke 5',lastCheckedAt:new Date(),source:'registry-ppi-u',issuedBy:'Kemenag'}});console.log('lisensi dibuat');}await d.\$disconnect()})()" >/dev/null 2>&1 && ok "T-1b Lisensi VERIFIED siap (Pindai Izin 360°)" || bad "T-1b setup lisensi gagal"

# T-2: API publik profil → 200 + level verifikasi + blok terpisah
c=$(code "$BASE/api/company/$SLUG/profile")
python3 -c "import json;d=json.load(open('/tmp/smoke5-out.json'));assert d['verification']['overall']['level']=='VERIFIED';assert d['verification']['licenses']['officer']=='Petugas Smoke 5'" 2>/dev/null \
  && ok "T-2 API profil → VERIFIED + petugas/sumber/waktu izin tercatat" || bad "T-2 → $c"

# T-3: halaman SSR → 200 + header + label verifikasi + dua blok terpisah
HTML=$(curl -s "$BASE/company/$SLUG")
echo "$HTML" | grep -q "Trust Passport 360°" && ok "T-3a Halaman publik 200 + header Trust Passport" || bad "T-3a"
echo "$HTML" | grep -q "Verified by MUHDIN" && ok "T-3b Label Verified by MUHDIN tampil" || bad "T-3b"
echo "$HTML" | grep -q "Keanggotaan" && echo "$HTML" | grep -q "Izin Usaha" && ok "T-3c Blok Keanggotaan & Izin tampil terpisah" || bad "T-3c"
echo "$HTML" | grep -q "Pindai Izin 360°" && ok "T-3d Tautan Pindai Izin 360° ada" || bad "T-3d"

# T-4: PATCH admin — isi about + matikan lisensi → blok izin HILANG dari halaman
c=$(code -b "$JA" -H 'Content-Type: application/json' -X PATCH -d '{"about":"Profil uji smoke PHASE 5","show":{"licenses":false}}' "$BASE/api/company/$SLUG/profile")
[ "$c" = "200" ] && ok "T-4a PATCH admin (about + show.licenses=false) → 200" || bad "T-4a → $c"
HTML=$(curl -s "$BASE/company/$SLUG")
echo "$HTML" | grep -q "Profil uji smoke PHASE 5" && ok "T-4b about tampil di halaman" || bad "T-4b"
echo "$HTML" | grep -q "Izin Usaha" && bad "T-4c izin MASIH tampil (harus hilang)" || ok "T-4c Blok izin hilang sesuai transparansi"

# T-5: PATCH parsial — kirim hanya show → about TIDAK terhapus; izin muncul lagi
c=$(code -b "$JA" -H 'Content-Type: application/json' -X PATCH -d '{"show":{"licenses":true}}' "$BASE/api/company/$SLUG/profile")
python3 -c "import json;d=json.load(open('/tmp/smoke5-out.json'));assert d['show']['licenses'] is True and 'publishedAt' in d" 2>/dev/null && ok "T-5a PATCH parsial show → 200 + publishedAt" || bad "T-5a → $c"
HTML=$(curl -s "$BASE/company/$SLUG")
echo "$HTML" | grep -q "Profil uji smoke PHASE 5" && echo "$HTML" | grep -q "Izin Usaha" && ok "T-5b About TETAP ada & izin kembali (PATCH parsial aman)" || bad "T-5b PATCH parsial merusak"

# T-6: audit PROFILE_UPDATED (butuh Super Admin) + transparansi tercatat
sleep 1
AUD=$(curl -s -b "$JS" "$BASE/api/audit?take=50")
echo "$AUD" | grep -q "PROFILE_UPDATED" && ok "T-6a Perubahan profil teraudit (PROFILE_UPDATED)" || bad "T-6a tidak ada audit"
echo "$AUD" | grep -q "transparansi" && ok "T-6b Detail audit memuat tingkat transparansi" || bad "T-6b"

# T-7: role lain → PATCH ditolak (tanpa login)
c=$(code -H 'Content-Type: application/json' -X PATCH -d '{"about":"hack"}' "$BASE/api/company/$SLUG/profile")
[ "$c" = "401" ] && ok "T-7 Tanpa login PATCH → 401" || bad "T-7 → $c"

# T-8: slug tak dikenal → API 404 & halaman 404
c=$(code "$BASE/api/company/tidak-ada-xyz/profile")
[ "$c" = "404" ] && ok "T-8a API slug tak dikenal → 404" || bad "T-8a → $c"
c=$(code "$BASE/company/tidak-ada-xyz")
[ "$c" = "404" ] && ok "T-8b Halaman slug tak dikenal → 404" || bad "T-8b → $c"

# T-9: nomor lisensi bertopeng di halaman & API (tanpa nomor penuh)
HTML=$(curl -s "$BASE/company/$SLUG")
echo "$HTML" | grep -q "UJI-SMOKE-5-0099" && bad "T-9 nomor lisensi PENUH bocor!" || ok "T-9a Nomor lisensi tidak tampil penuh di halaman"
echo "$HTML" | grep -q "•" && ok "T-9b Nomor bertopeng (••) tampil" || bad "T-9b"

echo "----- SMOKE PROFILE (PHASE 5): $pass lulus, $fail gagal -----"
rm -f "$JA" "$JS" /tmp/smoke5-out.json
[ "$fail" = 0 ]
