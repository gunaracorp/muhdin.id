#!/usr/bin/env bash
# smoke-portal.sh — uji hidup portal perusahaan PHASE 3 (T-02k/T-19/SoD).
# Server terpisah: bunx next dev -p 3100. Pemakaian: bash scripts/smoke-portal.sh http://localhost:3100
set -u
BASE="${1:-http://localhost:3100}"
JA=/tmp/smoke3-admin.jar; JS=/tmp/smoke3-staff.jar; JM=/tmp/smoke3-memadmin.jar; JI=/tmp/smoke3-issuer.jar
rm -f "$JA" "$JS" "$JM" "$JI" /tmp/smoke3-out.json
pass=0; fail=0
ok()  { pass=$((pass+1)); echo "✅ $1"; }
bad() { fail=$((fail+1)); echo "❌ $1"; }
code(){ curl -s -o /tmp/smoke3-out.json -w "%{http_code}" "$@"; }

# Login keempat akun + superadmin (pembaca audit)
for u in admin memadmin issuer staff super; do
  c=$(code -c "/tmp/smoke3-$u.jar" -H 'Content-Type: application/json' -d "{\"email\":\"$u@muhdin.web.id\",\"password\":\"muhdin2026\"}" "$BASE/api/auth/login")
  [ "$c" = "200" ] && ok "Login $u 200" || bad "Login $u → $c"
done
JF() { echo "/tmp/smoke3-$1.jar"; }

# Perusahaan staf = perusahaan penugasan AKTIF milik "Staf Portal (uji)"
# (bukan asumsi urutan list perusahaan — urutan list & fixture bisa berbeda).
STAFF_JSON=$(curl -s -b "$(JF admin)" "$BASE/api/identity/company-persons?pageSize=200")
read -r CA SAID SPID <<< "$(echo "$STAFF_JSON" | python3 -c "
import json,sys
rows=json.load(sys.stdin)['rows']
r=[x for x in rows if x['person']['fullName']=='Staf Portal (uji)' and x['status']=='ACTIVE']
print(r[0]['companyId'], r[0]['id'], r[0]['personId']) if r else print('','','')
")"
read -r CB <<< "$(curl -s -b "$(JF admin)" "$BASE/api/identity/companies?pageSize=100" | python3 -c "
import json,sys
rows=json.load(sys.stdin)['rows']
r=[x for x in rows if x['id']!='$CA']
print(r[0]['id'] if r else '')
")"
[ -n "$CA" ] && ok "P-0 Perusahaan staf teridentifikasi (penugasan $SAID)" || bad "P-0 Penugasan staf tidak ditemukan"

# --- P-1: COMPANY_STAFF membaca portal perusahaan sendiri → 200 ---
c=$(code -b "$(JF staff)" "$BASE/api/portal/companies/$CA/overview")
[ "$c" = "200" ] && ok "P-1 staff baca portal perusahaan sendiri → 200 (T-02a)" || bad "P-1 → $c"

# --- P-2 (T-19): staff membaca perusahaan lain → 403 + teraudit ---
c=$(code -b "$(JF staff)" "$BASE/api/portal/companies/$CB/overview")
[ "$c" = "403" ] && ok "P-2 staff baca perusahaan lain → 403 (T-19)" || bad "P-2 → $c (harus 403)"
sleep 1
aud=$(curl -s -b "$(JF super)" "$BASE/api/audit?take=200" | grep -c "PORTAL_ACCESS_DENIED")
[ "${aud:-0}" -ge 1 ] && ok "P-2b Pelanggaran teraudit (PORTAL_ACCESS_DENIED, dibaca SUPER_ADMIN)" || bad "P-2b tidak ada audit pelanggaran"

# --- P-3 (SoD): memadmin mengusulkan lalu menyetujui sendiri → 403 ---
c=$(code -b "$(JF memadmin)" -H 'Content-Type: application/json' -d "{\"companyId\":\"$CB\",\"personId\":\"$SPID\",\"position\":\"MANAJER\",\"category\":\"OPERASIONAL\"}" "$BASE/api/identity/company-persons")
ASID=$(python3 -c "import json;print(json.load(open('/tmp/smoke3-out.json'))['assignment']['id'])" 2>/dev/null || echo "")
[ "$c" = "201" ] && [ -n "$ASID" ] && ok "P-3a Usulan penugasan dibuat (PENDING_APPROVAL)" || bad "P-3a → $c id=$ASID"
c=$(code -b "$(JF memadmin)" -H 'Content-Type: application/json' -d '{"action":"approve"}' -X PATCH "$BASE/api/identity/company-persons/$ASID")
[ "$c" = "403" ] && ok "P-3b SoD: pengusul menyetujui sendiri → 403" || bad "P-3b → $c (harus 403)"
c=$(code -b "$(JF admin)" -H 'Content-Type: application/json' -d '{"action":"approve"}' -X PATCH "$BASE/api/identity/company-persons/$ASID")
[ "$c" = "200" ] && ok "P-3c ADMIN menyetujui usulan pihak lain → 200" || bad "P-3c → $c"

# --- P-4 (T-02k): akhiri penugasan staf → akses hilang SEKETIKA ---
c=$(code -b "$(JF admin)" -H 'Content-Type: application/json' -d '{"action":"end"}' -X PATCH "$BASE/api/identity/company-persons/$SAID")
[ "$c" = "200" ] && ok "P-4a Penugasan staf diakhiri (ENDED)" || bad "P-4a → $c"
c=$(code -b "$(JF staff)" "$BASE/api/portal/companies/$CA/overview")
[ "$c" = "403" ] && ok "P-4b Staff akses hilang SEKETIKA → 403 (T-02k)" || bad "P-4b → $c (harus 403)"

# --- P-5: issuer (CARD_ISSUER) tetap bisa portal (peran internal) ---
c=$(code -b "$(JF issuer)" "$BASE/api/portal/companies/$CA/overview")
[ "$c" = "200" ] && ok "P-5 CARD_ISSUER baca semua perusahaan → 200" || bad "P-5 → $c"

# --- P-6: regresi jalur lama tetap hidup ---
c=$(code "$BASE/api/cards/verify?no=KTA-2026-00001")
[ "$c" = "200" ] && ok "P-6 Regresi: verify KTA lama → 200" || bad "P-6 → $c"

echo "----- SMOKE PHASE 3: $pass lulus, $fail gagal -----"
rm -f "$JA" "$JS" "$JM" "$JI" /tmp/smoke3-out.json
[ "$fail" = 0 ]
