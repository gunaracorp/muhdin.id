#!/usr/bin/env bash
# smoke-benefit.sh — PHASE 8: loyalty taut Credential + partner discount +
# directory B2B + verifikasi Academy↔Certificate (integrasi engine existing).
# Pemakaian: bash scripts/smoke-benefit.sh http://localhost:3100
set -u
BASE="${1:-http://localhost:3100}"
pass=0; fail=0
ok()  { pass=$((pass+1)); echo "✅ $1"; }
bad() { fail=$((fail+1)); echo "❌ $1"; }
code(){ curl -s -o /tmp/bn-out.json -w "%{http_code}" "$@"; }
XFF(){ echo "X-Forwarded-For: 10.9.$1.$2"; }

rm -f /tmp/bn-adm.jar /tmp/bn-staff.jar /tmp/bn-super.jar /tmp/bn-out.json

# T-0 login (XFF unik per pengguna)
c=$(code -c /tmp/bn-adm.jar -H 'Content-Type: application/json' -H "$(XFF 1 20)" -d '{"email":"admin@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "T-0a Login admin 200" || bad "T-0a → $c"
c=$(code -c /tmp/bn-staff.jar -H 'Content-Type: application/json' -H "$(XFF 1 21)" -d '{"email":"staff@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "T-0b Login staff 200" || bad "T-0b → $c"
c=$(code -c /tmp/bn-super.jar -H 'Content-Type: application/json' -H "$(XFF 1 22)" -d '{"email":"super@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "T-0c Login super 200" || bad "T-0c → $c"

bun scripts/seed-benefit-uji.ts >/tmp/seed8.log 2>&1 && ok "T-1 Seed fixture benefit (kartu/credential/merchant/benefit/sertifikat)" || bad "T-1 seed gagal ($(tail -2 /tmp/seed8.log))"

# T-2 loyalty via Credential PERSON (taut jalur email member)
c=$(code -b /tmp/bn-adm.jar -H "$(XFF 2 1)" "$BASE/api/benefit/loyalty?cardNo=MUH-PROF-2026-800001")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));assert d['linked'] is True and d['card']['points']==500 and d['card']['tier']=='KLASIK' and d['card']['cardNo']=='KTA-2026-90001'" 2>/dev/null \
  && ok "T-2 Loyalty via credential PERSON (email→member) → 500 poin KLASIK" || bad "T-2 → $c"

# T-3 loyalty via Credential COMPANY (taut legacyCardId)
c=$(code -b /tmp/bn-adm.jar -H "$(XFF 2 2)" "$BASE/api/benefit/loyalty?cardNo=MUH-BPW-2026-800002")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));assert d['linked'] is True and d['card']['cardNo']=='KTA-2026-90002' and d['card']['points']==200" 2>/dev/null \
  && ok "T-3 Loyalty via credential COMPANY (legacyCardId) → 200 poin" || bad "T-3 → $c"

# T-4 earn +50 (endpoint admin existing) → ledger append-only balanceAfter benar
CID=$(curl -s -b /tmp/bn-adm.jar -H "$(XFF 3 1)" "$BASE/api/cards?no=KTA-2026-90001" | python3 -c "import json,sys;print(json.load(sys.stdin)['card']['id'])" 2>/dev/null)
c=$(code -b /tmp/bn-adm.jar -H 'Content-Type: application/json' -H "$(XFF 3 2)" -X PATCH -d "{\"action\":\"adjust-points\",\"cardId\":\"$CID\",\"delta\":50,\"note\":\"uji earn P8\"}" "$BASE/api/cards")
c=$(code -b /tmp/bn-adm.jar -H "$(XFF 3 3)" "$BASE/api/benefit/loyalty?cardNo=MUH-PROF-2026-800001")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));l=d['ledger'][0];assert d['card']['points']==550 and l['delta']==50 and l['balanceAfter']==550 and l['reason']=='ADMIN'" 2>/dev/null \
  && ok "T-4 Earn +50 → saldo 550, ledger ADMIN balanceAfter=550 (audit-friendly)" || bad "T-4 → $c"

# T-5 tebus merchant via nomor Credential → berhasil TANPA memotong poin (tier gate)
MID=$(curl -s -b /tmp/bn-adm.jar -H "$(XFF 4 1)" "$BASE/api/b2b/directory?category=KULINER" | python3 -c "import json,sys;print(json.load(sys.stdin)['items'][0]['id'])" 2>/dev/null)
c=$(code -b /tmp/bn-adm.jar -H 'Content-Type: application/json' -H "$(XFF 4 2)" -X POST -d "{\"merchantId\":\"$MID\",\"cardNo\":\"MUH-PROF-2026-800001\"}" "$BASE/api/merchants/redeem")
c=$(code -b /tmp/bn-adm.jar -H "$(XFF 4 3)" "$BASE/api/benefit/loyalty?cardNo=MUH-PROF-2026-800001")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));assert d['card']['points']==550" 2>/dev/null \
  && ok "T-5 Tebus merchant via credential OK — poin utuh 550 (diskon ≠ biaya poin)" || bad "T-5 → $c"

