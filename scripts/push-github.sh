#!/usr/bin/env bash
# Mengunggah DepViz ke https://github.com/danialabror/depviz (sekali jalan).
# Jalankan: bash ~/Work/final-project-app/scripts/push-github.sh
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -d .git ]; then
  git init -q -b main
fi
git add .
echo "== File yang akan diunggah: $(git diff --cached --name-only | wc -l | tr -d ' ') file"
if git diff --cached --name-only | grep -E '^(node_modules|peserta|benchmark/big-50000|benchmark/hasil-laptop)/' >/dev/null; then
  echo "Ada folder yang seharusnya diabaikan. Dibatalkan."; exit 1
fi
git diff --cached --quiet || git commit -q -m "Initial commit: DepViz"
git remote get-url origin >/dev/null 2>&1 || git remote add origin https://github.com/danialabror/depviz.git
git push -u origin main
echo "== Selesai: https://github.com/danialabror/depviz"
