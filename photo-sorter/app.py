#!/usr/bin/env python3
"""
Photo Sorter Dashboard (local only)

Scan a folder of pictures, group exact + near duplicates, score quality
(sharpness / exposure / resolution), then copy into good/ duplicates/ review/.
Originals are never deleted. Copy is the default; --move is opt-in.

Run dashboard:  python3 app.py            -> http://127.0.0.1:8765
CLI preview:    python3 app.py --folder /path/to/photos
CLI sort:       python3 app.py --folder /path/to/photos --sort
CLI move:       python3 app.py --folder /path/to/photos --sort --move
"""
import argparse, hashlib, io, json, math, os, shutil, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs, quote, unquote

try:
    from PIL import Image, ImageFilter, ImageStat
except ImportError:
    sys.exit("Pillow is required:  pip3 install pillow")

SUPPORTED = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tif", ".tiff"}
UNSUPPORTED_NOTE = {".heic", ".heif"}
OUTPUT_DIRS = {"good", "duplicates", "review"}
NEAR_DUP_MAX_HAMMING = 6   # out of 64 bits (8x8 average hash)


# ---------- image analysis ----------

def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def average_hash(img: Image.Image) -> int:
    """8x8 average (perceptual) hash as a 64-bit int."""
    small = img.convert("L").resize((8, 8))
    px = list(small.getdata())
    avg = sum(px) / len(px)
    bits = 0
    for p in px:
        bits = (bits << 1) | (1 if p > avg else 0)
    return bits


def hamming(a: int, b: int) -> int:
    return bin(a ^ b).count("1")


def analyze(path: Path) -> dict:
    with Image.open(path) as img:
        img.load()
        w, h = img.size
        gray = img.convert("L")
        # sharpness: variance of Laplacian on a downscaled copy
        scale = min(1.0, 512 / max(w, h))
        g = gray.resize((max(1, int(w * scale)), max(1, int(h * scale)))) if scale < 1 else gray
        lap = g.filter(ImageFilter.Kernel((3, 3), (0, 1, 0, 1, -4, 1, 0, 1, 0), scale=1, offset=128))
        sharpness = ImageStat.Stat(lap).var[0]
        brightness = ImageStat.Stat(gray.resize((64, 64))).mean[0]
        ahash = average_hash(img)

    megapixels = w * h / 1e6
    # Explainable 0-100 score: sharpness 40 + exposure 30 + resolution 30
    sharp_pts = 40 * min(1.0, math.log10(sharpness + 1) / 3.0)          # ~1000 var = full
    exposure_pts = 30 * max(0.0, 1.0 - abs(brightness - 128) / 128)     # mid-grey best
    res_pts = 30 * min(1.0, megapixels / 8.0)                            # 8 MP = full
    score = round(sharp_pts + exposure_pts + res_pts, 1)

    reasons = []
    if sharpness < 60:
        reasons.append(f"blurry (sharpness {sharpness:.0f})")
    if brightness < 40:
        reasons.append(f"very dark (brightness {brightness:.0f}/255)")
    if brightness > 225:
        reasons.append(f"overexposed (brightness {brightness:.0f}/255)")

    return {
        "path": str(path), "name": path.name, "width": w, "height": h,
        "megapixels": round(megapixels, 2), "size_bytes": path.stat().st_size,
        "sharpness": round(sharpness, 1), "brightness": round(brightness, 1),
        "score": score, "sha256": sha256_of(path), "ahash": ahash,
        "quality_issues": reasons,
    }


