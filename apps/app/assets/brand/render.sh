#!/usr/bin/env bash
# Deterministically render Storytime assets from the checked-in SVG master using Inkscape.
set -euo pipefail
command -v inkscape >/dev/null || { echo 'Inkscape is required.' >&2; exit 1; }
brand_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
images_dir="$brand_dir/../images"
master="$brand_dir/storytime-icon.svg"
mkdir -p "$images_dir"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT

# Full-bleed launcher icon (explicit RGB) and compact web favicon.
inkscape "$master" --export-filename="$images_dir/icon.png" --export-width=1024 --export-height=1024 --export-png-color-mode=RGB_8
inkscape "$master" --export-filename="$images_dir/favicon.png" --export-width=48 --export-height=48 --export-png-color-mode=RGB_8

# Transparent safe-zone foreground, centered at 66% to fit Android's adaptive mask.
sed -e 's|<rect width="1024" height="1024" fill="#F3EADB"/>||' \
    -e 's|transform="translate(512 499) scale(0.974) translate(-627.5 -503)"|transform="translate(174.08 174.08) scale(0.66) translate(512 499) scale(0.974) translate(-627.5 -503)"|' \
    "$master" > "$tmp_dir/adaptive.svg"
inkscape "$tmp_dir/adaptive.svg" --export-filename="$images_dir/android-icon-foreground.png" --export-width=1024 --export-height=1024 --export-png-color-mode=RGBA_8

# Monochrome mask uses solid black artwork with transparent eye holes cut by an SVG mask.
sed -e 's|<rect width="1024" height="1024" fill="#F3EADB"/>||' \
    -e 's|transform="translate(512 499) scale(0.974) translate(-627.5 -503)"|transform="translate(174.08 174.08) scale(0.66) translate(512 499) scale(0.974) translate(-627.5 -503)"|' \
    -e 's|<g id="book" transform=|<g id="book" mask="url(#eye-mask)" transform=|' \
    -e 's|#1D2C3C|#000000|g' -e 's|#BD9B7D|#000000|g' -e 's|#977657|#000000|g' \
    -e '/<g id="book"/i\    <mask id="eye-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><rect width="1024" height="1024" fill="white"/><circle cx="561" cy="265" r="18" fill="black"/><circle cx="751" cy="330" r="14" fill="black"/></mask>' \
    "$master" > "$tmp_dir/monochrome.svg"
inkscape "$tmp_dir/monochrome.svg" --export-filename="$images_dir/android-icon-monochrome.png" --export-width=1024 --export-height=1024 --export-png-color-mode=RGBA_8

# Splash artboard background matches Expo's configured oatmeal color exactly.
inkscape "$master" --export-filename="$images_dir/splash-icon.png" --export-width=1024 --export-height=1024 --export-png-color-mode=RGB_8

printf 'Rendered icon.png, splash-icon.png, android-icon-foreground.png, android-icon-monochrome.png, and favicon.png from %s\n' "$master"
