---
id: 073
title: File tracker — SABS default deadline dates and letter templates
status: done
priority: medium
---

## Description
Two items from the File tracker spec's LATER list.

**Default deadline dates (LATER-05).** Alongside the existing +2-year
denial limitation date, three more dates fill in by default. Each is
always editable, stops following its source once typed over, and has a
hint under the field naming the rule and saying "Check it":
- OCF-1 form: due 30 days after the status date once its status is
  Received (application package received, s. 32(5)).
- Treatment plan: insurer response due 10 business days after it is
  submitted (s. 38(8)).
- Insurer step of type "s. 33 request": the date defaults to 10 business
  days after the new "Request received" date (s. 33).
Unsubmitted forms with a due date and pending plans now show in the Diary,
and so on the Calendar (feature 071).

**Letter templates (LATER-02).** Documents > "New letter" builds one of
five letters from the file (notice of representation, response to a s. 33
request, dispute of denial, clinic records request, client update) for the
adjuster, a clinic from the People tab, or the client. The text is
editable; details the file lacks show as [bracketed gaps]. "Save to file"
saves it to the matching correspondence folder; "Save and email" also
opens a new email draft to the recipient with the letter attached as an
HTML file.

## Acceptance Criteria
- [x] AC1: The three defaults above fill in, follow their source and
  condition fields until typed over, and clear when the condition stops
  holding. Business days skip weekends only; the hint says holidays are
  not skipped.
- [x] AC2: Forms not yet Submitted with a due date, and Pending plans with
  a response date, appear in the Diary.
- [x] AC3: "New letter" offers five templates, fills them from the file
  and firm admin, and marks gaps.
- [x] AC4: "Save to file" creates a document named
  `YYYY-MM-DD Letter - <template>` in the template's folder.
- [x] AC5: "Save and email" also creates a draft to the recipient with the
  letter attached (HTML, with the Markdown as extracted text) and opens it
  in Compose. It is disabled when the recipient has no email.

## Implementation Notes
- `src/shared/ghostPractice.ts`: `GpField.derivedFrom` (replaces
  `plusYearsFrom`) with `GpDateRule` (years, days or business days, plus
  `when` conditions) and `hint`; `addDays`, `addBusinessDays`,
  `deriveDate`; new `dueDate`, `responseDue` and `received` fields;
  `matterDeadlines` covers forms and plans.
- `fields.tsx`: derivation in `initialDraft`/`applyDraftChange`; hint text.
- `src/shared/letterTemplates.ts`; `ghostPractice/LetterDialog.tsx`; the
  `gp:letters:createEmailDraft` IPC reuses `writeGeneratedAttachment`.
- The time limits were checked against a published SABS time-period
  table (virtualassociates.ca) and an OCF-1 primer (legal500.com), not the
  e-Laws text itself, which could not be fetched from here.

## Test Notes
1011 → 1027. `ghostPractice.test.ts` (+5), `fields.test.ts` (4),
`letterTemplates.test.ts` (3), `LetterDialog.test.tsx` (3), `ipc.test.ts` (+1).

## Validation Notes
lint, typecheck, 1027/1027. Checked in the running app: a plan submitted
2026-12-14 defaulted its response date to 2026-12-28 with the hint shown;
"New letter" filled the notice of representation from the file, and
"Save and email" opened Compose to the adjuster with the letter attached.

## Acceptance Log
2026-12-15 — accepted. The user wrote in the project thread: "Yeah, just mark everything as accepted." (Accepted together with 069-073.)