def scan_folder(folder: Path, recursive: bool = False) -> dict:
    folder = folder.expanduser().resolve()
    if not folder.is_dir():
        raise ValueError(f"Not a folder: {folder}")
    candidates = folder.rglob("*") if recursive else folder.iterdir()
    photos, skipped = [], []
    for p in sorted(candidates):
        if not p.is_file():
            continue
        if any(part in OUTPUT_DIRS for part in p.relative_to(folder).parts[:-1]):
            continue  # never re-scan our own output folders
        ext = p.suffix.lower()
        if ext in UNSUPPORTED_NOTE:
            skipped.append({"name": p.name, "reason": "HEIC/HEIF not supported yet — convert to JPG first"})
        elif ext in SUPPORTED:
            try:
                photos.append(analyze(p))
            except Exception as e:  # corrupt / unreadable image
                skipped.append({"name": p.name, "reason": f"could not read image ({e})"})

    # --- duplicate grouping (union-find over exact hash + near-duplicate ahash) ---
    parent = list(range(len(photos)))
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]; i = parent[i]
        return i
    def union(i, j):
        ri, rj = find(i), find(j)
        if ri != rj:
            parent[rj] = ri
    for i in range(len(photos)):
        for j in range(i + 1, len(photos)):
            a, b = photos[i], photos[j]
            if a["sha256"] == b["sha256"]:
                union(i, j)
            elif hamming(a["ahash"], b["ahash"]) <= NEAR_DUP_MAX_HAMMING:
                # guard: similar aspect ratio, so different crops don't merge
                ra, rb = a["width"] / a["height"], b["width"] / b["height"]
                if abs(ra - rb) / max(ra, rb) < 0.15:
                    union(i, j)

    groups = {}
    for i in range(len(photos)):
        groups.setdefault(find(i), []).append(i)

    for members in groups.values():
        # keeper = best score; tie-break bigger file / more pixels
        keeper = max(members, key=lambda i: (photos[i]["score"], photos[i]["megapixels"], photos[i]["size_bytes"]))
        for i in members:
            p = photos[i]
            if len(members) > 1 and i != keeper:
                exact = p["sha256"] == photos[keeper]["sha256"]
                p["category"] = "duplicates"
                p["reason"] = (f"{'exact copy' if exact else 'near-duplicate'} of {photos[keeper]['name']}"
                               f" (kept score {photos[keeper]['score']} vs {p['score']})")
            elif p["quality_issues"]:
                p["category"] = "review"
                p["reason"] = "; ".join(p["quality_issues"])
            else:
                p["category"] = "good"
                p["reason"] = "sharp, well-exposed" + ("; best of duplicate group" if len(members) > 1 else "")

    counts = {c: sum(1 for p in photos if p["category"] == c) for c in ("good", "duplicates", "review")}
    for p in photos:
        p.pop("ahash", None); p.pop("sha256", None); p.pop("quality_issues", None)
    return {"folder": str(folder), "counts": counts, "photos": photos, "skipped": skipped}


def unique_dest(dest_dir: Path, name: str) -> Path:
    dest = dest_dir / name
    stem, suffix, n = dest.stem, dest.suffix, 1
    while dest.exists():                      # never overwrite
        dest = dest_dir / f"{stem}_{n}{suffix}"; n += 1
    return dest


def sort_photos(folder: Path, recursive: bool = False, move: bool = False, dry_run: bool = False) -> dict:
    result = scan_folder(folder, recursive)
    base = Path(result["folder"])
    actions = []
    for p in result["photos"]:
        src = Path(p["path"])
        dest_dir = base / p["category"]
        dest = unique_dest(dest_dir, src.name)
        actions.append({"from": str(src), "to": str(dest), "category": p["category"]})
        if dry_run:
            continue
        dest_dir.mkdir(exist_ok=True)
        if move:
            shutil.move(str(src), str(dest))
        else:
            shutil.copy2(str(src), str(dest))
    return {**result, "actions": actions, "dry_run": dry_run, "move": move}


# ---------- dashboard ----------

