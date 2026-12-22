# Ornicam

Hobby project for about 5 users: a Blink camera at a bird feeder, a Python worker that finds and names the birds, and a small web app. Read `PROGRESS.md` first for the current status and next steps. See `DEVELOPMENT_PLAN.md` for scope and phases.

## Git

- No Jira tickets in this repo. Commit messages do not need a ticket number. This overrides the global rule.
- Commit directly to `main`. No feature branches or pull requests needed.
- Still no `Co-Authored-By` or other AI attribution in commits.

## Language

- The web app's UI text is in Dutch.
- Everything else is in English: code, comments, Markdown files, commit messages, logs and conversations.

## Public repo

- The repo and its GitHub Actions logs are public. Never commit or log secrets, Blink usernames, tokens or media URLs.
- Never commit camera footage. Test clips stay in the gitignored `worker/testdata/`.

## Working style

- Keep it simple. Prefer the smallest solution that works for 5 users; put nice-to-haves in the backlog in `DEVELOPMENT_PLAN.md`.
- Work phase by phase and stop after each phase so the acceptance criteria can be checked. Update `PROGRESS.md` when a phase ends.
- Put schema changes in `supabase/migrations/`, with the same version number as the migration applied to the project.
