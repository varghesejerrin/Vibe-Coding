# Changelog — KJV Client Dashboard

All dashboard changes are recorded here, newest first. One entry per change,
with the branch it landed on.

## 2026-12-27 — v1 (branch: feature/kjv-client-dashboard)

- Initial build. Owner view: health readout (agents up, open tickets,
  waiting-on-owner), subscription analytics (active / not being used /
  dead), payments (paid / unpaid / overdue + renewal dates), per-API status,
  follow-up list, per-client agents with health-check logging, ticket
  management, escalated-chat and callback inbox.
- Client portal (only thing clients see): raise ticket, AI support chat,
  request a call. Unresolved chat or "Talk to Jerrin directly" escalates to
  owner inbox and auto-opens a ticket.
- Security fix during build audit: owner access requires a verified owner
  viewer; guest/client view shows only the portal.
- Verified: portal ticket raise, chat start, escalation; urgent-outage chat
  correctly escalated and auto-opened a ticket; phone layout clean.
- Ships empty. Owner phone number in Business settings enables "Call now".
