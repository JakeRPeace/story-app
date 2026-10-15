# Brand icon assets

Source of truth (docs): [`docs/plan/assets/v1.png`](../../../../docs/plan/assets/v1.png) — Jake's 2026-10-15 pick (book with blossoms).

Working master: `icon-source.png` (native 1024×1024 of the same mark). `render.sh` prefers this over upscaling the 512 docs reference.

Regenerate Expo PNGs into `../images/`:

```bash
./render.sh
```

Adaptive foreground/monochrome use `SAFE_SCALE=0.66` so the mark fits inside Android's 66dp safe circle. Splash/adaptive paper is `#faf6eb`. Light-only for Roadmap 2b.
