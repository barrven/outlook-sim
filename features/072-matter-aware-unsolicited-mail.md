---
id: 072
title: LLM mail — adjusters, clinics and other file contacts write about real File tracker work
status: done
priority: medium
---

## Description
Personas are now "on" a File tracker matter not only as its linked client
but also as its adjuster (matching the matter's adjuster email) or as a
contact on its People tab (matching email, with that contact's role).
Their replies and unsolicited mail get the file's facts, where it stands
(benefits, forms, treatment plans, denials, insurer steps, LAT steps) and
guidance on what someone in their role writes about. Adjusters send OCF-18
decisions, s. 33 requests, s. 44 notices and denials that name the LAT
dispute window; clinics chase plans and invoices; employers send OCF-2
material. The unsolicited-mail scheduler picks a persona on an open file
two times in three, and every prompt now carries today's simulated date.

## Acceptance Criteria
- [x] AC1: `buildMatterContextPrompt` includes every matter the persona is
  on: as client (unchanged), adjuster, or contact, with the role named for
  non-client roles.
- [x] AC2: A "Where the file stands" list summarises the matter's benefit,
  form, plan, denial, insurer-step and LAT-step entries (non-empty fields
  only, no document ids); time, charge and settlement entries stay out.
- [x] AC3: Role guidance is added once per non-client role (Adjuster,
  Clinic, Employer, Expert, or a generic line for other roles). A client
  persona's prompt is unchanged apart from the status list.
- [x] AC4: When at least one persona is on an open (not closed) matter,
  unsolicited mail comes from one of them 2/3 of the time.
- [x] AC5: The unsolicited-mail prompt starts with today's simulated date.

## Implementation Notes
- `src/main/llm/matterContext.ts`: `mattersForPersona`, role guidance,
  `fileStatusLines`; `buildMatterContextPrompt` now takes the persona
  (id + email) rather than its id.
- `src/main/llm/scheduler.ts`: exported `pickPersona(personas, onOpenMatter, random)`.
- `personaReply.ts` passes the persona through; replies get the same file
  context.

## Test Notes
1005 → 1011. `matterContext.test.ts` (+4: adjuster, contact, status
list, client unchanged); `scheduler.test.ts` (+2: weighting, end-to-end
adjuster prompt).

## Validation Notes
lint, typecheck, 1011/1011. Not run against a real LLM provider from this
environment (no key, provider hosts not reachable), so the quality of the
generated mail is not yet checked; the prompts were checked in tests.

## Acceptance Log
2026-12-15 — accepted. The user wrote in the project thread: "Yeah, just mark everything as accepted." (Accepted together with 069-073.)
