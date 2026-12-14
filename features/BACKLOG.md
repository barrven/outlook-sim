# Feature Backlog

> Regenerated/amended by `/features`. Statuses are updated by every other
> stage command as a feature moves through the inner loop. The single
> "active" feature (the one currently in flight) is always named in
> `STATE.md`, not just here.

| ID | Title | Status | Priority | File |
|----|-------|--------|----------|------|
| 001 | App shell & classic Outlook layout | done | high | 001-app-shell.md |
| 002 | Local data layer (SQLite + JSON config store) | done | high | 002-local-data-layer.md |
| 003 | Mail folders, message list & reading pane | done | high | 003-mail-folders-list-reading-pane.md |
| 004 | Mail compose, mock-send & drafts | done | high | 004-mail-compose-send-drafts.md |
| 005 | Mail reply, reply all & forward | done | high | 005-mail-reply-reply-all-forward.md |
| 010 | Settings: LLM provider, model & API key storage | done | high | 010-settings-provider-model-api-key.md |
| 011 | Settings: trainee identity & system prompt | done | high | 011-settings-identity-system-prompt.md |
| 012 | Settings: personas (contacts) CRUD | done | high | 012-settings-personas-crud.md |
| 013 | Simulated office clock | done | high | 013-simulated-office-clock.md |
| 014 | LLM client integration | done | high | 014-llm-client-integration.md |
| 015 | LLM persona reply generation | done | high | 015-llm-persona-reply-generation.md |
| 016 | LLM unsolicited incoming mail scheduler | done | high | 016-llm-unsolicited-mail-scheduler.md |
| 006 | Mail delete & Deleted Items | done | medium | 006-mail-delete-deleted-items.md |
| 007 | Mail read/unread, flags & categories | done | medium | 007-mail-read-flags-categories.md |
| 008 | Mail search | done | medium | 008-mail-search.md |
| 017 | Free-play mode bootstrap | done | medium | 017-free-play-mode-bootstrap.md |
| 018 | Calendar views & persistence | done | medium | 018-calendar-views-persistence.md |
| 019 | Calendar deadlines, all-day items & reminders | done | medium | 019-calendar-deadlines-allday-reminders.md |
| 021 | Scenario pack load | done | medium | 021-scenario-pack-load.md |
| 022 | Scenario pack save | done | medium | 022-scenario-pack-save.md |
| 009 | Mail mock attachments | done | low | 009-mail-mock-attachments.md |
| 020 | Calendar recurring events | done | low | 020-calendar-recurring-events.md |
| 023 | Fix — sent mail created as read, not unread | done | high | 023-fix-sent-mail-marked-read.md |
| 024 | Fix — persona replies quote the prior thread chain | done | high | 024-fix-persona-reply-quotes-thread.md |
| 025 | Fix — attachments persist on the Sent Items copy | done | high | 025-fix-sent-attachments-dropped.md |
| 026 | Fix — recurring event reminders fire per occurrence | done | high | 026-fix-recurring-reminder-per-occurrence.md |
| 047 | FileVine tab — folder structure and client association | done | high | 047-filevine-folders-and-clients.md |
| 048 | FileVine notes/files CRUD with Markdown content | done | high | 048-filevine-notes-markdown.md |
| 062 | Mail — real outgoing attachments (file picker) | done | high | 062-real-outgoing-attachments.md |
| 063 | Mail — extract real attachment content into persona LLM context | done | high | 063-attachment-content-extraction.md |
| 065 | Mail — LLM-generated incoming attachments | done | high | 065-llm-generated-incoming-attachments.md |
| 027 | LLM error banner — Retry button and durable failure log | done | medium | 027-llm-error-retry-and-log.md |
| 028 | Trainee identity & personas — org-structure fields | done | medium | 028-org-structure-fields.md |
| 029 | Scenario packs include the system prompt | done | medium | 029-scenario-pack-system-prompt.md |
| 030 | Settings panels refresh live after a scenario pack load | done | medium | 030-settings-live-refresh-after-pack-load.md |
| 031 | Settings — load personas from a JSON file | done | medium | 031-load-personas-from-json.md |
| 032 | Settings — generate personas via LLM | done | medium | 032-generate-personas-via-llm.md |
| 039 | Message list multi-select | done | medium | 039-message-list-multiselect.md |
| 040 | Message list right-click context menu | done | medium | 040-message-list-context-menu.md |
| 041 | Double-click message opens a pop-out reading window | done | medium | 041-message-popout-window.md |
| 043 | Calendar item view-mode and single-open swap | done | medium | 043-calendar-view-edit-mode.md |
| 046 | Tasks side panel | done | medium | 046-tasks-panel.md |
| 049 | FileVine content feeds persona LLM context | done | medium | 049-filevine-llm-context.md |
| 058 | Color scheme infrastructure + revised default palette | done | medium | 058-color-scheme-infrastructure.md |
| 059 | Two additional light color schemes | done | medium | 059-additional-light-schemes.md |
| 060 | Dark color scheme | done | medium | 060-dark-color-scheme.md |
| 061 | Settings — Appearance color scheme switcher | done | medium | 061-appearance-scheme-switcher.md |
| 033 | Ribbon — hide Send/Receive and Folder tabs | done | low | 033-hide-unused-ribbon-tabs.md |
| 034 | Move Settings into the File menu | done | low | 034-settings-in-file-menu.md |
| 035 | File menu — About section | done | low | 035-file-menu-about.md |
| 036 | App icon uses email.png | done | low | 036-app-icon.md |
| 037 | Element-level styling pass — semantic colors, border-radius, red flags | done | low | 037-styling-pass.md |
| 038 | Move mail search into the ribbon | done | low | 038-search-in-ribbon.md |
| 042 | View tab — Reading Pane Right/Off toggle | done | low | 042-reading-pane-toggle.md |
| 044 | Double-click calendar item opens a pop-out window | done | low | 044-calendar-popout-window.md |
| 045 | Simulated clock — black text and dropdown mini-calendar | done | low | 045-clock-minicalendar.md |
| 064 | Mail — multimodal image attachments sent directly to the LLM | done | medium | 064-multimodal-image-attachments.md |
| 066 | Mail — save an attachment into FileVine | done | medium | 066-save-attachment-to-filevine.md |
| 067 | Mail — pop-out window for viewing attachments | done | medium | 067-attachment-popout-window.md |
| 068 | Ghost Practice tab — Ontario accident-benefits file tool (replaces FileVine) | accept | high | 068-ghost-practice-tab.md |
| 069 | Modern visual style and a registry-based theme system | accept | medium | 069-modern-theme-system.md |
| 070 | Mail — file an email to a File tracker matter in one click | accept | high | 070-file-email-to-matter.md |
| 071 | Calendar — File tracker deadlines appear as calendar deadlines with reminders | accept | high | 071-file-tracker-deadlines-on-calendar.md |
| 072 | LLM mail — adjusters, clinics and other file contacts write about real File tracker work | accept | medium | 072-matter-aware-unsolicited-mail.md |
| 073 | File tracker — SABS default deadline dates and letter templates | accept | medium | 073-default-deadlines-and-letters.md |
| 050 | Settings — Persona editor opens inline under the edited persona | done | low | 050-persona-editor-inline-placement.md |
| 051 | Settings — Persona editor's Client checkbox left-aligned | done | low | 051-persona-editor-checkbox-alignment.md |
| 052 | Settings — spacing between Scenario Pack Load and Save sections | done | low | 052-scenario-pack-load-save-spacing.md |
| 053 | Ribbon — Home tab: remove dead placeholder buttons | done | low | 053-remove-dead-home-tab-buttons.md |
| 054 | Mail message list — flagged-row styling | done | low | 054-flagged-row-styling.md |
| 055 | Mail message list — show each message's timestamp | done | low | 055-message-list-timestamp.md |
| 056 | Tasks panel — unflag and pop-out controls on Flagged Mail rows | done | low | 056-tasks-panel-flagged-mail-controls.md |
| 057 | Tasks panel — Tasks section redesign (inline edit, header Add, due-date sort) | done | low | 057-tasks-panel-redesign.md |

<!--
Status values: backlog | implementing | testing | validating | accept | done | blocked
-->
