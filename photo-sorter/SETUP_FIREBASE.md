# Tessavue — Firebase setup (login + admin usage monitoring)

Free **Spark plan** is enough — no credit card needed.

**Status (2026-12-28): DONE.** Project `photo-sorter-kjv` created,
Email/Password auth enabled, Firestore created in `us-east1`, real web
config in `firebase-config.js`, admin email
`varghesejerrinjoe@gmail.com` in config + `firestore.rules`.
Remaining: publish `firestore.rules` in the console if not yet published,
merge PR #2, sign up as admin first. Steps below kept for reference.

## 1. Create the Firebase project

1. Go to https://console.firebase.google.com and sign in with your Google account.
2. **Create a project** → name it e.g. `photo-sorter` → Continue.
3. Google Analytics: optional, you can disable it → Create project.

## 2. Add a Web app and copy the config

1. In the project overview, click the **Web icon `</>`** → register app
   (nickname `photo-sorter-web`; do **not** enable Firebase Hosting — GitHub
   Pages hosts the site).
2. Firebase shows a `firebaseConfig` block. Copy those values into
   **`firebase-config.js`** in this folder, replacing every `PASTE_...`
   placeholder.
3. In the same file, put your email in `PHOTO_SORTER_ADMIN_EMAILS`
   (the email you will sign up with — this makes you admin).

## 3. Enable email/password login

1. Left menu → **Build → Authentication → Get started**.
2. **Sign-in method → Email/Password → Enable → Save.**
3. Settings → Authorized domains: add `varghesejerrin.github.io`
   (required for Google sign-in; harmless for email/password).

### Enable Google sign-in (Continue with Google button)

The button is in the code, but it will show a friendly "not enabled yet"
message until this one-time console step is done:

1. Firebase Console → project `photo-sorter-kjv` → **Build → Authentication**.
2. **Sign-in method → Add new provider → Google → Enable.**
3. Choose the project support email → **Save.**
4. **Settings → Authorized domains → Add domain:**
   `varghesejerrin.github.io` (and `localhost` for local testing if needed).

No Apple sign-in: skipped by decision (needs a paid Apple Developer account).
Email sign-up in the app requires 8+ characters with uppercase, lowercase
and a number, typed twice to confirm; Firebase's own minimum is lower, the
app check is stricter.

## 4. Create Firestore and publish the rules

1. Left menu → **Build → Firestore Database → Create database**.
2. Choose **Production mode** and a location near you (e.g. `us-east1`) → Enable.
3. Open **`firestore.rules`** in this folder, admin email `varghesejerrinjoe@gmail.com` is already set.
4. In the console: Firestore → **Rules** tab → delete what's there, paste the
   whole `firestore.rules` file → **Publish**.

Rules summary: users create/read only their own profile, create usage events
only as themselves, and only admins can read all users/events. Nobody can
promote themselves to admin.

## 5. Push + merge

Commit the edited `firebase-config.js` (and `firestore.rules` if you changed
the email there) and merge PR #2. The site goes live at:

- Tool: https://varghesejerrin.github.io/Vibe-Coding/photo-sorter/
- Admin: https://varghesejerrin.github.io/Vibe-Coding/photo-sorter/admin.html

## 6. Sign up as admin first

Open the tool, **Sign up** with your admin email. You should see
"(admin)" next to your email and an **Admin dashboard** link. Then open
admin.html to see usage: total users, logins today/7d/30d, scans, photos
sorted, feature/tool/preset rankings, daily active users, per-user activity,
recent events.

Regular users just sign up/log in on the tool page; they cannot open the
admin dashboard (access denied, and Firestore rules block the data anyway).

## What gets tracked (and what never does)

Events in Firestore collection `usage_events`: `login`, `signup`, `scan`
(counts good/duplicates/review), `sort`, `edit_open`, `tool_used` (tool name,
debounced), `preset_applied`, `recommendation_applied`, `auto_enhance`,
`batch_autofix`, `export_edited`, `zip_download` — with uid, email, timestamp,
and counts only. **Photo names, paths, and photo content are never sent**;
photos still never leave the user's computer. User profiles live in `users`.

## Free-plan notes

Spark (free): email/password auth free, Firestore 1 GiB storage and
50k reads / 20k writes per day — far more than this tool needs early on.
No card required. The Firebase web `apiKey` in `firebase-config.js` is not a
secret; security is enforced by the Firestore rules above.


Admin note: sign up with the admin email, click the verification link Firebase emails you, then log in again — admin access requires a verified email (prevents someone else claiming the admin address).
