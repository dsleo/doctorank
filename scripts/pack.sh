#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT_DIR/dist"
ZIP_NAME="doctolib-smart-sort.zip"

mkdir -p "$OUT_DIR"
rm -f "$OUT_DIR/$ZIP_NAME"

# Files to include in Chrome Web Store package
zip -r "$OUT_DIR/$ZIP_NAME" \
  "$ROOT_DIR/manifest.json" \
  "$ROOT_DIR/content.js" \
  "$ROOT_DIR/style.css" \
  "$ROOT_DIR/utils" \
  "$ROOT_DIR/icons" \
  -x "*/.DS_Store"

echo "Created $OUT_DIR/$ZIP_NAME"
