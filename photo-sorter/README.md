# Tessavue

**Your photos. Sorted. Beautifully.**

Release: `v1.0.0-2026-12-29` · PR33 (footer shows this on every page)

> Release process: bump `TESSAVUE_RELEASE` in `design.js` (and the
> `?v=` cache-bust on changed assets) on **every** release/PR merge,
> so the footer/bottom badge always shows the latest build. Same
> footer-version rule applies to the JJ stock dashboard.

By Tesseract Photography — a KJV Holdings product.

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

### Pages

| Page | URL | What |
|---|---|---|
| Home | `index.html` | Hero, features, login on the side: **User | Admin** main tabs; inside User, small **Log in | Sign up** sub-tabs, **Continue with Google**, and one **Submit** button |
| Sort | `sort.html` | Source + destination folders, scan, good/duplicates/review, sort/ZIP, batch auto-fix |
| Editor | `editor.html` | Pro tools, presets, recommendations, before/after, export. Clicking a photo on Sort hands it to Editor via IndexedDB (stays on device); or open a single photo directly |
| About | `about.html` | KJV Holdings: AI agents for small businesses (setup + monthly), websites, consulting, Tesseract Photography (An Ashna Jerrin Production, coming soon), contact kjvholdingcompany@gmail.com. Login-gated like other pages |
| Admin | `admin.html` | Usage monitoring. Hidden from users: no Admin link appears anywhere for non-admin/logged-out visitors — it only appears after a verified admin login. Direct URL is still blocked by Firestore rules + access-denied for non-admins |

Login gate: logged out, Home shows only a minimal login page (name, tagline,
User/Admin tabs with Log in/Sign up sub-tabs and Continue with Google,
privacy line) — features, nav links and tool details stay
hidden until login, with no flash while auth resolves. Direct Sort/Editor
visits while logged out redirect to the login page. Login is shared across
all pages (Firebase Auth). Sort/Editor show a login
prompt linking Home when logged out.

Open it in **Chrome or Edge** (folder access needs the File System Access API):

1. **Choose source folder** — where your pictures are.
2. **Choose destination folder** — below it; sorted copies go there.
3. **Scan (preview)** — Good / Duplicates / Review grids with scores.
4. **Sort** — copies into `good/ duplicates/ review/` in the destination.
5. Click any photo to **edit** it on the Editor page, or **Auto-enhance all good photos**.

🔒 Photos never leave your computer — scanning, sorting and editing all happen
in the browser tab. Nothing is uploaded.

## Login + admin usage monitoring (Firebase)

Login card: **User | Admin** main tabs. Inside User, small **Log in |
Sign up** sub-tabs ("Welcome back" / "Create your account") with one
full-width **Submit** button, Forgot password in Log in mode, and
**Continue with Google** at the top (works for both sign-up and log-in;
new Google users are signed up, returning users logged in). Email sign-up
asks to confirm the password, checks they match live, and requires 8+
characters with uppercase, lowercase and a number (strength meter shown).
If a Google sign-in uses an email that already has an email/password
account, the user enters that password once to link the two — afterwards
either method logs into the same account. Admin tab is log-in only (no
sign-up) and requires a verified admin email. Note: Google sign-in also
needs the Google provider enabled and this site added under Authorized
domains in the Firebase console (see [SETUP_FIREBASE.md](SETUP_FIREBASE.md));
until then the button shows a friendly not-enabled message and email login
is unaffected.

Users sign up / log in with email + password or Google (Firebase Auth);
usage events
(feature names + counts only, never photo names) go to Firestore, and the
admin dashboard at `admin.html` shows total users, logins today/7d/30d,
scans, photos sorted, most-used features/tools/presets, daily active users,
per-user activity and recent events. Admin = email in `ADMIN_EMAILS`
(`firebase-config.js`) or `role: "admin"` in Firestore.

**Connected:** Firebase project `photo-sorter-kjv` (free Spark),
Email/Password auth enabled, Firestore in `us-east1`, admin
`varghesejerrinjoe@gmail.com`. Login required once live. See
[SETUP_FIREBASE.md](SETUP_FIREBASE.md).

