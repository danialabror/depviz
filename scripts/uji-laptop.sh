#!/usr/bin/env bash
# Pengujian di laptop uji (BAB 4: Tabel 4.6, 4.14, 4.15).
# Jalankan dari folder final-project-app:   bash scripts/uji-laptop.sh
# Syarat: Docker Desktop sudah berjalan dan laptop terhubung ke internet.
set -u
cd "$(dirname "$0")/.."
OUT=benchmark/hasil-laptop
REPOS="$HOME/Work/ta-repos"
mkdir -p "$OUT" "$REPOS"

if ! docker info >/dev/null 2>&1; then
  echo "Docker Desktop belum berjalan. Buka Docker Desktop, tunggu sampai siap, lalu jalankan lagi."
  exit 1
fi

echo "== 1/4 Spesifikasi laptop =="
{
  echo "# Spesifikasi laptop uji ($(date '+%Y-%m-%d %H:%M'))"
  system_profiler SPHardwareDataType 2>/dev/null | grep -E "Model Name|Model Identifier|Chip|Total Number of Cores|Memory"
  system_profiler SPDisplaysDataType 2>/dev/null | grep -E "Chipset Model|Type:" | head -2
  system_profiler SPStorageDataType 2>/dev/null | grep -E "Physical Drive|Medium Type|Capacity" | head -3
  sw_vers
  echo "Docker server: $(docker version --format '{{.Server.Version}}')"
  echo "Docker CPU   : $(docker info --format '{{.NCPU}}')"
  echo "Docker RAM   : $(docker info --format '{{.MemTotal}}') byte"
  echo "Chrome       : $(/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --version 2>/dev/null)"
} | tee "$OUT/spesifikasi.txt"

echo "== 2/4 Mengunduh repositori uji (commit sama dengan Tabel 3.2) =="
fetch() { # repo-url folder commit
  if [ ! -d "$REPOS/$2/.git" ]; then
    mkdir -p "$REPOS/$2" && git -C "$REPOS/$2" init -q
  fi
  git -C "$REPOS/$2" fetch -q --depth 1 "$1" "$3" && git -C "$REPOS/$2" checkout -q FETCH_HEAD
  echo "$2 $(git -C "$REPOS/$2" rev-parse --short HEAD)"
}
fetch https://github.com/excalidraw/excalidraw.git excalidraw 4a12effe9a774816dcdaf2cd9d40adf3c246c9b5
fetch https://github.com/documenso/documenso.git documenso b5d70eefb197e074aff219e0d101736918dfbf66

echo "== 3/4 Pengujian kinerja di dalam kontainer Docker (beberapa menit) =="
docker run --rm -v "$PWD":/src:ro -v "$REPOS":/repos:ro node:22-alpine sh -c \
  "mkdir /app && cd /src && tar --exclude=node_modules --exclude=benchmark/hasil-laptop -cf - . | tar -xf - -C /app && cd /app && npm ci --no-audit --no-fund >/dev/null 2>&1 && \
   npm run bench:performance --silent && npm run bench:performance --silent -- /repos/excalidraw /repos/documenso" \
  2>&1 | tee "$OUT/kinerja.txt"

echo "== 4/4 Menjalankan DepViz di Docker untuk pengujian fungsional =="
PROJECT_DIR="$PWD/sample-project" docker compose -f docker-compose.yml -f docker-compose.uji.yml up -d --build 2>&1 | tail -3
echo
echo "Selesai. Hasil tersimpan di $OUT/. DepViz berjalan di http://localhost:4173"
echo "Beri tahu Claude bahwa skrip sudah selesai."
