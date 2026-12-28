# KJV Client Dashboard

Owner-first dashboard for the KJV Holdings AI-assistant business (agent-building
for small businesses: setup fee + monthly retainer). Built 2026-12-27 as a
Muse-hosted fullstack app (`kjv-client-dashboard`); this folder is the
project record in Vibe-Coding — spec, changelog, and branch workflow. Every
change to the dashboard gets logged in `CHANGELOG.md` here.

## Access model

- **Owner (Jerrin) only:** analytics and management. Clients never see this.
- **Clients:** ticket portal + contact only. Nothing else.

## Owner view

- Health readout: agents up/down, open tickets, items waiting on the owner.
- Business analytics:
  - Subscriptions: active / not being used / dead.
  - Payments: paid / unpaid / overdue, with renewal dates.
  - Status of each API a client's agent runs on.
  - Clients to follow up.
- Per-client agents with health-check logging (agent status, API status,
  last used).
- Ticket management.
- Inbox for escalated chats and callback requests.

## Client portal

- Raise a ticket.
- Chat with the AI support assistant.
- Request a call / "Call now" (enabled once the owner's phone number is set
  in Business settings).
- Escalation: when the assistant can't resolve an issue, or the client taps
  "Talk to Jerrin directly", the conversation escalates to the owner's inbox
  and a ticket opens automatically.

## Data model

Tables: `clients`, `agents`, `health_checks`, `tickets`, `ticket_messages`,
`conversations`, `chat_messages`, `callbacks`, `settings`.
Ships empty — add the first client to start.

## Workflow

See `docs/branching.md`. Short version: `main` is stable; features go on
`feature/<slug>`, bug fixes on `fix/<slug>`, merged via pull request.