Other browsers (Safari/Firefox): you can still pick a source folder, scan and
edit; sorted photos download as a ZIP instead of writing to a destination folder.

## Editing tools (pro)

Click any photo to open the editor:

- **Auto Enhance (photographer plan)** — each photo is metered on its
  subject (centre/saliency/skin weighting, no ML, on-device), then edited
  per photo: exposure with highlight protection, histogram-zone tone,
  contrast curve from dynamic range, white balance from neutral pixels
  (golden light preserved), vibrance with skin protection, and
  clarity/texture/sharpening/noise from measured quality. RAW previews
  get a gentler plan. Reasons + exact settings show in the Editor and
  on Sort cards; batch mode plans every photo individually.
- **Recommendation tool** — analyses histogram clipping, exposure, colour cast,
  saturation, contrast, sharpness, noise, centre-vs-edge brightness and horizon
  tilt; shows a photo **grade (A–E)**, suggested preset, and plain-English fixes
  ("Highlights clipped 8% — reduce highlights −48") each with a one-click **Apply**.
  **Apply all recommendations**, or **Auto-fix all good photos** in batch.
- **Presets** — Portrait, Landscape Vivid, Golden Hour, Moody, B&W Pro,
  Wedding Soft, Street, Vivid Pop, Soft Matte, Mono Grain.
- **Basic** — exposure (EV), brightness, contrast, highlights, shadows, whites,
  blacks, clarity, texture, dehaze, vibrance, saturation, temperature, tint.
- **HSL colour mixer** — hue/saturation/luminance for reds, oranges, yellows,
  greens, blues.
- **Tone curve** — linear / medium / strong presets + draggable points.
- **Detail** — sharpening amount + radius, noise reduction.
- **Effects & geometry** — split toning presets, vignette, grain,
  straighten/rotate, crop presets (1:1, 4:5, 3:2, 16:9) with rule-of-thirds overlay.
- **Layers** — duplicate / colour-fill / adjustment layers with opacity,
  blend modes (normal, multiply, screen, overlay, soft-light), visibility,
  reorder and delete. Export flattens all layers into the JPG.
- **Masks** — brush mask (size/feather/erase/invert), gradient mask and
  radial mask; exposure/clarity/saturation apply only inside the mask.
- **Healing spot** — paint over a blemish; a nearby patch is cloned over it
  (approximation, best on skin/sky/plain areas — not AI inpainting).
- **Background blur** — radial (centre stays sharp) or brush-painted blur.
- **Text & watermark** — overlay text (size/colour/opacity/bold, sliders or
  Place-text paint tool) and watermark (position/size/opacity/colour).
- **Flip** horizontal/vertical and **lens vignette correction** (brightens
  darkened corners).
- **Export presets** — Original (up to 4000px), 2048px, 1080px, Instagram
  1:1 1080×1080 and 4:5 1080×1350 (centre-crop), JPG quality slider.
- **Undo/redo** — buttons and Ctrl/Cmd+Z / Ctrl+Shift+Z / Ctrl+Y, covering
  sliders, presets, layers, masks, healing, text and export settings.
- **Before/after** comparison slider; non-destructive save to `edited/`.

All of the above is free and local: canvas compositing in the browser tab,
no paid APIs, no AI cloud calls, photos never uploaded. Not included (would
break that promise or need a server): AI generative fill/remove, true RAW
processing, Photoshop-style compositing. Adjustment layers, healing and
background blur are honest approximations — check the preview.

Honest approximations (canvas, not Lightroom): clarity/texture/dehaze/noise
reduction are local-contrast/blur-blend approximations, sharpening radius is a
kernel offset, horizon tilt is an edge-angle estimate — check the preview.
Analysis runs on downscaled copies for speed; export is full-res.

## How it decides

- **Duplicates:** SHA-256 exact match, plus 8×8 average perceptual hash
  (Hamming distance ≤ 6, similar aspect ratio) for resized/recompressed copies.
  The highest-scoring copy is kept as good; the rest go to `duplicates/`.
