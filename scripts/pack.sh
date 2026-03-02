#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT_DIR/dist"
ZIP_NAME="doctolib-smart-sort.zip"

mkdir -p "$OUT_DIR"
rm -f "$OUT_DIR/$ZIP_NAME"

# Files to include in Chrome Web Store package
# IMPORTANT: use extension-relative paths (no absolute machine paths inside the zip).
cd "$ROOT_DIR"
zip -r "$OUT_DIR/$ZIP_NAME" \
  manifest.json \
  content.js \
  style.css \
  utils \
  icons \
  -x "*/.DS_Store"

echo "Created $OUT_DIR/$ZIP_NAME"
