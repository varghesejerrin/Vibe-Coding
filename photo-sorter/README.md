# Photo Sorter

Pass it a folder of pictures. It sorts them into:

- `good/` — sharp, well-exposed keepers (best copy of each duplicate group)
- `duplicates/` — exact copies and near-duplicates (perceptual hash)
- `review/` — blurry, very dark, or overexposed shots worth a human look
- `edited/` — enhanced copies you save from the editor (originals untouched)

Nothing is ever deleted or overwritten. Sorting **copies**; if a name already
exists in the destination, a number is added (`photo_1.jpg`). Scan is a
dry-run preview first.

## 🌐 Live version (GitHub Pages) — recommended

**https://varghesejerrin.github.io/Vibe-Coding/photo-sorter/**
(live after PR #2 merges to `main`)

Open it in **Chrome or Edge** (folder access needs the File System Access API):

1. **Choose source folder** — where your pictures are.
2. **Choose destination folder** — below it; sorted copies go there.
3. **Scan (preview)** — Good / Duplicates / Review grids with scores.
4. **Sort** — copies into `good/ duplicates/ review/` in the destination.
5. Click any photo to **edit** it, or **Auto-enhance all good photos**.

🔒 Photos never leave your computer — scanning, sorting and editing all happen
in the browser tab. Nothing is uploaded.

Other browsers (Safari/Firefox): you can still pick a source folder, scan and
edit; sorted photos download as a ZIP instead of writing to a destination folder.

## Editing tools

Implemented (ask to change/add): **Auto Enhance** one-click, manual sliders for
brightness / contrast / saturation / sharpness / warmth, **before/after**
comparison slider, **batch auto-enhance** for all good photos, non-destructive
save to `edited/`. Not yet: crop/rotate, filters, denoise, resize/compress.

## How it decides

- **Duplicates:** SHA-256 exact match, plus 8×8 average perceptual hash
  (Hamming distance ≤ 6, similar aspect ratio) for resized/recompressed copies.
  The highest-scoring copy is kept as good; the rest go to `duplicates/`.
- **Quality score (0–100, shown per photo):** sharpness (Laplacian variance, 40 pts)
  + exposure (brightness near mid-grey, 30 pts) + resolution (up to 8 MP, 30 pts).
- **Review:** sharpness < 60 (blurry), brightness < 40 (very dark), or > 225 (overexposed).

## Supported formats

JPG, PNG, WebP, GIF, BMP (browser version). HEIC/HEIF are listed as skipped —
convert to JPG first (e.g. macOS Preview → Export). Corrupt files are skipped.

## Python backup version (local)

`app.py` is the original local dashboard/CLI, kept as a backup:

```bash
cd photo-sorter
pip3 install pillow
python3 app.py            # http://127.0.0.1:8765
python3 app.py --folder ~/Pictures/trip            # preview only
python3 app.py --folder ~/Pictures/trip --sort     # copy into good/ duplicates/ review/
```

## Safety

- Browser version: no uploads, no external scripts/CDNs, single `index.html`.
- Python version binds to `127.0.0.1` only.
- Originals untouched; output folders are never re-scanned; preview before sorting.
