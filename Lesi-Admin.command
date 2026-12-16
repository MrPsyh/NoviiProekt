#!/bin/bash
# Lesi Admin: двойной клик на Mac (или ./Lesi-Admin.command в Linux)
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then echo "Установи Node.js: https://nodejs.org"; open https://nodejs.org 2>/dev/null; read -r; exit 1; fi
[ -d node_modules/qrcode ] || npm install --omit=dev --no-audit --no-fund
node admin/server.js
