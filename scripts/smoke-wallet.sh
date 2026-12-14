#!/usr/bin/env bash
# smoke-wallet.sh — PHASE 6: Digital Wallet (holder carousel + pengajuan + isolasi).
# Pemakaian: bash scripts/smoke-wallet.sh http://localhost:3100
# Pelajaran PHASE 5: login beruntun → XFF unik per pengguna agar bucket terpisah
# dan blocklist adaptif tidak mengunci IP smoke.
set -u
BASE="${1:-http://localhost:3100}"
pass=0; fail=0
ok()  { pass=$((pass+1)); echo "✅ $1"; }
bad() { fail=$((fail+1)); echo "❌ $1"; }
code(){ curl -s -o /tmp/wallet-out.json -w "%{http_code}" "$@"; }
XFF(){ echo "X-Forwarded-For: 10.9.$1.$2"; }

rm -f /tmp/w-adm.jar /tmp/w-staff.jar /tmp/w-super.jar /tmp/wallet-out.json

# T-0 login (XFF unik per pengguna)
c=$(code -c /tmp/w-adm.jar -H 'Content-Type: application/json' -H "$(XFF 1 10)" -d '{"email":"admin@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "T-0a Login admin 200" || bad "T-0a → $c"
c=$(code -c /tmp/w-staff.jar -H 'Content-Type: application/json' -H "$(XFF 1 11)" -d '{"email":"staff@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "T-0b Login staff 200" || bad "T-0b → $c"
c=$(code -c /tmp/w-super.jar -H 'Content-Type: application/json' -H "$(XFF 1 12)" -d '{"email":"super@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "T-0c Login super 200" || bad "T-0c → $c"

# Perusahaan milik STAFF (fixture: person-staff-uji di perusahaan pertama —
# /api/identity/companies mengurutkan desc, jadi ditentukan via DB, bukan rows[0])
C1=$(bun -e "const{PrismaClient}=require('@prisma/client');const d=new PrismaClient();d.companyPerson.findFirst({where:{personId:'person-staff-uji'},select:{companyId:true}}).then(r=>{console.log(r?r.companyId:'');return d.\$disconnect()})" 2>/dev/null)
C2=$(curl -s -b /tmp/w-adm.jar -H "$(XFF 2 1)" "$BASE/api/identity/companies?pageSize=20" | python3 -c "
import json,sys
rows=json.load(sys.stdin)['rows']
print(next((r['id'] for r in rows if r['id']!='$C1'),''))")
[ -n "$C1" ] && ok "T-1 Perusahaan uji: ${C1:0:8}… (kedua: ${C2:0:8}…)" || bad "T-1 staff company tidak ditemukan"

# T-2 GET wallet admin → struktur lengkap
c=$(code -b /tmp/w-adm.jar -H "$(XFF 2 2)" "$BASE/api/wallet/$C1")
python3 -c "import json;d=json.load(open('/tmp/wallet-out.json'));assert d['cards'] and all(k in d for k in ('history','requests','notifications'));assert all(set(('cardNo','typeCode','status','holderName'))<=set(c) for c in d['cards'])" 2>/dev/null \
  && ok "T-2 Wallet admin → 200 + kartu holder + histori/notifikasi/permintaan" || bad "T-2 → $c"
CARDS=$(python3 -c "import json;print(len(json.load(open('/tmp/wallet-out.json'))['cards']))")
ok "T-2b Kartu holder: $CARDS"
CARD_ID=$(python3 -c "import json;print(json.load(open('/tmp/wallet-out.json'))['cards'][0]['id'])")
CARD_NO=$(python3 -c "import json;print(json.load(open('/tmp/wallet-out.json'))['cards'][0]['cardNo'])")

# T-3 staff pada perusahaan yang DITUGASKAN → 200
c=$(code -b /tmp/w-staff.jar -H "$(XFF 2 3)" "$BASE/api/wallet/$C1")
[ "$c" = "200" ] && ok "T-3 Staff (penugasan aktif) membuka wallet → 200" || bad "T-3 → $c"

# T-4 staff pada perusahaan LAIN → 403 + audit PORTAL_DENIED
if [ -n "$C2" ]; then
  c=$(code -b /tmp/w-staff.jar -H "$(XFF 2 4)" "$BASE/api/wallet/$C2")
  [ "$c" = "403" ] && ok "T-4 Staff perusahaan lain → 403 (T-19)" || bad "T-4 → $c (harus 403)"
else
  c=$(code -b /tmp/w-staff.jar -H "$(XFF 2 4)" "$BASE/api/wallet/company-palsu-xyz")
  [ "$c" = "404" ] || [ "$c" = "403" ] && ok "T-4 Perusahaan tidak ada → 403/404" || bad "T-4 → $c"
fi

# T-5 tanpa login → 401
c=$(code -H "$(XFF 2 5)" "$BASE/api/wallet/$C1")
[ "$c" = "401" ] && ok "T-5 Tanpa login → 401" || bad "T-5 → $c"

# T-6 POST pengajuan RENEWAL (admin, kartu holder pertama)
c=$(code -b /tmp/w-adm.jar -H 'Content-Type: application/json' -H "$(XFF 3 1)" -X POST -d "{\"credentialId\":\"$CARD_ID\",\"kind\":\"RENEWAL\",\"note\":\"uji smoke masa habis\"}" "$BASE/api/wallet/$C1/requests")
python3 -c "import json;d=json.load(open('/tmp/wallet-out.json'));assert d['submitted'] is True and d['cardNo']=='$CARD_NO'" 2>/dev/null \
  && ok "T-6 Ajukan perpanjangan → submitted + cardNo benar" || bad "T-6 → $c"

# T-7 muncul di daftar pengajuan menunggu
c=$(code -b /tmp/w-adm.jar -H "$(XFF 3 2)" "$BASE/api/wallet/$C1")
python3 -c "import json;d=json.load(open('/tmp/wallet-out.json'));assert any(r['kind']=='RENEWAL' and r['cardNo']=='$CARD_NO' for r in d['requests'])" 2>/dev/null \
  && ok "T-7 Pengajuan tampil di antrean menunggu" || bad "T-7 → $c"

# T-8 kind tak dikenal → 400
c=$(code -b /tmp/w-adm.jar -H 'Content-Type: application/json' -H "$(XFF 3 3)" -X POST -d "{\"credentialId\":\"$CARD_ID\",\"kind\":\"HACK\"}" "$BASE/api/wallet/$C1/requests")
[ "$c" = "400" ] && ok "T-8 Jenis tak dikenal → 400" || bad "T-8 → $c"

# T-9 kartu bogus → 404
c=$(code -b /tmp/w-adm.jar -H 'Content-Type: application/json' -H "$(XFF 3 4)" -X POST -d '{"credentialId":"bogus-id-xyz","kind":"LOST"}' "$BASE/api/wallet/$C1/requests")
[ "$c" = "404" ] && ok "T-9 Kartu tidak ada → 404" || bad "T-9 → $c"

# T-10 kartu NON-holder → 403 (pilih credential perusahaan lain bila ada)
OTHER=$(curl -s -b /tmp/w-adm.jar -H "$(XFF 3 5)" "$BASE/api/credentials?pageSize=50" | python3 -c "
import json,sys
rows=json.load(sys.stdin).get('rows',[])
tgt=[r['id'] for r in rows if r.get('companyId') and r['companyId']!='$C1']
print(tgt[0] if tgt else '')")
if [ -n "$OTHER" ]; then
  c=$(code -b /tmp/w-adm.jar -H 'Content-Type: application/json' -H "$(XFF 3 6)" -X POST -d "{\"credentialId\":\"$OTHER\",\"kind\":\"LOST\"}" "$BASE/api/wallet/$C1/requests")
  [ "$c" = "403" ] && ok "T-10 Kartu bukan milik holder → 403" || bad "T-10 → $c (harus 403)"
else
  ok "T-10 (tanpa kartu perusahaan lain di DB dev — dilewati)"
fi

# T-11 rate limit 10/jam → pengajuan ke-11 dari XFF sama → 429
for i in $(seq 1 10); do
  curl -s -o /dev/null -b /tmp/w-adm.jar -H 'Content-Type: application/json' -H "$(XFF 9 1)" -X POST -d "{\"credentialId\":\"$CARD_ID\",\"kind\":\"REISSUE\",\"note\":\"spam $i\"}" "$BASE/api/wallet/$C1/requests"
done
c=$(code -b /tmp/w-adm.jar -H 'Content-Type: application/json' -H "$(XFF 9 1)" -X POST -d "{\"credentialId\":\"$CARD_ID\",\"kind\":\"REISSUE\"}" "$BASE/api/wallet/$C1/requests")
[ "$c" = "429" ] && ok "T-11 Pengajuan ke-11 → 429 (rate limit 10/jam)" || bad "T-11 → $c (harus 429)"

# T-12 admin memproses (PATCH status = simulasi tanggapan LOST) → antrean bersih
c=$(code -b /tmp/w-adm.jar -H 'Content-Type: application/json' -H "$(XFF 4 1)" -X PATCH -d '{"status":"SUSPENDED","note":"tindak lanjut laporan"}' "$BASE/api/credentials/$CARD_ID")
[ "$c" = "200" ] && ok "T-12a Admin memproses kartu (SUSPENDED) → 200" || bad "T-12a → $c"
c=$(code -b /tmp/w-adm.jar -H "$(XFF 4 2)" "$BASE/api/wallet/$C1")
python3 -c "import json;d=json.load(open('/tmp/wallet-out.json'));assert not any(r['cardNo']=='$CARD_NO' for r in d['requests'])" 2>/dev/null \
  && ok "T-12b Pengajuan tanda diproses (hilang dari antrean)" || bad "T-12b masih di antrean"
curl -s -o /dev/null -b /tmp/w-adm.jar -H 'Content-Type: application/json' -H "$(XFF 4 3)" -X PATCH -d '{"status":"ACTIVE","note":"pulihkan uji"}' "$BASE/api/credentials/$CARD_ID"

# T-13 PDF kartu (endpoint PHASE 2) dari wallet
c=$(curl -s -o /tmp/wallet-pdf.bin -w "%{http_code}" -b /tmp/w-adm.jar -H "$(XFF 4 4)" "$BASE/api/credentials/$CARD_ID/pdf")
CT=$(file -b --mime-type /tmp/wallet-pdf.bin 2>/dev/null || echo "?")
[ "$c" = "200" ] && [ "$CT" = "application/pdf" ] && ok "T-13 Unduh PDF kartu → 200 application/pdf" || bad "T-13 → $c ($CT)"

# T-14 audit wallet (super): WALLET_VIEW + WALLET_REQUEST + PORTAL_DENIED
sleep 1
AUD=$(curl -s -b /tmp/w-super.jar -H "$(XFF 5 1)" "$BASE/api/audit?take=100")
echo "$AUD" | grep -q "WALLET_VIEW" && ok "T-14a Wallet dibuka teraudit (WALLET_VIEW)" || bad "T-14a tidak ada audit"
echo "$AUD" | grep -q "WALLET_REQUEST" && ok "T-14b Pengajuan teraudit (WALLET_REQUEST)" || bad "T-14b"
echo "$AUD" | grep -q "PORTAL_DENIED" && ok "T-14c Pelanggaran akses teraudit (PORTAL_DENIED)" || bad "T-14c"

echo "----- SMOKE WALLET (PHASE 6): $pass lulus, $fail gagal -----"
rm -f /tmp/w-adm.jar /tmp/w-staff.jar /tmp/w-super.jar /tmp/wallet-out.json /tmp/wallet-pdf.bin
[ "$fail" = 0 ]
