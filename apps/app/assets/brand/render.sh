#!/usr/bin/env bash
set -euo pipefail
brand_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
images_dir="$brand_dir/../images"
mkdir -p "$images_dir"
/usr/bin/rsvg-convert -w 1024 -h 1024 "$brand_dir/icon.svg" -o "$images_dir/icon.png"
/usr/bin/rsvg-convert -w 1024 -h 1024 "$brand_dir/adaptive-foreground.svg" -o "$images_dir/android-icon-foreground.png"
/usr/bin/rsvg-convert -w 1024 -h 1024 "$brand_dir/monochrome.svg" -o "$images_dir/android-icon-monochrome.png"
/usr/bin/rsvg-convert -w 48 -h 48 "$brand_dir/icon.svg" -o "$images_dir/favicon.png"
/usr/bin/rsvg-convert -w 1024 -h 1024 "$brand_dir/splash.svg" -o "$images_dir/splash-icon.png"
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
Image.new('RGB', (1024, 1024), '#f5e1e3').save(images / 'android-icon-background.png')
PYTHON
