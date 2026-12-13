#!/usr/bin/env bash
# smoke-identity.sh — uji hidup endpoint /api/identity (PHASE 1).
# Server dijalankan terpisah: DATABASE_URL=file:/tmp/identity-lic.db bunx next dev -p 3100
# Pemakaian: bash scripts/smoke-identity.sh http://localhost:3100
set -u
BASE="${1:-http://localhost:3100}"
JAR_A=/tmp/smoke-admin.jar
JAR_I=/tmp/smoke-issuer.jar
rm -f "$JAR_A" "$JAR_I"

pass=0; fail=0
ok()   { pass=$((pass+1)); echo "✅ $1"; }
bad()  { fail=$((fail+1)); echo "❌ $1"; }
code() { curl -s -o /tmp/smoke-out.json -w "%{http_code}" "$@"; }

# --- T-G1: tanpa login → 401 (guard server-side) ---
c=$(code "$BASE/api/identity/companies")
[ "$c" = "401" ] && ok "T-G1 tanpa login → 401" || bad "T-G1 tanpa login → $c (harus 401)"

# --- Login ADMIN ---
c=$(code -c "$JAR_A" -H 'Content-Type: application/json' -d '{"email":"admin@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "Login ADMIN 200" || bad "Login ADMIN → $c"

# --- T-G2: GET companies (data fixture ada) ---
c=$(code -b "$JAR_A" "$BASE/api/identity/companies")
n=$(grep -o '"total":[0-9]*' /tmp/smoke-out.json | head -1 | cut -d: -f2)
[ "$c" = "200" ] && [ "${n:-0}" -ge 1 ] && ok "T-G2 GET companies → 200, total=$n" || bad "T-G2 GET companies → $c total=$n"

CID=$(grep -o '"id":"[a-z0-9]*"' /tmp/smoke-out.json | head -1 | cut -d'"' -f4)

# --- T-G3: PATCH license sebagai ADMIN (pemeriksa izin boleh) ---
LID=$(curl -s -b "$JAR_A" "$BASE/api/identity/licenses" | grep -o '"id":"[a-z0-9]*"' | head -1 | cut -d'"' -f4)
c=$(code -b "$JAR_A" -H 'Content-Type: application/json' -d "{\"id\":\"$LID\",\"verifyStatus\":\"VERIFIED\",\"checkedBy\":\"Smoke Test\"}" -X PATCH "$BASE/api/identity/licenses")
[ "$c" = "200" ] && ok "T-G3 PATCH license (ADMIN) → 200" || bad "T-G3 PATCH license (ADMIN) → $c"

# --- Login CARD_ISSUER ---
c=$(code -c "$JAR_I" -H 'Content-Type: application/json' -d '{"email":"issuer@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "Login CARD_ISSUER 200" || bad "Login CARD_ISSUER → $c"

# --- T-G4 (SoD): CARD_ISSUER mencoba ubah izin → 403 ---
c=$(code -b "$JAR_I" -H 'Content-Type: application/json' -d "{\"id\":\"$LID\",\"verifyStatus\":\"EXPIRED\"}" -X PATCH "$BASE/api/identity/licenses")
[ "$c" = "403" ] && ok "T-G4 SoD: CARD_ISSUER ubah izin → 403 (tertutup server-side)" || bad "T-G4 SoD → $c (harus 403)"

# --- T-G5: CARD_ISSUER mencoba buat perusahaan → 403 ---
c=$(code -b "$JAR_I" -H 'Content-Type: application/json' -d '{"name":"Percobaan Ilegal"}' "$BASE/api/identity/companies")
[ "$c" = "403" ] && ok "T-G5 CARD_ISSUER buat company → 403" || bad "T-G5 → $c (harus 403)"

# --- T-G6: CARD_ISSUER boleh BACA (READ_ROLES) → 200 ---
c=$(code -b "$JAR_I" "$BASE/api/identity/companies")
[ "$c" = "200" ] && ok "T-G6 CARD_ISSUER baca companies → 200" || bad "T-G6 → $c"

# --- T-G7: buat membership baru via jalur baru → nomor sequencer MUM-… ---
c=$(code -b "$JAR_A" -H 'Content-Type: application/json' -d "{\"holderKind\":\"COMPANY\",\"companyId\":\"$CID\",\"category\":\"PPIU\",\"approved\":true}" "$BASE/api/identity/memberships")
NUM=$(grep -o '"number":"MUM-[0-9]*-[0-9]*"' /tmp/smoke-out.json | head -1 | cut -d'"' -f4)
[ "$c" = "201" ] && [ -n "$NUM" ] && ok "T-G7 Membership baru → 201 ($NUM)" || bad "T-G7 → $c num=$NUM"

# --- T-G8: backfill endpoint (idempoten di data fixture) ---
c=$(code -b "$JAR_A" -X POST "$BASE/api/identity/backfill")
[ "$c" = "200" ] && ok "T-G8 POST backfill → 200" || bad "T-G8 → $c"

echo "----- SMOKE: $pass lulus, $fail gagal -----"
rm -f "$JAR_A" "$JAR_I" /tmp/smoke-out.json
[ "$fail" = 0 ]
