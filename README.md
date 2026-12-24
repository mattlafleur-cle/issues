# Maple Creek Advisors | IDS

A meeting app for the Identify, Discuss, Solve part of a leadership meeting, or for a standalone problem-solving session. One advisor can run it for many clients from a clean, separate workspace for each team.

**This is a local demo. Use fictional information only.** Everything is kept in one browser on one computer. There is no login and no access control. Clearing the browser's site data deletes every workspace, so download backups.

## Start it

Needs Node.js 20.9 or later.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. Data belongs to that exact address, so a different port or browser starts empty.

For a steadier version to facilitate from:

```bash
npm run build
npm start
```

No cloud account, key or paid service is needed. The app makes no outside requests, and the scripts turn off Next.js telemetry.

## Five-minute demo

1. **Set up (30 seconds).** Choose **Load demo workspaces**. Note two clients in different industries, and two teams under Harbor Concierge Care.
2. **Prepare (30 seconds).** Choose **Start IDS** for the Harbor Leadership Team. The left side shows unfinished actions, the last decisions and the oldest issues. Start the 55-minute session.
3. **Prioritize (30 seconds).** Rank "New hires get conflicting onboarding instructions" number 1. Rank one or two more. Choose **Work on number 1**.
4. **Identify and Discuss (1 minute).** Offer a prompt. Write the real issue in the room's words, for example "Nobody owns the first two weeks of onboarding." Move to Discuss, type a note, then press **Tangent** and capture a side topic. The cursor returns to your note. Try **Present** to see what the room sees.
5. **Solve (1 minute).** Choose **Solved with actions**. Record who owns onboarding, then name who will publish one checklist. The due date is already seven days out. Read it back and confirm. The app then asks about "Mentor check-ins are being skipped". Decide with the room. Nothing closes by itself.
6. **Change clients (1 minute).** Choose **Switch client**. The session is saved and paused. Start IDS for Summit Fabrication: same approach, 60 minutes, its own wording, none of Harbor's content.
7. **Come back (30 seconds).** Switch again and choose **Resume IDS** for Harbor. The clock, stage and notes are where you left them. Choose **Wrap up** to rate the meeting, note messages to share, and review, copy or print the recap.

**Reset demos** restores the three seeded teams only.

## Useful to know

- Press **N** to add an issue and **T** for a tangent, whenever the cursor is not in a text field. In the priority list, **1**, **2** and **3** rank the issue you are on.
- Opening another client's team pauses any session still running elsewhere, including in another tab.
- Advisor-only notes are hidden in presentation, recaps, copies and print. They are visible on the normal screen, so choose **Present** before sharing it.
- **Actions done** counts actions due in the seven days ending today, against a goal of 90 percent. Late finishes count as done.
- **Back up** a team from its Settings. **Restore a backup** is at the bottom of the home screen. Each file holds one team, including your private notes and raw inbox messages, and is not encrypted. Restoring replaces that team only.
- The **Inbox** holds submissions until you sort them. Reword, arrange, combine, set aside, dismiss, send to another team at the same client, or add to the Issues List. **Handled** shows every past choice and can return most items. For now you type or paste submissions yourself, one per line.
- The original words of a submission stay with you. The room and the recap only see the wording you put on the Issues List.
- When adding an issue, **Came from** records whether it started with the Scorecard, a Rock, a headline or something else. The Issues List can be filtered by it.
- The recap shows the average meeting rating. Individual scores and reasons never appear in it. Reasons for scores below 8 return, without names, when you prepare the next session.
- Shared notes are shown to the room but are left out of the recap.

## Checks

```bash
npm run check    # types, lint, unit tests and production build
npm run e2e      # browser scenarios, run against that build
```

The browser tests need Chromium. If Playwright cannot find it, run `npx playwright install chromium`.

More: [product vision](PRODUCT_VISION.md), [roadmap](ROADMAP.md), [architecture](ARCHITECTURE.md), [notes for coding sessions](CLAUDE.md).
