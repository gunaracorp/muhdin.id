#!/usr/bin/env bash
# smoke-tripops.sh — PHASE 9: Event & Travel Ops (EventPass + QR check-in +
# TripOperatorPass). Guardrail diuji eksplisit: poin ≠ izin (status credential
# SUSPENDED menolak check-in real-time, poin kartu TIDAK tersentuh).
# Pemakaian: bash scripts/smoke-tripops.sh http://localhost:3100
set -u
BASE="${1:-http://localhost:3100}"
pass=0; fail=0
ok()  { pass=$((pass+1)); echo "✅ $1"; }
bad() { fail=$((fail+1)); echo "❌ $1"; }
code(){ curl -s -o /tmp/to-out.json -w "%{http_code}" "$@"; }
XFF(){ echo "X-Forwarded-For: 10.10.$1.$2"; }
jq(){ python3 -c "import json,sys;d=json.load(open('/tmp/to-out.json'));$1"; }

rm -f /tmp/to-adm.jar /tmp/to-staff.jar /tmp/to-super.jar /tmp/to-out.json /tmp/to-*.txt

# T-0 login (XFF unik per pengguna)
c=$(code -c /tmp/to-adm.jar -H 'Content-Type: application/json' -H "$(XFF 1 20)" -d '{"email":"admin@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "T-0a Login admin 200" || bad "T-0a → $c"
c=$(code -c /tmp/to-super.jar -H 'Content-Type: application/json' -H "$(XFF 1 22)" -d '{"email":"super@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "T-0b Login super 200" || bad "T-0b → $c"
c=$(code -H "$(XFF 1 23)" "$BASE/api/passes/event")
[ "$c" = "401" ] && ok "T-0c List pass tanpa login → 401" || bad "T-0c → $c (harus 401)"

bun scripts/seed-tripops-uji.ts >/tmp/seed9.log 2>&1 && ok "T-1 Seed fixture trip-ops (member/credential/kartu/event/paket/rombongan)" || bad "T-1 seed gagal ($(tail -2 /tmp/seed9.log))"

EV=$(curl -s -H "$(XFF 2 0)" "$BASE/api/events?all=1" | python3 -c "
import json,sys
rows=json.load(sys.stdin)
print([r for r in rows if r['title']=='UJI Event Trip Ops P9'][0]['id'])" 2>/dev/null)
EV2=$(curl -s -H "$(XFF 2 1)" "$BASE/api/events?all=1" | python3 -c "
import json,sys
rows=json.load(sys.stdin)
print([r for r in rows if r['title']=='UJI Event Trip Ops P9 - Sesi Dua'][0]['id'])" 2>/dev/null)

# T-2 terbit EventPass via credential ACTIVE (MUH-PROF-2026-900001)
c=$(code -b /tmp/to-adm.jar -H 'Content-Type: application/json' -H "$(XFF 2 2)" -X POST -d "{\"eventId\":\"$EV\",\"credentialCardNo\":\"MUH-PROF-2026-900001\"}" "$BASE/api/passes/event")
jq "open('/tmp/to-token1.txt','w').write(d['token']);assert d['pass']['code'].startswith('MHD-EVP-2026-') and len(d['token'])>30 and d['pass']['holderName']=='Uji Trip Ops Jamaah'" \
  && ok "T-2 Terbit EventPass via credential → code MHD-EVP-2026-*, token sekali-lihat, holder dari person" || bad "T-2 → $c"
TOKEN1=$(cat /tmp/to-token1.txt)

# T-3 check-in benar → OK
c=$(code -H 'Content-Type: application/json' -H "$(XFF 3 1)" -X POST -d "{\"token\":\"$TOKEN1\",\"gate\":\"GATE-1\"}" "$BASE/api/passes/checkin")
jq "assert d['ok'] is True and d['result']=='OK' and d['pass']['status']=='CHECKED_IN' and d['pass']['gate']=='GATE-1'" \
  && ok "T-3 Check-in token benar → OK, status CHECKED_IN @GATE-1 (teraudit)" || bad "T-3 → $c"

# T-4 check-in ulang → DUPLICATE idempoten
c=$(code -H 'Content-Type: application/json' -H "$(XFF 3 2)" -X POST -d "{\"token\":\"$TOKEN1\",\"gate\":\"GATE-2\"}" "$BASE/api/passes/checkin")
jq "assert d['ok'] is False and d['result']=='DUPLICATE' and d['pass']['gate']=='GATE-1'" \
  && ok "T-4 Check-in ulang → DUPLICATE (data check-in pertama tak pernah ditimpa)" || bad "T-4 → $c"

# T-5 token acak → NOT_FOUND seragam
RND=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')
c=$(code -H 'Content-Type: application/json' -H "$(XFF 3 3)" -X POST -d "{\"token\":\"$RND\"}" "$BASE/api/passes/checkin")
jq "assert d['result']=='NOT_FOUND'" && ok "T-5 Token acak → NOT_FOUND (append-only log, anti-enumerasi)" || bad "T-5 → $c"

# T-6 terbit pass utk credential SUSPENDED → ditolak di pintu terbit
c=$(code -b /tmp/to-adm.jar -H 'Content-Type: application/json' -H "$(XFF 4 1)" -X POST -d "{\"eventId\":\"$EV\",\"credentialCardNo\":\"MUH-PROF-2026-900003\"}" "$BASE/api/passes/event")
[ "$c" = "400" ] && ok "T-6 Terbit pass utk credential SUSPENDED → 400 (poin ≠ izin di pintu terbit)" || bad "T-6 → $c (harus 400)"

# T-7 terbit pass utk kartu jamaah SUSPENDED → ditolak
c=$(code -b /tmp/to-adm.jar -H 'Content-Type: application/json' -H "$(XFF 4 2)" -X POST -d "{\"eventId\":\"$EV\",\"pilgrimCardNo\":\"MHD-JM-2026-90002\"}" "$BASE/api/passes/event")
[ "$c" = "400" ] && ok "T-7 Terbit pass utk kartu jamaah SUSPENDED → 400" || bad "T-7 → $c (harus 400)"

# T-8 GUARDRAIL real-time: credential DISUSPENSI setelah pass terbit → check-in ditolak, poin utuh
c=$(code -b /tmp/to-adm.jar -H 'Content-Type: application/json' -H "$(XFF 5 1)" -X POST -d "{\"eventId\":\"$EV\",\"credentialCardNo\":\"MUH-PROF-2026-900002\"}" "$BASE/api/passes/event")
jq "open('/tmp/to-token2.txt','w').write(d['token'])" && TOKEN2=$(cat /tmp/to-token2.txt)
bun -e "const{PrismaClient}=require('@prisma/client');const d=new PrismaClient();(async()=>{await d.credential.update({where:{cardNo:'MUH-PROF-2026-900002'},data:{status:'SUSPENDED'}});await d.\$disconnect()})()" 2>/dev/null
c=$(code -H 'Content-Type: application/json' -H "$(XFF 5 2)" -X POST -d "{\"token\":\"$TOKEN2\"}" "$BASE/api/passes/checkin")
jq "assert d['ok'] is False and d['result']=='SUSPENDED'" \
  && ok "T-8a Credential DISUSPENSI setelah terbit → check-in ditolak SUSPENDED (real-time)" || bad "T-8a → $c"
POIN=$(bun -e "const{PrismaClient}=require('@prisma/client');const d=new PrismaClient();(async()=>{const c=await d.memberCard.findUnique({where:{cardNo:'KTA-2026-90011'},select:{points:true}});console.log(c.points);await d.\$disconnect()})()" 2>/dev/null)
STA=$(bun -e "const{PrismaClient}=require('@prisma/client');const d=new PrismaClient();(async()=>{const c=await d.credential.findUnique({where:{cardNo:'MUH-PROF-2026-900002'},select:{status:true}});console.log(c.status);await d.\$disconnect()})()" 2>/dev/null)
[ "$POIN" = "777" ] && [ "$STA" = "SUSPENDED" ] \
  && ok "T-8b Poin kartu tertaut tetap 777, status credential SUSPENDED terbaca (poin ≠ izin)" || bad "T-8b poin=$POIN status=$STA"

# T-9 pass EXPIRED (validUntil kemarin)
KEMARIN=$(date -u -d "yesterday" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -v-1d +%Y-%m-%dT%H:%M:%SZ)
c=$(code -b /tmp/to-adm.jar -H 'Content-Type: application/json' -H "$(XFF 6 1)" -X POST -d "{\"eventId\":\"$EV\",\"holderName\":\"Uji Kadaluarsa\",\"validUntil\":\"$KEMARIN\"}" "$BASE/api/passes/event")
jq "open('/tmp/to-token3.txt','w').write(d['token'])" && TOKEN3=$(cat /tmp/to-token3.txt)
c=$(code -H 'Content-Type: application/json' -H "$(XFF 6 2)" -X POST -d "{\"token\":\"$TOKEN3\"}" "$BASE/api/passes/checkin")
jq "assert d['result']=='EXPIRED'" && ok "T-9 Pass validUntil lampau → EXPIRED" || bad "T-9 → $c"

# T-10 pass REVOKED via PATCH lalu check-in
c=$(code -b /tmp/to-adm.jar -H 'Content-Type: application/json' -H "$(XFF 7 1)" -X POST -d "{\"eventId\":\"$EV\",\"holderName\":\"Uji Dicabut\"}" "$BASE/api/passes/event")
jq "open('/tmp/to-token4.txt','w').write(d['token']);print(d['pass']['code'])" > /tmp/to-code4.txt && TOKEN4=$(cat /tmp/to-token4.txt) && CODE4=$(cat /tmp/to-code4.txt)
PID4=$(curl -s -b /tmp/to-adm.jar -H "$(XFF 7 2)" "$BASE/api/passes/event?q=$CODE4" | python3 -c "import json,sys;print(json.load(sys.stdin)['rows'][0]['id'])" 2>/dev/null)
c=$(code -b /tmp/to-adm.jar -H 'Content-Type: application/json' -H "$(XFF 7 3)" -X PATCH -d '{"action":"revoke"}' "$BASE/api/passes/event/$PID4")
c=$(code -H 'Content-Type: application/json' -H "$(XFF 7 4)" -X POST -d "{\"token\":\"$TOKEN4\"}" "$BASE/api/passes/checkin")
jq "assert d['result']=='REVOKED'" && ok "T-10 Pass dicabut (PATCH revoke) → check-in ditolak REVOKED" || bad "T-10 → $c"

# T-11 WRONG_EVENT: pass event A dipakai di event B
c=$(code -H 'Content-Type: application/json' -H "$(XFF 8 1)" -X POST -d "{\"token\":\"$TOKEN1\",\"eventId\":\"$EV2\"}" "$BASE/api/passes/checkin")
jq "assert d['result']=='WRONG_EVENT'" && ok "T-11 Check-in di event lain → WRONG_EVENT" || bad "T-11 → $c"

# T-12 Trip Operator Pass: terbit + verifikasi lapangan idempoten
c=$(code -b /tmp/to-adm.jar -H 'Content-Type: application/json' -H "$(XFF 9 1)" -X POST -d '{"memberLicenseNo":"UJI-LIC-9","scopes":["MANIFEST","CHECKIN"]}' "$BASE/api/passes/trip-operator")
jq "open('/tmp/to-top.txt','w').write(d['token']);assert d['pass']['code'].startswith('MHD-TOP-2026-')" \
  && ok "T-12a Terbit TripOperatorPass (member + scopes MANIFEST,CHECKIN)" || bad "T-12a → $c"
TOPT=$(cat /tmp/to-top.txt)
c=$(code -H 'Content-Type: application/json' -H "$(XFF 9 2)" -X POST -d "{\"token\":\"$TOPT\"}" "$BASE/api/passes/trip-operator/verify")
jq "assert d['ok'] is True and d['result']=='OK' and d['pass']['scopes']=='MANIFEST,CHECKIN'" \
  && ok "T-12b Verifikasi pass operator → OK + scopes terbaca" || bad "T-12b → $c"
c=$(code -H 'Content-Type: application/json' -H "$(XFF 9 3)" -X POST -d "{\"token\":\"$TOPT\"}" "$BASE/api/passes/trip-operator/verify")
jq "assert d['result']=='OK'" && ok "T-12c Verifikasi ulang idempoten (bukan check-in sekali-pakai)" || bad "T-12c → $c"

# T-13 pass operator SUSPENDED → verifikasi ditolak
TOPID=$(curl -s -b /tmp/to-adm.jar -H "$(XFF 10 1)" "$BASE/api/passes/trip-operator" | python3 -c "import json,sys;print(json.load(sys.stdin)['rows'][0]['id'])" 2>/dev/null)
c=$(code -b /tmp/to-adm.jar -H 'Content-Type: application/json' -H "$(XFF 10 2)" -X PATCH -d '{"action":"suspend"}' "$BASE/api/passes/trip-operator/$TOPID")
c=$(code -H 'Content-Type: application/json' -H "$(XFF 10 3)" -X POST -d "{\"token\":\"$TOPT\"}" "$BASE/api/passes/trip-operator/verify")
jq "assert d['ok'] is False and d['result']=='SUSPENDED'" \
  && ok "T-13 Pass operator ditahan → verifikasi ditolak SUSPENDED" || bad "T-13 → $c"

# T-14 halaman publik /ops/c/<token>
HTML=$(curl -s "$BASE/ops/c/$TOKEN1")
echo "$HTML" | grep -q "CHECKED_IN" && echo "$HTML" | grep -q "UJI Event Trip Ops P9" \
  && ok "T-14a Halaman publik /ops/c → status CHECKED_IN + judul event" || bad "T-14a halaman pass"
HTML2=$(curl -s "$BASE/ops/c/$RND")
echo "$HTML2" | grep -q "tidak dikenali" && ok "T-14b Token acak di halaman → NOT FOUND seragam" || bad "T-14b"

# T-15 audit: PassScan append-only + AuditLog penerbitan
sleep 1
c=$(code -b /tmp/to-adm.jar -H "$(XFF 11 1)" "$BASE/api/passes/scans?take=50")
jq "rs=json.dumps(d);assert 'OK' in rs and 'DUPLICATE' in rs and 'SUSPENDED' in rs and 'NOT_FOUND' in rs and 'WRONG_EVENT' in rs" \
  && ok "T-15a PassScan append-only: OK/DUPLICATE/SUSPENDED/NOT_FOUND/WRONG_EVENT semua tercatat" || bad "T-15a → $c"
AUD=$(curl -s -b /tmp/to-super.jar -H "$(XFF 11 2)" "$BASE/api/audit?take=100")
echo "$AUD" | grep -q "PASS_EVENT_ISSUE" && echo "$AUD" | grep -q "PASS_TRIP_ISSUE" \
  && ok "T-15b AuditLog: penerbitan EventPass & TripOperatorPass teraudit" || bad "T-15b"

echo "----- SMOKE TRIP OPS (PHASE 9): $pass lulus, $fail gagal -----"
rm -f /tmp/to-adm.jar /tmp/to-super.jar /tmp/to-out.json /tmp/seed9.log /tmp/to-*.txt /tmp/to-code4.txt
[ "$fail" = 0 ]
