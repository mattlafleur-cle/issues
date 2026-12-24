# Architecture

Next.js App Router, strict TypeScript, React, Tailwind CSS and IndexedDB. Components follow the shadcn/ui pattern on Radix primitives, with Lucide icons. All data stays in the browser.

## Layers

| Folder | Responsibility | Must not |
| --- | --- | --- |
| `src/domain` | Types, clock, dates, meeting rules, shared projections. Pure functions. | Import React or storage |
| `src/config` | Firm identity, terminology and shipped playbooks | Hold meeting content |
| `src/storage` | Adapter interface, IndexedDB adapter, scoped repository, demo seed | Import React |
| `src/lib` | Live data, one-second tick, autosave queue | Hold meeting rules |
| `src/components`, `src/app` | Screens | Reach storage except through the repository |

`StorageAdapter` in `src/storage/adapter.ts` is the seam for a hosted store.

## Records

```
Firm ── Playbook
  └── Client ── Team (own copy of playbook settings)
                 ├── Person            a name, not a login
                 ├── InboxItem         raw submission, separate store
                 ├── Issue             persistent, original wording kept
                 ├── Relationship      related, tangent, split, resolved_by, from_action
                 ├── Session           settings snapshot and clock
                 │    ├── SessionIssue one issue as worked in one session
                 │    ├── Decision
                 │    ├── Action
                 │    ├── AdvisorNote  separate store
                 │    ├── Snapshot     written once at finalization
                 │    └── RecapRevision
```

Every record under Team stores both `clientId` and `teamId`.

## Workspace isolation

`repository.team(clientId, teamId)` returns methods bound to one team. Each call checks that the team belongs to the client. Each record loaded by id must match both ids, and so must every person, issue, action or decision it refers to. A foreign id gives the same `ScopeError` as a missing one. A failed check rolls the whole transaction back.

This protects against mistakes in the app. It is not security: anyone with access to the browser can read its storage.

One operation crosses teams: `sendInbox` hands a submission to another team at the same client, after checking that the team belongs to it. The other team gets a new item with the name as text. No person, issue or other id crosses over.

## Inbox

`receiveInbox` is the single way in. Any later intake should call it. `text` is the submission as received and never changes. `title` is the facilitator's wording and is what becomes the issue, because an issue's first wording appears in recaps. Combined items point to the item or issue that absorbed them, so nothing is lost and each choice can be undone. Choices skip items already handled, so repeats do nothing.

## Settings

1. The library playbook holds firm wording and defaults. Shipped ones are read-only and can be duplicated.
2. A team gets a deep copy. Its edits stay with the team. A newer library version arrives only when the advisor applies it.
3. A session gets a deep copy of the team's settings plus any one-session changes, and never changes afterward.

## Time

`SessionClock` stores accumulated time, the timestamp of the running interval and closed totals per issue and stage. Any pause or change of focus closes the interval first. Elapsed time is always worked out from timestamps, so refreshes and background tabs do not matter and revisits do not double count. The clock stops during wrap-up.

If the browser closes while a clock is running, it keeps counting. Pausing excludes the time.

## Consistency

- An outcome, its actions, the issue status and the clock change in one transaction.
- Each confirmation has a stable `commitId`, which becomes the decision id. Double clicks and stale tabs get the first result back.
- Changes to stage, focus and priorities set a target state, so repeating one does nothing.
- Finalizing writes the snapshot with `add` and returns the existing one if repeated.
- Correcting an outcome during a session withdraws its decision and actions. They stay stored but are left out of recaps.
- Tabs refresh each other through `BroadcastChannel`. If two tabs type in the same field at once, the last save wins.

## Autosave

`src/lib/saves.ts` holds one queue. Each entry closes over the team repository it was typed into, so a late save cannot reach another client. In-app navigation flushes the queue and stops if something could not be saved. The browser warns before closing with unsaved text.

## Shared output

`src/domain/projection.ts` is the only route to presentation, recap, clipboard, print and history search. It copies named fields. Its input type has no advisor notes, so they cannot be passed in. Inbox items load through `inbox()` instead of `load()` for the same reason. The main column of the live screen uses the same audience view in normal and presentation modes.

Individual meeting scores and reasons live on the session. The projection passes on the average and head count only.

Recap edits are stored as differences on top of the recorded recap. The record itself never changes.

## Backup

`src/storage/backup.ts` defines the file: one team, every scoped table, and the storage version. It is private, not shared output. Restoring checks the whole file, replaces that team in one transaction, and refuses any id that another team is using. A running clock stops at the moment of the backup.

## Storage versions

`src/storage/idb.ts` sets `DB_VERSION` and runs numbered migration steps. Add a step for each change and never edit one that has shipped. Version 2 added meeting ratings and messages to share. Older sessions and recaps get empty values and are otherwise unchanged. Version 3 added the inbox.
