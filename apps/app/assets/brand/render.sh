#!/usr/bin/env bash
# Requirements: rsvg-convert (librsvg) and python3 with Pillow.
set -euo pipefail
if ! command -v rsvg-convert >/dev/null 2>&1; then
  echo "Error: rsvg-convert is required. Install librsvg and ensure rsvg-convert is on PATH." >&2
  exit 1
fi
if ! python3 -c 'import PIL' >/dev/null 2>&1; then
  echo "Error: python3 with Pillow is required. Install python3 and run: pip install Pillow" >&2
  exit 1
fi
brand_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
images_dir="$brand_dir/../images"
mkdir -p "$images_dir"
rsvg-convert -w 1024 -h 1024 "$brand_dir/icon.svg" -o "$images_dir/icon.png"
rsvg-convert -w 1024 -h 1024 "$brand_dir/adaptive-foreground.svg" -o "$images_dir/android-icon-foreground.png"
rsvg-convert -w 1024 -h 1024 "$brand_dir/monochrome.svg" -o "$images_dir/android-icon-monochrome.png"
rsvg-convert -w 48 -h 48 "$brand_dir/icon.svg" -o "$images_dir/favicon.png"
rsvg-convert -w 1024 -h 1024 "$brand_dir/splash.svg" -o "$images_dir/splash-icon.png"
python3 - "$images_dir" <<'PYTHON'
from pathlib import Path
import sys
from PIL import Image
images = Path(sys.argv[1])
with Image.open(images / 'icon.png') as source:
    rgba = source.convert('RGBA')
    flattened = Image.new('RGB', rgba.size, '#f5e1e3')
    flattened.paste(rgba, mask=rgba.getchannel('A'))
    flattened.save(images / 'icon.png')
PYTHON
