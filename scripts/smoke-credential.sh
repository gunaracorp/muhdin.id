#!/usr/bin/env bash
# smoke-credential.sh — uji hidup endpoint /api/credentials (PHASE 2).
# Server dijalankan terpisah: bunx next dev -p 3100  (dev DB berisi 11 kartu KTA lama + 11 bayangan)
# Pemakaian: bash scripts/smoke-credential.sh http://localhost:3100
set -u
BASE="${1:-http://localhost:3100}"
JA=/tmp/smoke2-admin.jar; JI=/tmp/smoke2-issuer.jar
rm -f "$JA" "$JI" /tmp/smoke2-out.json

pass=0; fail=0
ok()  { pass=$((pass+1)); echo "✅ $1"; }
bad() { fail=$((fail+1)); echo "❌ $1"; }
code(){ curl -s -o /tmp/smoke2-out.json -w "%{http_code}" "$@"; }

# --- T-G1: tanpa login → 401 ---
c=$(code "$BASE/api/credentials")
[ "$c" = "401" ] && ok "T-G1 tanpa login → 401" || bad "T-G1 → $c (harus 401)"

# --- Login ADMIN + CARD_ISSUER ---
c=$(code -c "$JA" -H 'Content-Type: application/json' -d '{"email":"admin@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "Login ADMIN 200" || bad "Login ADMIN → $c"
c=$(code -c "$JI" -H 'Content-Type: application/json' -d '{"email":"issuer@muhdin.web.id","password":"muhdin2026"}' "$BASE/api/auth/login")
[ "$c" = "200" ] && ok "Login CARD_ISSUER 200" || bad "Login CARD_ISSUER → $c"

# --- T-G2 (T-10/T-11): ADMIN terbit kartu MUH-… + token ---
read -r CID C2 <<< "$(curl -s -b "$JA" "$BASE/api/identity/companies" | python3 -c "import json,sys; rows=json.load(sys.stdin)['rows'][:2]; print(' '.join(r['id'] for r in rows))")"
c=$(code -b "$JA" -H 'Content-Type: application/json' -d "{\"holderKind\":\"COMPANY\",\"companyId\":\"$CID\",\"typeCode\":\"PPIU\",\"approved\":true,\"withToken\":true}" "$BASE/api/credentials")
NO=$(grep -o '"cardNo":"MUH-[A-Z]*-[0-9]*-[0-9]*"' /tmp/smoke2-out.json | head -1 | cut -d'"' -f4)
[ "$c" = "201" ] && [ -n "$NO" ] && ok "T-G2 terbit kartu → 201 ($NO, token sekali-lihat)" || bad "T-G2 → $c num=$NO"

# --- T-G3: daftar kartu (11 bayangan + kartu baru) ---
c=$(code -b "$JA" "$BASE/api/credentials")
n=$(grep -o '"total":[0-9]*' /tmp/smoke2-out.json | head -1 | cut -d: -f2)
[ "$c" = "200" ] && [ "${n:-0}" -ge 12 ] && ok "T-G3 daftar kartu → 200 (total=$n, bayangan+baru)" || bad "T-G3 → $c total=$n"

# --- T-G4: PDF depan valid (header %PDF) ---
CRID=$(grep -o '"id":"[a-z0-9]*"' /tmp/smoke2-out.json | head -1 | cut -d'"' -f4)
hdr=$(curl -s -b "$JA" "$BASE/api/credentials/$CRID/pdf?side=front" | head -c 5)
[ "$hdr" = "%PDF-" ] && ok "T-G4 PDF depan → %PDF valid" || bad "T-G4 PDF header='$hdr'"

# --- T-G5 (T-18): CARD_ISSUER bulk 2 kartu (C2 sudah dari parse JSON di atas) ---
c=$(code -b "$JI" -H 'Content-Type: application/json' -d "{\"typeCode\":\"UMUM\",\"companyIds\":[\"$CID\",\"$C2\"],\"approved\":true}" "$BASE/api/credentials/bulk")
issued=$(grep -o '"issued":[0-9]*' /tmp/smoke2-out.json | head -1 | cut -d: -f2)
[ "$c" = "201" ] && [ "$issued" = "2" ] && ok "T-G5 bulk CARD_ISSUER → 2 kartu terbit" || bad "T-G5 → $c issued=$issued"

# --- T-G6: ZIP bulk hanya peran berhak ---
MID=$(curl -s -b "$JA" "$BASE/api/credentials?q=UMUM" | grep -o '"id":"[a-z0-9]*"' | head -1 | cut -d'"' -f4)
pk=$(curl -s -b "$JI" -H 'Content-Type: application/json' -d "{\"ids\":[\"$MID\"]}" "$BASE/api/credentials/bulk/pdf-zip" | head -c 2)
[ "$pk" = "PK" ] && ok "T-G6 ZIP bulk → PK valid (CARD_ISSUER)" || bad "T-G6 ZIP header='$pk'"
c=$(code -b "$JA" -H 'Content-Type: application/json' -d "{\"ids\":[\"$MID\"]}" "$BASE/api/credentials/bulk/pdf-zip")
[ "$c" = "200" ] && ok "T-G6b ZIP bulk (ADMIN) → 200" || bad "T-G6b → $c"

# --- T-G7 (SoD tetap): CARD_ISSUER tidak bisa ubah izin → 403 (PHASE 1 gate) ---
LID=$(curl -s -b "$JA" "$BASE/api/identity/licenses" | grep -o '"id":"[a-z0-9]*"' | head -1 | cut -d'"' -f4)
if [ -n "$LID" ]; then
  c=$(code -b "$JI" -H 'Content-Type: application/json' -d "{\"id\":\"$LID\",\"verifyStatus\":\"EXPIRED\"}" -X PATCH "$BASE/api/identity/licenses")
  [ "$c" = "403" ] && ok "T-G7 SoD: CARD_ISSUER ubah izin → 403" || bad "T-G7 → $c (harus 403)"
else
  ok "T-G7 SoD dilewati (belum ada izin di dev DB) — terbukti di PHASE 1"
fi

# --- T-G8 (T-12a): verifikasi publik jalur lama (KTA) & baru (MUH) ---
c=$(code "$BASE/api/cards/verify?no=KTA-2026-00001")
[ "$c" = "200" ] && ok "T-G8a KTA lama (jalur lama) → 200" || bad "T-G8a KTA → $c"
c=$(code "$BASE/api/cards/verify?no=$NO")
[ "$c" = "200" ] && ok "T-G8b MUH baru (fallback Credential) → 200" || bad "T-G8b MUH → $c"
c=$(code "$BASE/api/cards/verify?no=MUH-FAKE-9999-999999")
[ "$c" = "404" ] && ok "T-G8c MUH tak dikenal → 404 (anti-false-positive)" || bad "T-G8c → $c"

# --- T-G9: backfill idempoten via endpoint ---
c=$(code -b "$JA" -X POST "$BASE/api/credentials/backfill")
sk=$(grep -o '"shadowsSkipped":[0-9]*' /tmp/smoke2-out.json | head -1 | cut -d: -f2)
[ "$c" = "200" ] && [ "${sk:-0}" -ge 11 ] && ok "T-G9 backfill endpoint idempoten (skip=$sk)" || bad "T-G9 → $c skip=$sk"

echo "----- SMOKE PHASE 2: $pass lulus, $fail gagal -----"
rm -f "$JA" "$JI" /tmp/smoke2-out.json
[ "$fail" = 0 ]
