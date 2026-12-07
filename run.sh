#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV_PY="$ROOT_DIR/.venv/bin/python"

if [[ ! -x "$VENV_PY" ]]; then
  echo "Python virtualenv not found at $ROOT_DIR/.venv."
  echo "Run: python3 -m venv .venv && ./.venv/bin/python -m pip install -e '.[dev]'"
  exit 1
fi

export PYTHONPATH="$ROOT_DIR/backend"
"$VENV_PY" -m app.db.seed

echo ""
echo "======================================"
echo " Starting SiteLens Backend & Frontend "
echo "======================================"
echo "API + Swagger:  http://127.0.0.1:8000/docs"
echo "Amber MCP HTTP: http://127.0.0.1:8001/mcp"
echo "Web Workbench:  http://127.0.0.1:3000"
echo "Press Ctrl+C to stop all services cleanly."
echo ""

cleanup() {
  echo ""
  echo "Stopping SiteLens servers..."
  kill "${API_PID:-}" "${MCP_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

"$VENV_PY" -m uvicorn app.main:app --host 127.0.0.1 --port 8000 &
API_PID=$!

"$VENV_PY" -m app.mcp_server --transport streamable-http --host 127.0.0.1 --port 8001 &
MCP_PID=$!

cd "$ROOT_DIR/web"
npm run dev
