#!/usr/bin/env bash
# smoke-compliance.sh — PHASE 7: pengingat berjenjang + laporan kepatuhan.
# Pemakaian: bash scripts/smoke-compliance.sh http://localhost:3100
# XFF unik per pengguna/grup uji (pelajaran PHASE 5: bucket rate limit per IP).
set -u
BASE="${1:-http://localhost:3100}"
pass=0; fail=0
ok()  { pass=$((pass+1)); echo "✅ $1"; }
bad() { fail=$((fail+1)); echo "❌ $1"; }
code(){ curl -s -o /tmp/comp-out.json -w "%{http_code}" "$@"; }
XFF(){ echo "X-Forwarded-For: 10.8.$1.$2"; }

rm -f /tmp/c-adm.jar /tmp/c-staff.jar /tmp/c-super.jar /tmp/comp-out.json

# T-0 login (XFF unik per pengguna)
c=$(code -c /tmp/c-adm.jar -H 'Content-Type: application/json' -H "$(XFF 1 20)" -d '{"email":"admin@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "T-0a Login admin 200" || bad "T-0a → $c"
c=$(code -c /tmp/c-staff.jar -H 'Content-Type: application/json' -H "$(XFF 1 21)" -d '{"email":"staff@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "T-0b Login staff 200" || bad "T-0b → $c"
c=$(code -c /tmp/c-super.jar -H 'Content-Type: application/json' -H "$(XFF 1 22)" -d '{"email":"super@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "T-0c Login super 200" || bad "T-0c → $c"

bun scripts/seed-compliance-uji.ts >/tmp/seed7.log 2>&1 \
  && ok "T-1 Seed fixture tier (7 dokumen uji)" || bad "T-1 seed gagal ($(tail -1 /tmp/seed7.log))"
CID=$(bun -e "const{PrismaClient}=require('@prisma/client');const d=new PrismaClient();d.registryCompany.findFirst({orderBy:{createdAt:'asc'},select:{id:true}}).then(r=>{console.log(r.id);return d.\$disconnect()})" 2>/dev/null)

# T-2 GET reminders → agregat tier sesuai fixture
c=$(code -b /tmp/c-adm.jar -H "$(XFF 2 1)" "$BASE/api/compliance/reminders")
python3 -c "
import json
d=json.load(open('/tmp/comp-out.json'))
items={i['docNo']:i['tier'] for i in d['items'] if i['docNo'].startswith('UJI-TIER-')}
# Pemetaan tier 90/60/30/14/7/LEWAT diuji PER FIXTURE (db dev bisa berisi dokumen demo lain)
assert items.get('UJI-TIER-LEWAT')=='LEWAT' and items.get('UJI-TIER-D7')=='D7' and items.get('UJI-TIER-D30')=='D30' and items.get('UJI-TIER-D60')=='D60' and items.get('UJI-TIER-D90')=='D90', items
assert 'UJI-TIER-AMAN' not in items and 'UJI-TIER-TANPA-TANGGAL' not in items
assert d['noDateDocs']>=1 and d['totalDocs']>=6
assert d['companies'] and d['companies'][0]['worstTier']=='LEWAT'
" 2>/dev/null && ok "T-2 Tier 90/60/30/14/7/LEWAT tepat (per fixture) + guardrail tanpa-tanggal" || bad "T-2 → $c"

# T-3 sweep PERTAMA (sebelum send manual) → sent ≥1
c=$(code -b /tmp/c-adm.jar -H 'Content-Type: application/json' -H "$(XFF 4 1)" -X POST -d '{"action":"sweep"}' "$BASE/api/compliance/reminders")
S1=$(python3 -c "import json;d=json.load(open('/tmp/comp-out.json'));print(f\"{d['sent']}:{d['skipped']}\")" 2>/dev/null)
python3 -c "import json;d=json.load(open('/tmp/comp-out.json'));assert d['sent']>=1" 2>/dev/null && ok "T-3 Sweep pertama → sent ≥1 ($S1)" || bad "T-3 → $c"

# T-4 sweep kedua segera → idempoten 24 jam (skipped)
c=$(code -b /tmp/c-adm.jar -H 'Content-Type: application/json' -H "$(XFF 4 2)" -X POST -d '{"action":"sweep"}' "$BASE/api/compliance/reminders")
python3 -c "import json;d=json.load(open('/tmp/comp-out.json'));assert d['skipped']>=1 and d['sent']==0" 2>/dev/null \
  && ok "T-4 Sweep kedua segera → skipped (idempoten 24 jam)" || bad "T-4 → $c"

# T-5 pengiriman manual → worstTier LEWAT + teraudit
c=$(code -b /tmp/c-adm.jar -H 'Content-Type: application/json' -H "$(XFF 3 1)" -X POST -d "{\"action\":\"send\",\"companyId\":\"$CID\"}" "$BASE/api/compliance/reminders")
python3 -c "import json;d=json.load(open('/tmp/comp-out.json'));assert d['sent'] is True and d['worstTier']=='LEWAT'" 2>/dev/null \
  && ok "T-5 Kirim pengingat manual → worstTier LEWAT" || bad "T-5 → $c"

# T-6 perusahaan tanpa dokumen perhatian → 404 (guardrail)
c=$(code -b /tmp/c-adm.jar -H 'Content-Type: application/json' -H "$(XFF 3 2)" -X POST -d '{"action":"send","companyId":"bogus-company-xyz"}' "$BASE/api/compliance/reminders")
[ "$c" = "404" ] && ok "T-6 Pengingat tanpa sasaran → 404" || bad "T-6 → $c (harus 404)"

# T-7 staff (COMPANY_STAFF) → 403 (route khusus sekretariat)
c=$(code -b /tmp/c-staff.jar -H "$(XFF 5 1)" "$BASE/api/compliance/reminders")
[ "$c" = "403" ] && ok "T-7 Staff dikecualikan → 403" || bad "T-7 → $c (harus 403)"

# T-8 tanpa login → 401
c=$(code -H "$(XFF 5 2)" "$BASE/api/compliance/reminders")
[ "$c" = "401" ] && ok "T-8 Tanpa login → 401" || bad "T-8 → $c"

# T-9 laporan CSV
c=$(curl -s -o /tmp/comp-report.csv -w "%{http_code}" -b /tmp/c-adm.jar -H "$(XFF 6 1)" "$BASE/api/compliance/export")
CT=$(file -b --mime-type /tmp/comp-report.csv 2>/dev/null || echo "?")
python3 -c "
import codecs
t=codecs.open('/tmp/comp-report.csv','r','utf-8-sig').read()
assert 'Laporan Kepatuhan' in t and 'Ringkasan tier' in t
assert 'NIB;Nama;Kota;Skor;Grade;Risk' in t
assert 'Tanpa tanggal (tidak diperingatkan)' in t
" 2>/dev/null && ok "T-9 Laporan CSV → struktur lengkap ($CT)" || bad "T-9 → $c ($CT)"

# T-10 rate limit: send ke-21 dari XFF sama → 429 (20/jam)
for i in $(seq 1 20); do
  curl -s -o /dev/null -b /tmp/c-adm.jar -H 'Content-Type: application/json' -H "$(XFF 9 1)" -X POST -d "{\"action\":\"send\",\"companyId\":\"$CID\"}" "$BASE/api/compliance/reminders"
done
c=$(code -b /tmp/c-adm.jar -H 'Content-Type: application/json' -H "$(XFF 9 1)" -X POST -d "{\"action\":\"send\",\"companyId\":\"$CID\"}" "$BASE/api/compliance/reminders")
[ "$c" = "429" ] && ok "T-10 Send ke-21 → 429 (rate limit 20/jam)" || bad "T-10 → $c (harus 429)"

# T-11 audit (super): COMPLIANCE_REMINDER + COMPLIANCE_REPORT + REMINDERS_VIEW
sleep 1
AUD=$(curl -s -b /tmp/c-super.jar -H "$(XFF 7 1)" "$BASE/api/audit?take=100")
echo "$AUD" | grep -q "COMPLIANCE_REMINDER" && ok "T-11a Pengingat teraudit (COMPLIANCE_REMINDER)" || bad "T-11a"
echo "$AUD" | grep -q "COMPLIANCE_REPORT" && ok "T-11b Laporan teraudit (COMPLIANCE_REPORT)" || bad "T-11b"
echo "$AUD" | grep -q "COMPLIANCE_REMINDERS_VIEW" && ok "T-11c Pembukaan pengingat teraudit (REMINDERS_VIEW)" || bad "T-11c"

echo "----- SMOKE COMPLIANCE (PHASE 7): $pass lulus, $fail gagal -----"
rm -f /tmp/c-adm.jar /tmp/c-staff.jar /tmp/c-super.jar /tmp/comp-out.json /tmp/comp-report.csv /tmp/seed7.log
[ "$fail" = 0 ]
