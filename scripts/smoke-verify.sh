#!/usr/bin/env bash
# smoke-verify.sh — PHASE 4 (M5): halaman & API verifikasi token QR.
# Pemakaian: bash scripts/smoke-verify.sh http://localhost:3100
# Catatan: uji rate limit memakai X-Forwarded-For unik agar IP "nyata" tidak
# kena blocklist adaptif (R-062) dan smoke lain tetap jalan.
set -u
BASE="${1:-http://localhost:3100}"
JA=/tmp/smoke4-admin.jar; JS=/tmp/smoke4-super.jar
rm -f "$JA" "$JS" /tmp/smoke4-out.json
pass=0; fail=0
ok()  { pass=$((pass+1)); echo "✅ $1"; }
bad() { fail=$((fail+1)); echo "❌ $1"; }
code(){ curl -s -o /tmp/smoke4-out.json -w "%{http_code}" "$@"; }

for u in admin super; do
  c=$(code -c "/tmp/smoke4-$u.jar" -H 'Content-Type: application/json' -d "{\"email\":\"$u@muhdin.web.id\",\"password\":\"muhdin2026\"}" "$BASE/api/auth/login")
  [ "$c" = "200" ] && ok "Login $u 200" || bad "Login $u → $c"
done

# Kartu MUH- aktif pertama (bukan bayangan KTA); bila dev DB kosong, terbitkan baru.
CID=$(curl -s -b "$JA" "$BASE/api/credentials?status=ACTIVE&typeCode=PPIU&pageSize=50" | python3 -c "
import json,sys
rows=[r for r in json.load(sys.stdin)['rows'] if r['templateVersion']!='LEGACY-KTA']
print(rows[0]['id'] if rows else '')")
if [ -z "$CID" ]; then
  COMPID=$(curl -s -b "$JA" "$BASE/api/identity/companies?pageSize=1" | python3 -c "import json,sys;print(json.load(sys.stdin)['rows'][0]['id'])")
  CID=$(curl -s -b "$JA" -H 'Content-Type: application/json' -d "{\"holderKind\":\"COMPANY\",\"companyId\":\"$COMPID\",\"typeCode\":\"PPIU\",\"approved\":true,\"withToken\":true}" "$BASE/api/credentials" | python3 -c "import json,sys;print(json.load(sys.stdin)['credential']['id'])")
  ok "V-0b Dev DB kosong — kartu MUH- baru diterbitkan untuk uji"
fi
[ -n "$CID" ] && ok "V-0 Kartu MUH- aktif siap" || bad "V-0 gagal menyiapkan kartu"

# --- V-1: rotasi token (raw sekali-lihat) ---
c=$(code -b "$JA" -H 'Content-Type: application/json' -d '{"action":"rotate"}' -X POST "$BASE/api/credentials/$CID/token")
RAW1=$(python3 -c "import json;print(json.load(open('/tmp/smoke4-out.json'))['raw'])" 2>/dev/null || echo "")
[ "$c" = "200" ] && [ ${#RAW1} -ge 40 ] && ok "V-1 Rotasi token → raw sekali-lihat (${#RAW1} char)" || bad "V-1 → $c"

# --- V-2 (T-12): halaman publik token baru → 200 + status VALID/ACTIVE ---
HTML=$(curl -s -H "X-Forwarded-For: 10.7.0.1" "$BASE/verify/c/$RAW1")
echo "$HTML" | grep -q "VALID\|AKTIF" && ok "V-2 Halaman verifikasi → status VALID/ACTIVE tampil (T-12)" || bad "V-2 halaman tidak menampilkan status"
echo "$HTML" | grep -qi "••" && ok "V-2b Nomor kartu bertopeng (••)" || bad "V-2b nomor tidak bertopeng"
echo "$HTML" | grep -qi "Keanggotaan" && echo "$HTML" | grep -qi "Izin (terpisah" && ok "V-2c Blok Keanggotaan ≠ blok Izin tampil" || bad "V-2c blok tidak lengkap"

# --- V-3: API token → 200 field aman ---
c=$(code -H "X-Forwarded-For: 10.7.0.2" "$BASE/api/verify/token?token=$RAW1")
[ "$c" = "200" ] && ok "V-3 API verifikasi token → 200" || bad "V-3 → $c"

# --- V-4 (T-25): rotasi LAGI → token lama mati di halaman & API ---
c=$(code -b "$JA" -H 'Content-Type: application/json' -d '{"action":"rotate"}' -X POST "$BASE/api/credentials/$CID/token")
RAW2=$(python3 -c "import json;print(json.load(open('/tmp/smoke4-out.json'))['raw'])" 2>/dev/null || echo "")
[ "$c" = "200" ] && ok "V-4a Rotasi kedua → raw2" || bad "V-4a → $c"
c=$(code -H "X-Forwarded-For: 10.7.0.3" "$BASE/api/verify/token?token=$RAW1")
BODY404A=$(cat /tmp/smoke4-out.json)
[ "$c" = "404" ] && ok "V-4b Token lama (API) → 404 (T-25)" || bad "V-4b → $c (harus 404)"
HTML=$(curl -s -H "X-Forwarded-For: 10.7.0.4" "$BASE/verify/c/$RAW1")
echo "$HTML" | grep -q "NOT FOUND" && ok "V-4c Token lama (halaman) → NOT FOUND" || bad "V-4c halaman tidak NOT FOUND"
c=$(code -H "X-Forwarded-For: 10.7.0.5" "$BASE/api/verify/token?token=$RAW2")
[ "$c" = "200" ] && ok "V-4d Token baru tetap 200" || bad "V-4d → $c"

# --- V-5 (T-23): 404 SERAGAM untuk token tak dikenal ---
c=$(code -H "X-Forwarded-For: 10.7.0.6" "$BASE/api/verify/token?token=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")
BODY404B=$(cat /tmp/smoke4-out.json)
[ "$c" = "404" ] && [ "$BODY404A" = "$BODY404B" ] && ok "V-5 Unknown token → 404 body SAMA (anti-enumerasi)" || bad "V-5 → $c body≠"

# --- V-6 (T-23): rate limit → 429 (XFF unik, bucket terpisah) ---
c429=0
for i in $(seq 1 32); do
  r=$(curl -s -o /dev/null -w "%{http_code}" -H "X-Forwarded-For: 10.7.0.99" "$BASE/api/verify/token?token=$RAW2")
  [ "$r" = "429" ] && c429=$((c429+1))
done
[ "$c429" -ge 1 ] && ok "V-6 Melewati 30/menit → 429 muncul ($c429×) (T-23)" || bad "V-6 tidak ada 429"

# --- V-7: audit scan tercatat; token mentah TIDAK tercatat ---
sleep 1
AUD=$(curl -s -b "$JS" "$BASE/api/audit?take=200")
echo "$AUD" | grep -q "VERIFY_TOKEN_SCAN" && ok "V-7a Pemindaian teraudit (VERIFY_TOKEN_SCAN)" || bad "V-7a tidak ada audit scan"
if [ -n "$RAW1" ] && echo "$AUD" | grep -q "$RAW1"; then bad "V-7b RAW TOKEN bocor di audit!"; else ok "V-7b Token mentah tidak pernah dicatat di audit"; fi

# --- V-8: PII tidak ada di KONTEN halaman (skrip/JSON-LD SEO situs global dikecualikan) ---
HTML=$(curl -s -H "X-Forwarded-For: 10.7.0.7" "$BASE/verify/c/$RAW2")
PII=$(echo "$HTML" | python3 -c "
import re,sys
html=sys.stdin.read()
html=re.sub(r'<script[\s\S]*?</script>','',html)  # JSON-LD/SEO situs global bukan bagian halaman verifikasi
hits=re.findall(r'.{0,30}(@|628[0-9]{8,}).{0,30}',html,re.I)
print(hits if hits else 'BERSIH')")
[ "$PII" = "BERSIH" ] && ok "V-8 Tanpa data pribadi/kontak di konten halaman (skrip SEO situs dikecualikan)" || bad "V-8 PII di konten: $PII"

# --- V-9: dual verification — jalur nomor KTA lama tetap jalan (QR PDF lama) ---
c=$(code -H "X-Forwarded-For: 10.7.0.8" "$BASE/api/cards/verify?no=KTA-2026-00001")
[ "$c" = "200" ] && ok "V-9 Verifikasi nomor KTA lama tetap 200 (dual verification)" || bad "V-9 → $c"

echo "----- SMOKE VERIFY (PHASE 4): $pass lulus, $fail gagal -----"
rm -f "$JA" "$JS" /tmp/smoke4-out.json
[ "$fail" = 0 ]