- **Quality score (0–100, shown per photo):** sharpness (Laplacian variance, 40 pts)
  + exposure (brightness near mid-grey, 30 pts) + resolution (up to 8 MP, 30 pts).
- **Review:** sharpness < 60 (blurry), brightness < 40 (very dark), or > 225 (overexposed).

## Supported formats

JPG, PNG, WebP, GIF, BMP, AVIF (browser version). Camera RAW (CR2/CR3/NEF/ARW/DNG/ORF/RW2/RAF and more) is scanned from the JPEG preview embedded in the RAW file, locally; sorting copies the original RAW unchanged. RAW files with no embedded preview are counted with that reason. HEIC/HEIF are attempted (Safari) —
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

- Browser version: no photo uploads. Only external scripts are the official
  Firebase 10.x compat SDKs from `gstatic.com` (auth + usage counts).
- Python version binds to `127.0.0.1` only.
- Originals untouched; output folders are never re-scanned; preview before sorting.

## Security

No website is 100% hack-proof; this is hardened as far as static GitHub
Pages + Firebase allows:

- **Content-Security-Policy** on both pages: scripts only from this site and
  `www.gstatic.com` (official Firebase SDK), no inline scripts, no objects,
  connections only to Firebase/Google endpoints. `referrer: no-referrer`.
- **XSS:** filenames, emails and all Firestore data are HTML-escaped before
  display; no `eval`. Filenames are sanitised (no path separators/traversal)
  before writing sorted/ZIP/downloaded files.
- **Login required** when Firebase is connected. Client-side admin check is
  UI only — real enforcement is Firestore rules server-side.
- **Admin needs a verified email** (client + rules), so nobody can sign up
  with the admin's address first and claim admin. Users cannot promote
  themselves or read anyone else's data; usage events must match the
  writer's own uid/email, use a known event type, and stay small.
- **Privacy:** usage events contain feature names + counts only — never
  photo names, paths or content. Photos never leave the user's computer.
- The Firebase web `apiKey` in `firebase-config.js` is **public by design**
  (it identifies the project); security comes from Auth + Firestore rules,
  not from hiding it. There are no secrets in this repo.
- Client caps usage events at 300/session and debounces slider events.

Remaining steps for the owner (console/account level, cannot be done in code):

1. **Enable Firebase App Check** (reCAPTCHA v3) in the Firebase console and
   enforce it for Firestore/Auth — blocks bots abusing the public config.
2. **2FA** on the Google account that owns Firebase and on GitHub.
3. Consider requiring **email verification for all users** before use, and
   review Firebase Auth quotas / Firestore usage alerts as users grow.

## Logo

**Tessavue — Elegant Enso T** (picked by Jerrin, 2026-12-28): hairline enso
ring, fine indigo T, vermillion seal dot in the ring gap. Tagline
"Your photos. Sorted. Beautifully." By Tesseract Photography, a KJV
Holdings product.

- `assets/logo.svg` — Elegant Enso T icon (nav, login gate, hero, About)
- `assets/favicon.svg` — optical small variant (thicker strokes for 16px)
- `assets/logo-primary.svg` — lockup, dark text (light backgrounds)
- `assets/logo-dark.svg` — lockup, light text (dark backgrounds)
- Source options kept in `assets/logo-elegant/`, `assets/logo-options/`,
  `assets/logo-options-japanese/`, `assets/logo-options-japanese-font/`,
  `assets/logo-final-wix/`.
- PNG sizes are binary and not pushed through the GitHub connector;
  regenerate from `assets/logo.svg` as needed.

### Japanese font

Wordmark/brand uses a Japanese mincho font stack:
`'Shippori Mincho','Zen Old Mincho','Noto Serif JP',Georgia,serif`.
Self-hosting a subset WOFF2 is not feasible through the GitHub connector
(binary files cannot be pushed, and CSP is `font-src 'self'`), so no webfont
is loaded and no visitor IP is sent to a font CDN — devices with a Japanese
serif installed render mincho, others fall back to Georgia/serif. To
self-host later: add subset WOFF2 under `assets/fonts/` via a normal git
push and an `@font-face` rule (fonts are SIL OFL, embedding allowed).