PAGE = """<!doctype html><html><head><meta charset=utf-8><title>Photo Sorter</title>
<style>body{font-family:-apple-system,system-ui,sans-serif;margin:24px;background:#111;color:#eee}
input{width:60%;padding:10px;border-radius:8px;border:1px solid #444;background:#222;color:#eee}
button{padding:10px 18px;border-radius:8px;border:0;background:#2f7cf6;color:#fff;cursor:pointer;margin-left:8px}
button:disabled{background:#444}.grid{display:flex;flex-wrap:wrap;gap:12px}
.card{width:170px;background:#1c1c1c;border-radius:10px;padding:8px}.card img{width:100%;height:120px;object-fit:cover;border-radius:6px}
.small{font-size:12px;color:#aaa;word-break:break-all}h2{margin-top:28px}</style></head><body>
<h1>📷 Photo Sorter</h1>
<p class=small>Local only. Originals are never deleted. Sort copies into good/ duplicates/ review/.</p>
<input id=folder placeholder="/Users/you/Pictures/trip">
<button onclick=scan()>Scan (preview)</button>
<button id=sortBtn onclick=sortPhotos() disabled>Sort — copy into folders</button>
<p id=status></p><div id=out></div>
<script>
let folder='';
async function scan(){folder=document.getElementById('folder').value;
 document.getElementById('status').textContent='Scanning…';
 const r=await fetch('/api/scan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({folder})});
 const d=await r.json(); render(d); document.getElementById('sortBtn').disabled=!!d.error;}
async function sortPhotos(){if(!confirm('Copy photos into good/ duplicates/ review/ inside '+folder+'? Originals stay untouched.'))return;
 const r=await fetch('/api/sort',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({folder})});
 const d=await r.json(); render(d);
 document.getElementById('status').textContent=d.error?d.error:'Done — copied '+d.actions.length+' photos. Originals untouched.';}
function render(d){const out=document.getElementById('out');
 if(d.error){document.getElementById('status').textContent='Error: '+d.error;out.innerHTML='';return;}
 document.getElementById('status').textContent='Good: '+d.counts.good+' · Duplicates: '+d.counts.duplicates+' · Review: '+d.counts.review+' · Skipped: '+d.skipped.length;
 out.innerHTML=['good','duplicates','review'].map(c=>'<h2>'+c+' ('+d.counts[c]+')</h2><div class=grid>'+
  d.photos.filter(p=>p.category===c).map(p=>'<div class=card><img src="/thumb?path='+encodeURIComponent(p.path)+'">'+
  '<div class=small><b>'+p.name+'</b><br>Score '+p.score+'/100 · '+p.megapixels+'MP<br>Sharp '+p.sharpness+' · Bright '+p.brightness+'<br>'+p.reason+'</div></div>').join('')+'</div>').join('')+
  (d.skipped.length?'<h2>Skipped</h2>'+d.skipped.map(s=>'<div class=small>'+s.name+' — '+s.reason+'</div>').join(''):'');}
</script></body></html>"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):  # quiet
        pass

    def _send(self, code, body, ctype="application/json"):
        data = body if isinstance(body, bytes) else body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/":
            self._send(200, PAGE, "text/html; charset=utf-8")
        elif u.path == "/thumb":
            path = Path(unquote(parse_qs(u.query).get("path", [""])[0]))
            if path.suffix.lower() not in SUPPORTED or not path.is_file():
                return self._send(404, json.dumps({"error": "not found"}))
            with Image.open(path) as img:
                img = img.convert("RGB"); img.thumbnail((340, 240))
                buf = io.BytesIO(); img.save(buf, "JPEG", quality=80)
            self._send(200, buf.getvalue(), "image/jpeg")
        else:
            self._send(404, json.dumps({"error": "not found"}))

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", 0))
            payload = json.loads(self.rfile.read(length) or b"{}")
            folder = Path(payload.get("folder", "")).expanduser()
            if self.path == "/api/scan":
                result = scan_folder(folder, bool(payload.get("recursive")))
            elif self.path == "/api/sort":
                result = sort_photos(folder, bool(payload.get("recursive")), move=bool(payload.get("move")))
            else:
                return self._send(404, json.dumps({"error": "not found"}))
            self._send(200, json.dumps(result))
        except Exception as e:
            self._send(400, json.dumps({"error": str(e)}))


def main():
    ap = argparse.ArgumentParser(description="Photo Sorter Dashboard (local)")
    ap.add_argument("--folder", help="folder of pictures (CLI mode)")
    ap.add_argument("--sort", action="store_true", help="copy into good/ duplicates/ review/ (default: preview only)")
    ap.add_argument("--move", action="store_true", help="move instead of copy (with --sort)")
    ap.add_argument("--recursive", action="store_true", help="include subfolders (output folders are always skipped)")
    ap.add_argument("--port", type=int, default=8765)
    args = ap.parse_args()

    if args.folder:
        result = sort_photos(Path(args.folder), args.recursive, move=args.move, dry_run=not args.sort)
        print(f"Folder: {result['folder']}")
        print(f"Good: {result['counts']['good']}  Duplicates: {result['counts']['duplicates']}  "
              f"Review: {result['counts']['review']}  Skipped: {len(result['skipped'])}")
        for p in result["photos"]:
            print(f"  [{p['category']:10}] {p['name']}  score={p['score']}  {p['reason']}")
        for s in result["skipped"]:
            print(f"  [skipped   ] {s['name']}  {s['reason']}")
        print("Preview only — re-run with --sort to copy." if not args.sort
              else f"{'Moved' if args.move else 'Copied'} {len(result['actions'])} photos. Originals {'moved' if args.move else 'untouched'}.")
        return

    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"Photo Sorter dashboard: http://127.0.0.1:{args.port}  (Ctrl+C to stop)")
    server.serve_forever()


if __name__ == "__main__":
    main()