# T-6 tebus merchant tier PLATINUM dengan kartu KLASIK → ditolak
MID2=$(curl -s -b /tmp/bn-adm.jar -H "$(XFF 5 1)" "$BASE/api/b2b/directory?tier=PLATINUM" | python3 -c "import json,sys;print(json.load(sys.stdin)['items'][0]['id'])" 2>/dev/null)
c=$(code -b /tmp/bn-adm.jar -H 'Content-Type: application/json' -H "$(XFF 5 2)" -X POST -d "{\"merchantId\":\"$MID2\",\"cardNo\":\"MUH-PROF-2026-800001\"}" "$BASE/api/merchants/redeem")
[ "$c" = "400" ] && ok "T-6 Tier gate: KLASIK tebus PLATINUM → 400" || bad "T-6 → $c (harus 400)"

# T-7 tebus BENEFIT (pointsCost 100) via credential → poin terpotong via ledger
BID=$(curl -s -b /tmp/bn-adm.jar -H "$(XFF 6 1)" "$BASE/api/benefits" | python3 -c "
import json,sys
d=json.load(sys.stdin)
rows=d['rows'] if isinstance(d,dict) else d
print([r for r in rows if r.get('title')=='UJI Diskon Hotel Makkah'][0]['id'])" 2>/dev/null)
c=$(code -b /tmp/bn-adm.jar -H 'Content-Type: application/json' -H "$(XFF 6 2)" -X POST -d "{\"benefitId\":\"$BID\",\"cardNo\":\"MUH-PROF-2026-800001\"}" "$BASE/api/benefits/redeem")
c=$(code -b /tmp/bn-adm.jar -H "$(XFF 6 3)" "$BASE/api/benefit/loyalty?cardNo=MUH-PROF-2026-800001")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));l=d['ledger'][0];assert d['card']['points']==450 and l['delta']==-100 and l['reason']=='REDEEM' and l['balanceAfter']==450" 2>/dev/null \
  && ok "T-7 Tebus benefit via credential → poin 450, ledger REDEEM -100 (audit-friendly)" || bad "T-7 → $c"

# T-8 credential SUSPENDED → tidak dapat MENGGUNAKAN benefit (403), poin tetap terbaca
c=$(code -b /tmp/bn-adm.jar -H 'Content-Type: application/json' -H "$(XFF 7 1)" -X POST -d "{\"merchantId\":\"$MID\",\"cardNo\":\"MUH-PROF-2026-800003\"}" "$BASE/api/merchants/redeem")
[ "$c" = "403" ] && ok "T-8a Redeem via credential SUSPENDED → 403" || bad "T-8a → $c (harus 403)"
c=$(code -b /tmp/bn-adm.jar -H "$(XFF 7 2)" "$BASE/api/benefit/loyalty?cardNo=MUH-PROF-2026-800003")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));assert d['linked'] is True and d['card']['points']==450" 2>/dev/null \
  && ok "T-8b Poin credential SUSPENDED tetap terbaca (poin ≠ izin; 450 setelah T-4/T-7)" || bad "T-8b → $c"

# T-9 credential tanpa jalur taut → linked:false, tidak dibuat otomatis
c=$(code -b /tmp/bn-adm.jar -H "$(XFF 8 1)" "$BASE/api/benefit/loyalty?cardNo=MUH-PROF-2026-800004")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));assert d['linked'] is False and d.get('reason')" 2>/dev/null \
  && ok "T-9 Credential tanpa taut → linked:false + alasan (tanpa auto-create)" || bad "T-9 → $c"
c=$(code -b /tmp/bn-adm.jar -H 'Content-Type: application/json' -H "$(XFF 8 2)" -X POST -d "{\"merchantId\":\"$MID\",\"cardNo\":\"MUH-PROF-2026-800004\"}" "$BASE/api/merchants/redeem")
[ "$c" = "404" ] && ok "T-9b Redeem tanpa taut → 404" || bad "T-9b → $c (harus 404)"

