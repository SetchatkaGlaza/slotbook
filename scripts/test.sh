#!/usr/bin/env bash
# Автотесты: pytest (расчёт окон, запись и правила салона, подпись Telegram, бот, админка) и vitest.
#   ./scripts/test.sh               всё
#   ./scripts/test.sh --backend     только pytest
# Тесты работают на временной базе и подменяют Telegram Bot API: сеть и токен не нужны.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv
fi
.venv/bin/python -m pip install -q -r backend/requirements-dev.txt
(cd backend && ../.venv/bin/python -m pytest -q)
if [ "${1:-}" != "--backend" ]; then
  if command -v npm >/dev/null 2>&1; then
    (cd frontend && { [ -d node_modules ] || npm ci; } && npm test && npm run typecheck)
  else
    echo "Node.js не найден: тесты фронтенда пропущены"
  fi
fi
