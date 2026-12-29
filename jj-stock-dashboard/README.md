# JJ Stocks

Private stock dashboard for Jerrin and Jobin. NYSE board feel, Apple style.

- Live (after merge): https://varghesejerrin.github.io/Vibe-Coding/jj-stock-dashboard/
- Access: Firebase Auth login, allowlist only — Jerrin + Jobin, verified email.
- Security: no amounts, quantities or holdings in this public repo. Data lives in Firestore `jj_dashboard/current`, readable only by the two allowlisted verified emails (see `firestore.rules`). Firebase web config is public by design; rules + Auth are the security.
- Sections: Jobin only (J) and Mutual (JJ, split 50/50), with summary cards for Jobin total and Jerrin half-mutual.
- Updates: EOD refresh writes a new `jj_dashboard/current` document; see `SETUP.md`.
- Releases: date + name tags, changelog updated every release. Bump the footer release number in `index.html` on every release/PR merge so the latest build is visible at the bottom.

## Keys & data
- No amounts/holdings in GitHub. All dashboard data is pulled via the Firebase/Firestore API only after allowlisted login.
- The Firebase web `apiKey` in `firebase-config.js` is a public project identifier, not a secret/API key — every Firebase web app ships it. Security is Firebase Auth + Firestore rules (verified allowlist only, web client read-only).
- Hardening: authorized domains limited to the GitHub Pages domain, enable Firebase App Check (reCAPTCHA v3) in console, never commit service-account keys/tokens (seed helper reads token from env only).
