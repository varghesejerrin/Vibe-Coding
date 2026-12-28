# Vibe-Coding

Projects in this repo:

| Project | What | Live / docs |
|---|---|---|
| AA Battery Fleet Sim | 3D simulation of AA-powered devices in a building, with per-device battery-life learning | [Live](https://varghesejerrin.github.io/Vibe-Coding/battery-fleet-sim/) · `battery-fleet-sim/` |
| KJV Client Dashboard | Owner analytics and client ticket/chat/call portal for KJV Holdings agent clients (app is Muse-hosted; this folder holds spec/changelog) | [`kjv-client-dashboard/`](kjv-client-dashboard/README.md) |
| Tessavue | Photo sorter + pro editor by Tesseract Photography (KJV Holdings): sort good/duplicates/review, edit, auto-enhance — photos never leave your computer | [Live](https://varghesejerrin.github.io/Vibe-Coding/photo-sorter/) · [`photo-sorter/`](photo-sorter/README.md) · release `v1.0.0-2026-12-28-tessavue` |

---

## AA Battery Fleet Sim

A 3D simulation of AA-powered devices in a building. Each device estimates its own battery life and reports over simulated Bluetooth to a room node, which forwards to a local server.

## Files

| File | Purpose |
|---|---|
| `battery-fleet-sim/index.html` | The dashboard |

## Run

Open the HTML file in a modern browser with WebGL. An internet connection is needed to load three.js. Nothing is saved, so reloading restarts the simulation.

## Use

- **Show walkthrough:** guided tour.
- **Room buttons:** zoom into a room, then replace one battery set or all of them.
- **Plan:** drag to rotate, drag a device to move it, tap a floor to send in a crowd.
- **Speed:** 1 hour to 1 week per tick.
- **Room sliders:** change foot traffic.
- **Panels:** alerts, maintenance plan, accuracy report, all devices, drain data, Bluetooth log.

## States

| State | Meaning |
|---|---|
| Healthy | No action needed |
| Learning | Too few readings yet |
| Change soon | 15 days or less until 10% charge |
| Usage spike | Far more uses than normal |
| Replace | Estimated charge 12% or less, or flat |

## Learning algorithm

Recursive least squares fits this model on each device:

`charge = start - idle drain × hours - cost per use × uses`

Every 6 hours the device converts its voltage to a charge reading, compares it with the prediction and corrects the three values.

## Limitations

- Drain figures mix published or reported ratings with estimates. See **Drain data** in the dashboard.
- Bluetooth, nodes and the server are simulated.
- Alkaline voltage varies with load and temperature. Calibrate on real devices before relying on alerts.
