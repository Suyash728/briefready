#!/usr/bin/env bash
# Project-scoped MCP servers for THIS project only (Claude Code, Antigravity CLI, opencode).
# Usage: bash scripts/mcp-setup.sh [options]   (choose at least one server)
#   --n8n          add n8n-MCP (docs/validation tools only; no API key is written)
#   --firebase     add the Firebase MCP (uses firebase.json in the repo root)
# Idempotent: re-running updates the same entries. Never writes tokens (OAuth servers sign in on first use).
# Docs: n8n-MCP README (github.com/czlonkowski/n8n-mcp), Firebase https://firebase.google.com/docs/ai-assistance/mcp-server,
#       Antigravity https://antigravity.google/docs/settings?tab=cli (workspace MCP: .agents/mcp_config.json, serverUrl).
# shellcheck disable=SC2016  # $url / $schema in single quotes are jq variables, not shell expansions
set -euo pipefail

usage() { sed -n '/^# Usage:/,/^# Idempotent/p' "$0" | grep -v 'module:' | sed 's/^# \{0,1\}//'; exit "${1:-0}"; }

WANT_N8N=0 WANT_FIREBASE=0 POSITIONAL=()
for arg in "$@"; do
  case "$arg" in
    --n8n) WANT_N8N=1 ;;
    --firebase) WANT_FIREBASE=1 ;;
    -h|--help) usage 0 ;;
    -*) echo "Unknown flag: $arg" >&2; usage 1 ;;
    *) POSITIONAL+=("$arg") ;;
  esac
done
SELECTED=$(( WANT_N8N + WANT_FIREBASE ))
(( ${#POSITIONAL[@]} == 0 )) || { echo "Unexpected argument: ${POSITIONAL[0]}" >&2; usage 1; }
(( SELECTED )) || usage 1

for bin in jq claude; do command -v "$bin" >/dev/null || { echo "Missing: $bin" >&2; exit 1; }; done

ROOT=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
cd "$ROOT"
TS=$(date +%Y%m%d-%H%M)
AGY_CFG=".agents/mcp_config.json"
OC_CFG="opencode.json"

backup() { # backup <file>: timestamped copy once per run, only if it exists
  [[ -f "$1" && ! -f "$1.bak-$TS" ]] && cp -p "$1" "$1.bak-$TS" && echo "  backup: $1.bak-$TS"
  return 0
}

merge_json() { # merge_json <file> <jq filter> [jq args...]: create if missing, validate, replace atomically
  local file=$1 filter=$2; shift 2
  local tmp
  backup "$file"
  mkdir -p "$(dirname "$file")"
  [[ -s "$file" ]] || echo '{}' > "$file"
  tmp=$(mktemp "${file}.tmp.XXXXXX")
  if jq "$@" "$filter" "$file" > "$tmp" && jq -e . "$tmp" >/dev/null; then
    mv "$tmp" "$file"
  else
    rm -f "$tmp"; echo "Failed to update $file" >&2; exit 1
  fi
}

claude_add() { # claude_add <name> <claude mcp add args...>: remove project entry if present, then add
  local name=$1; shift
  claude mcp remove --scope project "$name" >/dev/null 2>&1 || true
  claude mcp add --scope project "$@"
}

OC_SCHEMA='."$schema" = (."$schema" // "https://opencode.ai/config.json")'
REMOVE=()


# ---------- n8n-MCP (stdio, docs + validation tools) ----------
if (( WANT_N8N )); then
  echo "== n8n-mcp"
  claude_add n8n-mcp n8n-mcp -e MCP_MODE=stdio -e LOG_LEVEL=error -e DISABLE_CONSOLE_OUTPUT=true -- npx n8n-mcp
  merge_json "$AGY_CFG" '.mcpServers["n8n-mcp"] = {command: "npx", args: ["n8n-mcp"],
    env: {MCP_MODE: "stdio", LOG_LEVEL: "error", DISABLE_CONSOLE_OUTPUT: "true"}}'
  merge_json "$OC_CFG" "$OC_SCHEMA"' | .mcp["n8n-mcp"] = {type: "local", command: ["npx", "n8n-mcp"], enabled: true,
    environment: {MCP_MODE: "stdio", LOG_LEVEL: "error", DISABLE_CONSOLE_OUTPUT: "true"}}'
  REMOVE+=(n8n-mcp)
  echo "  Workflow-management tools need N8N_API_URL + N8N_API_KEY: add them per agent by hand from your shell env;"
  echo "  never commit the key."
fi

# ---------- Firebase MCP (stdio via firebase-tools) ----------
if (( WANT_FIREBASE )); then
  echo "== firebase"
  claude_add firebase firebase -- npx -y firebase-tools@latest mcp
  merge_json "$AGY_CFG" '.mcpServers.firebase = {command: "npx", args: ["-y", "firebase-tools@latest", "mcp"]}'
  merge_json "$OC_CFG" "$OC_SCHEMA"' | .mcp.firebase = {type: "local", command: ["npx", "-y", "firebase-tools@latest", "mcp"], enabled: true}'
  REMOVE+=(firebase)
  echo "  Sign in once with: npx -y firebase-tools@latest login"
fi

# ---------- Next steps + removal ----------
cat <<EOF

Done. Files touched: .mcp.json (Claude Code), $AGY_CFG (Antigravity), $OC_CFG (opencode).
First use:
  Claude Code: run /mcp and approve the project servers.
  Antigravity: run /mcp in agy (OAuth starts on first use).
  opencode:    opencode mcp list
EOF

echo
echo "When no longer needed, remove with:"
for name in "${REMOVE[@]}"; do
  echo "  claude mcp remove --scope project $name"
  echo "  jq 'del(.mcpServers[\"$name\"])' $AGY_CFG > $AGY_CFG.tmp && mv $AGY_CFG.tmp $AGY_CFG"
  echo "  jq 'del(.mcp[\"$name\"])' $OC_CFG > $OC_CFG.tmp && mv $OC_CFG.tmp $OC_CFG"
done
