#!/usr/bin/env bash
# OPC Octopus · local demo (no config, changes nothing)
#
# Usage:
#   ./scripts/demo.sh
#   ./scripts/demo.sh --month 2026-12 --today 2026-12-12 --lang en
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MONTH="${MONTH:-2026-12}"
TODAY="${TODAY:-2026-12-12}"
LANG_CODE="${LANG_CODE:-zh}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --month) MONTH="$2"; shift 2 ;;
    --today) TODAY="$2"; shift 2 ;;
    --lang)  LANG_CODE="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 1 ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "node not found. Install Node 20+ (https://nodejs.org) first." >&2
  exit 1
fi

echo "── opc status ─────────────────────────────────────────"
node "$ROOT/bin/opc.js" status \
  --ledger "$ROOT/examples/sample-ledger.json" \
  --config "$ROOT/examples/sample-config.json" \
  --today "$TODAY" --lang "$LANG_CODE"

echo
echo "── opc report (first 40 lines; full version in examples/) ──"
node "$ROOT/bin/opc.js" report \
  --ledger "$ROOT/examples/sample-ledger.json" \
  --config "$ROOT/examples/sample-config.json" \
  --month "$MONTH" --lang "$LANG_CODE" | head -40

echo
echo "Use your own ledger:"
echo "  node bin/opc.js import --from <dsh-ledger.json> --dir .demo"
echo "  node bin/opc.js report --dir .demo"
