#!/bin/sh
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Falta Node.js 22 o más nuevo: https://nodejs.org"; exit 1; }
[ -f node_modules/.package-lock.json ] || npm install || exit 1
npm start
