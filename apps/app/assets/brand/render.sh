#!/usr/bin/env bash
# Generate Expo icon/splash/favicon PNGs from Jake's book-with-blossoms mark.
# Source of truth: docs/plan/assets/v1.png
# Requirements: python3 with Pillow.
set -euo pipefail
if ! python3 -c 'import PIL' >/dev/null 2>&1; then
  echo "Error: python3 with Pillow is required. Install python3 and run: pip install Pillow" >&2
  exit 1
fi
brand_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
repo_root="$(CDPATH= cd -- "$brand_dir/../../../.." && pwd)"
# brand is apps/app/assets/brand -> repo root is 4 levels up? 
# brand -> assets -> app -> apps -> root = 4 levels. Yes.
images_dir="$brand_dir/../images"
source_png="$repo_root/docs/plan/assets/v1.png"
# Optional 1024 working master beside render.sh (same mark); prefer if present.
if [[ -f "$brand_dir/icon-source.png" ]]; then
  source_png="$brand_dir/icon-source.png"
fi
if [[ ! -f "$source_png" ]]; then
  echo "Error: missing source mark at $source_png" >&2
  exit 1
fi
mkdir -p "$images_dir"
python3 - "$source_png" "$images_dir" <<'PYTHON'
from pathlib import Path
import sys
import io
from PIL import Image, ImageEnhance

PAPER = (250, 246, 235)  # Palette.paper #faf6eb
SAFE_SCALE = 0.84

source_path = Path(sys.argv[1])
images = Path(sys.argv[2])

with Image.open(source_path) as raw:
    master = raw.convert('RGBA')
if master.size != (1024, 1024):
    master = master.resize((1024, 1024), Image.Resampling.LANCZOS)

def save_png(im: Image.Image, path: Path, *, colors: int | None = None) -> None:
    if colors is not None and im.mode in ('RGB', 'L'):
        q = im.quantize(colors=colors, method=Image.Quantize.MEDIANCUT)
        q.save(path, format='PNG', optimize=True, compress_level=9)
    else:
        im.save(path, format='PNG', optimize=True, compress_level=9)

# App icon: opaque RGB.
icon_rgb = master.convert('RGB')
save_png(icon_rgb, images / 'icon.png', colors=256)

# Splash: same opaque mark (Expo composites on backgroundColor).
save_png(icon_rgb, images / 'splash-icon.png', colors=256)

# Adaptive foreground: scale into safe zone on paper (matches backgroundColor), then quantize.
inner = int(1024 * SAFE_SCALE)
offset = (1024 - inner) // 2
fg_canvas = Image.new('RGBA', (1024, 1024), (*PAPER, 255))
scaled = master.resize((inner, inner), Image.Resampling.LANCZOS)
fg_canvas.paste(scaled, (offset, offset), scaled)
save_png(fg_canvas.convert('RGB'), images / 'android-icon-foreground.png', colors=256)

# Monochrome silhouette for Android themed icons.
rgb = master.convert('RGB')
pixels = rgb.load()
corner = pixels[8, 8]
alpha = Image.new('L', (1024, 1024), 0)
ap = alpha.load()
for y in range(1024):
    for x in range(1024):
        r, g, b = pixels[x, y]
        dist = abs(r - corner[0]) + abs(g - corner[1]) + abs(b - corner[2])
        if dist > 45:
            lum = int(0.299 * r + 0.587 * g + 0.114 * b)
            ap[x, y] = max(0, min(255, 255 - lum + 40))
mono_l = Image.new('L', (1024, 1024), 0)
mono_inner = alpha.resize((inner, inner), Image.Resampling.LANCZOS)
mono_l.paste(mono_inner, (offset, offset))
# Threshold to 1-bit-ish for small file
mono_l = mono_l.point(lambda v: 255 if v > 40 else 0)
mono = Image.merge('RGBA', (
    Image.new('L', (1024, 1024), 0),
    Image.new('L', (1024, 1024), 0),
    Image.new('L', (1024, 1024), 0),
    mono_l,
))
mono.save(images / 'android-icon-monochrome.png', format='PNG', optimize=True, compress_level=9)

# Favicon 48x48 with slight contrast for small-size readability.
fav = icon_rgb.resize((48, 48), Image.Resampling.LANCZOS)
fav = ImageEnhance.Contrast(fav).enhance(1.15)
fav = ImageEnhance.Sharpness(fav).enhance(1.25)
save_png(fav, images / 'favicon.png', colors=64)

print('Wrote icon.png, splash-icon.png, android-icon-foreground.png,')
print('android-icon-monochrome.png, favicon.png from', source_path)
for name in ['icon.png', 'splash-icon.png', 'android-icon-foreground.png', 'android-icon-monochrome.png', 'favicon.png']:
    print(f'  {name}: {(images / name).stat().st_size} bytes')
PYTHON
