---
id: 070
title: Mail — file an email to a File tracker matter in one click
status: done
priority: high
---

## Description
From the Reading Pane (or a message pop-out) or the message list's
right-click menu, "File to matter…" files one or more emails into a File
tracker matter in one step: the email is saved as a document in the
matter's correspondence folders, its attachments are saved beside it, an
"Email" entry goes on the matter's activity log, and the message gets a
"Filed" category. This is the File tracker spec's LATER-03.

## Acceptance Criteria
- [x] AC1: "File to matter…" is in the Reading Pane's action row for
  received and sent mail (not drafts or Deleted Items), and in the
  right-click menu for any selection size.
- [x] AC2: The dialog preselects the matter the email belongs to, by
  matching an address on the email (other than the trainee's) against each
  matter's client email, linked client persona, adjuster email and
  contacts; failing that, by a claim or matter number in the subject or
  body. Open matters win over closed ones.
- [x] AC3: "Correspondence, by sender" (the default) files into the 02.0x
  subfolder for the other party's role (client, adjuster, clinic,
  employer, other), falling back to "02 Correspondence" and then the top
  level. The trainee can instead pick the top level or any folder.
- [x] AC4: The filed email is a Markdown note named
  `YYYY-MM-DD Email - <subject>` with a From/To/Cc/Date/Subject/Attachments
  header, then the body.
- [x] AC5: Attachments with a file or extracted text are saved too (can be
  unticked); mock attachments are skipped.
- [x] AC6: An activity-log entry (date, Email, who, subject, linked
  document) is added (can be unticked).
- [x] AC7: The message gets the "Filed" category; the dialog notes when an
  email was already filed.
- [x] AC8: With no matters yet, the dialog offers to create one and file
  into it.

## Implementation Notes
- `src/shared/emailFiling.ts`: `otherParties`, `suggestFiling`,
  `emailDocument` (pure).
- `src/renderer/src/components/FileToMatterDialog.tsx`: the modal; uses
  only existing `window.api.gp.*` and `messages.update` calls, so no new IPC.
- Wired into `ReadingPane.tsx` (action-row button) and
  `MessageContextMenu.tsx` / `MessageListPane.tsx` (menu item).
- Filed emails are ordinary matter documents, so the persona LLM context
  (`matterContext.ts`) picks them up with no change.

## Test Notes
977 → 997. `emailFiling.test.ts` (parties, matching by every route,
open-over-closed, number fallback, document format);
`FileToMatterDialog.test.tsx` (preselect, full filing, options unticked,
several emails, create-then-file, cancel/Escape); Reading Pane and context
menu entry points.

## Validation Notes
lint, typecheck, 997/997. Checked in the running app (Azure): the dialog
preselected the adjuster's matter, and the email and attachment landed in
02.02 Insurer / adjuster with a matching log entry.

## Acceptance Log
2026-12-15 — accepted. The user wrote in the project thread: "Yeah, just mark everything as accepted." (Accepted together with 069-073.)
