# Roadmap

## Milestone 1: local IDS prototype (built)

One advisor, one browser, fictional information. Reusable playbooks, separate client and team workspaces, a persistent Issues List, the live IDS workspace, presentation mode, recap, history and a simple action list.

Added at the owner's request: weekly action completion rate, issue sources, meeting rating, messages to share and a facilitator inbox for sorting submissions.

**Suggested next step before Milestone 2:** export and restore a single team's workspace as a file. Browser storage is currently the only copy.

**Open question:** how submissions reach the inbox. Today the facilitator types or pastes them. A personal link, form, email or text message each needs the hosted version in Milestone 2 first.

Everything below is planning only. None of it is built, and the app has no placeholder screens for it.

## Milestone 2: hosted client access (decided, not started)

The owner has confirmed the app will go online. The timing is open, and work starts only when the owner says so. Three parts are required before any real client data is used: a hosted database with backups, logins, and server-side rules that keep each client's data separate.

- Consider Supabase, with authentication, organization and team permissions enforced on the server, row-level security, tested tenant isolation, backups and practiced recovery.
- Advisors assigned to specific clients. Designated client administrators, facilitators, scribes, participants and observers.
- Client-led meetings, advisor handoff, access revocation, export, retention and offboarding.
- Verify security and privacy before any live client use. Make no compliance claims.

## Milestone 3: collaboration

- Issues submitted by team members, arriving in the inbox that already exists.
- Synchronized participant and audience views, live scribing and conflict handling.
- Optional independent top-three voting. Votes inform the facilitator's final ranking and do not replace it.

## Milestone 4: advisory tools

- Recurring issue analysis within one client, duplicate merging that keeps history, decision follow-through and quarterly preparation.
- Optional AI assistance with human review and explicit data controls.
- Never pool meeting content across client organizations by default.

## Milestone 5: complete meeting agenda

Build around the existing IDS module. The rating and messages already in wrap-up move into Conclude.

| Segment | Minutes |
| --- | --- |
| Launch | 5 |
| Scorecard | 5 |
| Rock Review | 5 |
| Headlines | 5 |
| To-Do Review | 5 |
| IDS | 55 |
| Core Value Call-Outs | 5 |
| Conclude | 5 |
| **Total** | **90** |

The 55-minute block leaves room for recognition. The 60-minute block stays supported. Custom templates and client branding may follow. Billing, subscriptions and white labeling wait for an established business need.
