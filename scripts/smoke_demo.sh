#!/usr/bin/env bash
# Deterministic demo-path check. Usage: API=http://localhost:8787 bash scripts/smoke_demo.sh
set -euo pipefail
API="${API:-http://localhost:8787}"
echo "== health"; curl -fsS "$API/health"; echo
echo "== samples"; INPUT=$(curl -fsS "$API/api/samples" | jq -r '.data[0].raw_text'); echo "$INPUT"
echo "== start run"
RID=$(curl -fsS -X POST "$API/runs" -H 'content-type: application/json' \
  -d "$(jq -n --arg t "$INPUT" '{raw_text:$t}')" | jq -r .data.run_id)
echo "run_id=$RID"
for _ in $(seq 1 120); do
  S=$(curl -fsS "$API/runs/$RID" | jq -r '.data.status')
  [[ "$S" == "complete" || "$S" == "error" ]] && break; sleep 1
done
curl -fsS "$API/runs/$RID" | jq -c '.data.traces[] | {node,status,tier_used,ms}'
[[ "$S" == "complete" ]] || { echo "FAIL: run did not complete (status=$S)"; exit 1; }
SCORE=$(curl -fsS "$API/runs/$RID" | jq -r '.data.result.readiness.score')
TIMELINE=$(curl -fsS "$API/runs/$RID" | jq -r '.data.result.brief.timeline')
echo "readiness_score=$SCORE timeline=$TIMELINE"
[[ -n "$SCORE" && "$TIMELINE" == "To be confirmed" ]] && echo "SMOKE PASS" || { echo "SMOKE FAIL"; exit 1; }
