#!/usr/bin/env bash
# Generate Expo icon/splash/favicon PNGs from Jake's book-with-blossoms mark.
# Source of truth (docs): docs/plan/assets/v1.png
# Prefer brand/icon-source.png when present (native 1024 of the same mark).
# Requirements: python3 with Pillow.
set -euo pipefail
if ! python3 -c 'import PIL' >/dev/null 2>&1; then
  echo "Error: python3 with Pillow is required. Install python3 and run: pip install Pillow" >&2
  exit 1
fi
brand_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
repo_root="$(CDPATH= cd -- "$brand_dir/../../../.." && pwd)"
images_dir="$brand_dir/../images"
source_png="$repo_root/docs/plan/assets/v1.png"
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
from PIL import Image, ImageEnhance

PAPER = (250, 246, 235)  # Palette.paper #faf6eb
# Android adaptive safe zone is a 66dp circle in a 108dp canvas (~r=313 on 1024).
# Scale the full artboard so subject extent stays inside that circle (was 0.84 / r≈394).
SAFE_SCALE = 0.66

source_path = Path(sys.argv[1])
images = Path(sys.argv[2])

with Image.open(source_path) as raw:
    master = raw.convert('RGBA')
if master.size != (1024, 1024):
    master = master.resize((1024, 1024), Image.Resampling.LANCZOS)

def match_paper(im: Image.Image, threshold: int = 40) -> Image.Image:
    """Recolor near-background pixels to exact PAPER so splash/adaptive show no faint square."""
    rgb = im.convert('RGB')
    px = rgb.load()
    corner = px[8, 8]
    out = rgb.copy()
    op = out.load()
    w, h = out.size
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            dist = abs(r - corner[0]) + abs(g - corner[1]) + abs(b - corner[2])
            if dist <= threshold:
                op[x, y] = PAPER
    return out

def save_rgb(im: Image.Image, path: Path) -> None:
    """Write opaque RGB PNG (not indexed), matching #33 output style."""
    im.convert('RGB').save(path, format='PNG', optimize=True, compress_level=9)

papered = match_paper(master)

# App icon + splash: full-bleed opaque RGB on exact paper.
save_rgb(papered, images / 'icon.png')
save_rgb(papered, images / 'splash-icon.png')

# Adaptive foreground: scale into safe zone on solid paper.
inner = int(1024 * SAFE_SCALE)
offset = (1024 - inner) // 2
fg = Image.new('RGB', (1024, 1024), PAPER)
scaled = papered.resize((inner, inner), Image.Resampling.LANCZOS)
fg.paste(scaled, (offset, offset))
save_rgb(fg, images / 'android-icon-foreground.png')

# Monochrome silhouette (same safe-zone scale) for Android themed icons.
rgb = papered
pixels = rgb.load()
alpha = Image.new('L', (1024, 1024), 0)
ap = alpha.load()
for y in range(1024):
    for x in range(1024):
        r, g, b = pixels[x, y]
        dist = abs(r - PAPER[0]) + abs(g - PAPER[1]) + abs(b - PAPER[2])
        if dist > 40:
            lum = int(0.299 * r + 0.587 * g + 0.114 * b)
            ap[x, y] = max(0, min(255, 255 - lum + 40))
mono_l = Image.new('L', (1024, 1024), 0)
mono_inner = alpha.resize((inner, inner), Image.Resampling.LANCZOS)
mono_l.paste(mono_inner, (offset, offset))
mono_l = mono_l.point(lambda v: 255 if v > 40 else 0)
mono = Image.merge('RGBA', (
    Image.new('L', (1024, 1024), 0),
    Image.new('L', (1024, 1024), 0),
    Image.new('L', (1024, 1024), 0),
    mono_l,
))
mono.save(images / 'android-icon-monochrome.png', format='PNG', optimize=True, compress_level=9)

# Favicon 48x48 with slight contrast for small-size readability (RGB, not indexed).
fav = papered.resize((48, 48), Image.Resampling.LANCZOS)
fav = ImageEnhance.Contrast(fav).enhance(1.15)
fav = ImageEnhance.Sharpness(fav).enhance(1.25)
save_rgb(fav, images / 'favicon.png')

print('Wrote icon.png, splash-icon.png, android-icon-foreground.png,')
print('android-icon-monochrome.png, favicon.png from', source_path)
print(f'SAFE_SCALE={SAFE_SCALE} inner={inner}')
for name in ['icon.png', 'splash-icon.png', 'android-icon-foreground.png', 'android-icon-monochrome.png', 'favicon.png']:
    im = Image.open(images / name)
    print(f'  {name}: {im.mode} {im.size} {(images / name).stat().st_size} bytes')
PYTHON
