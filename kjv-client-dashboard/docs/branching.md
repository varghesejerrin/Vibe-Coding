# Branching workflow

Applies to this project (and Vibe-Coding generally, per Jerrin, 2026-12-27:
"have all the changes there, use branches for bug fixes").

## Rules

- `main` is always the stable, working version. No direct commits to `main`.
- New feature or change: branch `feature/<short-slug>` from `main`.
- Bug fix: branch `fix/<short-slug>` from `main` (one bug per branch).
- Urgent production fix: `hotfix/<short-slug>`, merged first, then back into
  any open feature branches.
- Every branch merges back through a pull request into `main`.
- Delete the branch after merge.
- Log every merged change in `../CHANGELOG.md` with date + branch name.

## Examples

- `feature/kjv-client-dashboard` — initial dashboard project (2026-12-27)
- `fix/ticket-escalation-loop`
- `feature/client-billing-view`
