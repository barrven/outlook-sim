---
id: 071
title: Calendar — File tracker deadlines appear as calendar deadlines with reminders
status: done
priority: high
---

## Description
Every deadline the File tracker's Diary lists for an open matter (open
tasks with a due date, denial limitation dates not yet taken to the LAT,
LAT steps, incomplete s. 33 / s. 44 / EUO events) also appears on the
Calendar as an all-day deadline with a one-day-before reminder, and stays
in step with the file.

## Acceptance Criteria
- [x] AC1: Each Diary deadline on a non-closed matter has exactly one
  all-day `deadline` calendar item titled `<label> (<matter #> <client>)`,
  with a 1-day reminder and a description saying it comes from the file.
- [x] AC2: Changing the date on the file moves the item; marking it done or
  completed, taking a denial to the LAT, deleting the record, or closing or
  deleting the matter removes it.
- [x] AC3: The file is the source of truth: a mirrored item edited or
  deleted on the calendar is put back on the next sync.
- [x] AC4: Deadlines whose day has already passed when they reach the
  calendar don't fire a burst of reminders; today's and future ones do.
- [x] AC5: The trainee's own calendar items are never touched, mirrored
  deadlines don't trigger the "replace your mailbox and calendar?" prompt,
  and they come back after a free-play reset or scenario pack load.
- [x] AC6: Existing deadlines are caught up at startup.

## Implementation Notes
- `src/main/data/deadlineCalendarSync.ts`: `syncDeadlinesToCalendar(db, now)`,
  a global idempotent reconcile built on `matterDeadlines()`.
- `gp_calendar_links` table (record id → calendar item id), so
  `CalendarItem` keeps its shape.
- Called from the `gp:matters:update/delete` and `gp:records:create/update/delete`
  handlers (broadcasting a calendar refresh when anything changed), after
  free-play reset and scenario pack load, and once at startup.

## Test Notes
997 → 1005. `deadlineCalendarSync.test.ts` (7) against a real `MailDb`;
one `ipc.test.ts` case through the real handlers.

## Validation Notes
lint, typecheck, 1005/1005. Checked in the running app: a task and an
s. 44 exam created on a file appeared in Calendar > Week as all-day
deadlines, with the description and a 1-day reminder.

## Acceptance Log
2026-12-15 — accepted. The user wrote in the project thread: "Yeah, just mark everything as accepted." (Accepted together with 069-073.)
