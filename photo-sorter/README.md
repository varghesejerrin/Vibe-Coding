# Photo Sorter Dashboard (local)

Pass it a folder of pictures. It sorts them **locally** into:

- `good/` — sharp, well-exposed keepers (best copy of each duplicate group)
- `duplicates/` — exact copies and near-duplicates (perceptual hash)
- `review/` — blurry, very dark, or overexposed shots worth a human look

Nothing is ever deleted. Sorting **copies** by default and never overwrites
(`photo_1.jpg` if a name already exists). Scan is a dry-run preview first.

## Run on your Mac

```bash
cd photo-sorter
pip3 install pillow
python3 app.py
```

Open http://127.0.0.1:8765 — paste a folder path (e.g. `/Users/you/Pictures/trip`),
click **Scan**, check the Good / Duplicates / Review grids with scores, then
**Sort** to copy into subfolders inside that folder.

## CLI mode

```bash
python3 app.py --folder ~/Pictures/trip            # preview only
python3 app.py --folder ~/Pictures/trip --sort     # copy into good/ duplicates/ review/
python3 app.py --folder ~/Pictures/trip --sort --move   # move instead of copy
python3 app.py --folder ~/Pictures/trip --recursive     # include subfolders
```

## How it decides

- **Duplicates:** SHA-256 exact match, plus 8×8 average perceptual hash
  (Hamming distance ≤ 6, similar aspect ratio) for resized/recompressed copies.
  The highest-scoring copy is kept as good; the rest go to `duplicates/`.
- **Quality score (0–100, shown per photo):** sharpness (Laplacian variance, 40 pts)
  + exposure (brightness near mid-grey, 30 pts) + resolution (up to 8 MP, 30 pts).
- **Review:** sharpness < 60 (blurry), brightness < 40 (very dark), or > 225 (overexposed).

## Supported formats

JPG, PNG, WebP, BMP, GIF, TIFF. HEIC/HEIF are listed as skipped with a note
(convert to JPG first — e.g. macOS Preview → Export). Corrupt files are skipped, not crashed on.

## Safety

- Local only: dashboard binds to `127.0.0.1`, no uploads, no network calls.
- Originals untouched in copy mode; output folders are never re-scanned.
- Preview before sorting, always.
