# Notes for coding sessions

Read [PRODUCT_VISION.md](PRODUCT_VISION.md) for intent and [ARCHITECTURE.md](ARCHITECTURE.md) for structure.

## Communication

1. Always and only ever communicate to the owner in as succinct terms as possible.

## Commands

- `npm run dev` starts the app
- `npm run check` runs types, lint, unit tests and the build
- `npm run e2e` runs browser scenarios against the build, so build first

## Scope

Milestone 1 only: the IDS block, local, one operator. The owner also asked for the completion rate, issue sources, meeting rating, messages to share, the inbox, and team backup and restore. Intake into the inbox is undecided, so do not build a channel for it. Do not add other agenda segments, disabled tabs or placeholders. [ROADMAP.md](ROADMAP.md) items are documentation until the owner asks for them. Going online (Milestone 2) is decided but not started: do not begin it, and do not make choices that would block it.

## Rules to keep

1. **Isolation.** Reach team data only through `repository.team(clientId, teamId)`. Load any record by id with `own()`. New team tables go in `SCOPED_TABLES` and need a cross-client rejection test.
2. **Privacy.** Anything a client can see comes from `src/domain/projection.ts`, field by field. Never spread a stored record into it. Never add advisor notes to `SharedSource` or `Workspace`. Never add inbox items to either, or copy an item's `text` or `senderName` onto an issue. Never project individual meeting scores or reasons.
3. **Playbooks hold structure only.** Never copy people, issues, notes, decisions or actions into one, and never write team edits back to the library.
4. **History is frozen.** Write snapshots with `add`. Later wording is a revision. Show current action status separately.
5. **The app never concludes for the room.** No preselected outcome, no automatic closing of related issues, no forced ending at zero.
6. **Time comes from timestamps.** Do not count ticks.
7. **Repeats are safe.** Any new confirming action must survive a double click and a stale tab.
8. **Stored data is migrated.** Bump `DB_VERSION`, add a step, and upgrade older backup files in `parseBackup`.
9. **No outside services.** No telemetry, external AI, remote fonts, messaging, deployment or real client data. The tests and seed use fictional people only.

## Wording

- The opening segment is **Launch**, never "Segue".
- Firm name, client name, terminology and facilitation copy stay separate. Read terms from session or team settings instead of hard-coding them.
- Plain, short and original. No EOS affiliation or license may be implied.
- No em dashes in interface text, documents or comments.
