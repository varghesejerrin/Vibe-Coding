# JJ Stocks setup (one-time, Jerrin)

Project reuses Tessavue Firebase project `photo-sorter-kjv` (free Spark).

1. Firebase Console → Authentication → Sign-in method: enable **Google**
   (support email = yours) and **Email/Password**. Settings → Authorized
   domains: add `varghesejerrin.github.io`.
2. Firestore Database → Rules: paste the `jj_dashboard` match from
   `firestore.rules` into the existing rules (keep Tessavue
   `users`/`usage_events` matches), Publish.
3. Seed data (amounts never go in Git): Firestore → Start collection
   `jj_dashboard`, document ID `current`, fields:
   - `updatedAt` (string, e.g. date/time of snapshot)
   - `rows` (array of maps: sym, own `J`|`JJ`, qty, avg, price, val, cost, pl)
     OR easier manual seed: `rowsJson` (string) containing compact JSON
     array of those row maps (or `{"updatedAt":"...","rows":[...]}`).
     In Firestore console: Start collection `jj_dashboard` → document
     `current` → Add field `updatedAt` type string → Add field
     `rowsJson` type string → paste compact JSON → Save. App parses
     `rowsJson` when `rows` is missing/empty. Never commit that JSON.
   Easiest: run the local seed helper (not committed with data):
   `python3 tools/seed.py ~/workspace/stock-dashboard/rows.json`
   It prints JSON to paste/import, or writes via Firestore REST if you
   provide a short-lived access token in env `FIREBASE_ACCESS_TOKEN`.
   Never commit the generated JSON.
4. Jobin signs in with Google using his allowlisted Gmail (verified
   automatically), or Email/Password after you create his user in
   Authentication → Users and he verifies the email.
5. Verify: signed out = login only; other account = Access denied;
   Jerrin/Jobin = dashboard. View page source: no amounts present.

EOD update: regenerate rows locally, re-seed `jj_dashboard/current`
(console or seed helper). Web client is read-only by rules.

Hardening: Authentication → Settings → Authorized domains: keep only
`varghesejerrin.github.io` (+ localhost if testing). Enable App Check
(reCAPTCHA v3) for Firestore/Auth when ready. The web apiKey is a public
identifier, not a secret; never commit service-account keys or tokens.

## PR38 votes — rules publish required
After merging PR38, republish Firestore Rules including the new
`jj_votes/{email}` match from `firestore.rules` (keep Tessavue +
`jj_dashboard` rules). Votes store in `jj_votes/<email>`:
`votes.<SYM>={vote:"buy"|"sell",comment,at}`, `lastSym`, `lastVote`, `lastComment`,
`updatedAt`. Both Jerrin/Jobin read; each writes only own doc.
Dashboard banner shows the other's latest vote. No amounts in Git.