# T-10 guardrail poin ≠ izin: status credential tetap ACTIVE setelah earn+redeem
bun -e "const{PrismaClient}=require('@prisma/client');const d=new PrismaClient();(async()=>{const cr=await d.credential.findUnique({where:{cardNo:'MUH-PROF-2026-800001'},select:{status:true}});console.log(cr.status);await d.\$disconnect()})()" 2>/dev/null | grep -q "^ACTIVE$" && ok "T-10 Status credential tetap ACTIVE setelah transaksi poin" || bad "T-10"

# T-11 directory B2B dengan filter
c=$(code -H "$(XFF 9 1)" "$BASE/api/b2b/directory?city=Jakarta")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));assert d['total']==1 and d['items'][0]['city']=='Jakarta'" 2>/dev/null && ok "T-11a Filter kota → 1 mitra Jakarta" || bad "T-11a → $c"
c=$(code -H "$(XFF 9 2)" "$BASE/api/b2b/directory?category=KULINER")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));assert d['total']==1 and d['items'][0]['category']=='KULINER'" 2>/dev/null && ok "T-11b Filter kategori → 1 mitra KULINER" || bad "T-11b → $c"
c=$(code -H "$(XFF 9 3)" "$BASE/api/b2b/directory?tier=VERIFIED")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));assert d['total']==1 and d['items'][0]['minTier']=='PLATINUM'" 2>/dev/null && ok "T-11c Filter tier VERIFIED+ → hanya PLATINUM" || bad "T-11c → $c"
c=$(code -H "$(XFF 9 4)" "$BASE/api/b2b/directory?q=Platinum")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));assert d['total']==1 and 'Platinum' in d['items'][0]['name']" 2>/dev/null && ok "T-11d Pencarian q → nama cocok" || bad "T-11d → $c"

# T-12 halaman publik /bisnis
HTML=$(curl -s "$BASE/bisnis")
echo "$HTML" | grep -q "Directory B2B" && echo "$HTML" | grep -q "UJI Merchant Kopi Amanah" \
  && ok "T-12 Halaman publik /bisnis render directory" || bad "T-12 halaman /bisnis"

# T-13 verifikasi silang Academy↔Certificate
c=$(code -H "$(XFF 10 1)" "$BASE/api/certificates/verify?code=SERT-2026-80000001")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));x=d['crossCheck'];assert x['verdict']=='VALID_MANIFEST' and x['enrollmentStatus']=='COMPLETED' and x['scorePass'] is True" 2>/dev/null \
  && ok "T-13a Sertifikat dengan jejak Academy → VALID_MANIFEST" || bad "T-13a → $c"
c=$(code -H "$(XFF 10 2)" "$BASE/api/certificates/verify?code=SERT-2026-80000002")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));assert d['crossCheck']['verdict']=='ANOMALI'" 2>/dev/null \
  && ok "T-13b Sertifikat tanpa jejak enrollment → ANOMALI" || bad "T-13b → $c"

# T-14 integritas: admin lulus, staff 403, anonim 401
c=$(code -b /tmp/bn-adm.jar -H "$(XFF 11 1)" "$BASE/api/certificates/integrity")
python3 -c "import json;d=json.load(open('/tmp/bn-out.json'));assert d['total']>=2 and any(a['issue']=='TANPA_ENROLLMENT' for a in d['anomalies'])" 2>/dev/null \
  && ok "T-14a Pindai integritas → anomali TANPA_ENROLLMENT terdeteksi" || bad "T-14a → $c"
c=$(code -b /tmp/bn-staff.jar -H "$(XFF 11 2)" "$BASE/api/certificates/integrity")
[ "$c" = "403" ] && ok "T-14b Staff dikecualikan → 403" || bad "T-14b → $c"
c=$(code -H "$(XFF 11 3)" "$BASE/api/certificates/integrity")
[ "$c" = "401" ] && ok "T-14c Tanpa login → 401" || bad "T-14c → $c"

# T-15 audit (super): CERT_INTEGRITY_SCAN + CREATE MerchantRedemption
sleep 1
AUD=$(curl -s -b /tmp/bn-super.jar -H "$(XFF 12 1)" "$BASE/api/audit?take=100")
echo "$AUD" | grep -q "CERT_INTEGRITY_SCAN" && ok "T-15a Integritas teraudit" || bad "T-15a"
echo "$AUD" | grep -q "MerchantRedemption" && ok "T-15b Tebusan merchant teraudit (CREATE)" || bad "T-15b"

echo "----- SMOKE BENEFIT (PHASE 8): $pass lulus, $fail gagal -----"
rm -f /tmp/bn-adm.jar /tmp/bn-staff.jar /tmp/bn-super.jar /tmp/bn-out.json /tmp/seed8.log
[ "$fail" = 0 ]
