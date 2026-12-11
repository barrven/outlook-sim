import { useCallback, useEffect, useState, type ReactElement } from 'react'
import type { FiredReminder, Folder, MailMessage } from '../../shared/data-types'

// A single-slot failure so a second failure (of either kind) replaces the
// banner rather than stacking a duplicate one (feature 027 AC2) — `kind`
// carries what Retry needs to re-attempt the same call: `personaReply`
// keeps the `sentMessageId` it was called with, `unsolicitedMail` has no
// caller-supplied input to replay (the scheduler picks its own persona and
// context each attempt), so Retry there just re-attempts generation fresh.
type LlmBackgroundFailure =
  | { kind: 'personaReply'; sentMessageId: string; error: string }
  | { kind: 'unsolicitedMail'; error: string }
import { DEFAULT_THEME_ID, type ColorScheme } from '../../shared/themes'
import { applyTheme } from './theme'
import type { ModuleId } from './types'
import RibbonBar from './components/RibbonBar'
import NavSwitcher from './components/NavSwitcher'
import FolderPane from './components/FolderPane'
import CalendarFolderPane from './components/CalendarFolderPane'
import MessageListPane from './components/MessageListPane'
import ReadingPane from './components/ReadingPane'
import CalendarView from './components/CalendarView'
import GhostPracticeView from './components/GhostPracticeView'
import SettingsView from './components/SettingsView'
import TasksPanel from './components/TasksPanel'

function App(): ReactElement {
  const [activeModule, setActiveModule] = useState<ModuleId>('mail')
  const [showSettings, setShowSettings] = useState(false)
  const [folders, setFolders] = useState<Folder[]>([])
  const [selectedFolderId, setSelectedFolderId] = useState('inbox')
  // Multi-select (feature 039) — order doesn't matter for rendering, only
  // membership; the last-clicked "anchor" a Shift-click ranges from is
  // tracked locally inside MessageListPane, since it's purely a click-
  // handling detail nothing else needs to read.
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([])
  // Reading Pane, Reply/Forward, and single-message delete/restore all
  // operate on exactly one message — this is `null` both when nothing is
  // selected and when multiple messages are (AC4: Reading Pane shows a
  // neutral "N selected" state in that second case, not some arbitrary one
  // of them).
  const selectedMessageId = selectedMessageIds.length === 1 ? selectedMessageIds[0] : null
  const [messagesVersion, setMessagesVersion] = useState(0)
  const [llmBackgroundFailure, setLlmBackgroundFailure] = useState<LlmBackgroundFailure | null>(null)
  const [retryingLlmFailure, setRetryingLlmFailure] = useState(false)
  const [showNewEventForm, setShowNewEventForm] = useState(false)
  const [firedReminders, setFiredReminders] = useState<FiredReminder[]>([])
  const [showGhostPractice, setShowGhostPractice] = useState(false)
  // View ribbon tab (feature 046) — orthogonal to activeModule/showGhostPractice:
  // selecting it only changes which ribbon action set is shown (the Tasks
  // toggle), never the underlying Mail/Calendar content. showTasksPanel is
  // its own independent on/off state (AC6: unaffected by folder/view nav) —
  // nothing here resets it on folder/module changes.
  const [viewTabActive, setViewTabActive] = useState(false)
  const [showTasksPanel, setShowTasksPanel] = useState(false)
  // Reading Pane Right/Off toggle (feature 042) — session-only state (AC4
  // permits "at minimum for the current session"); 'right' matches the
  // pre-existing default (inline pane always shown).
  const [readingPaneMode, setReadingPaneMode] = useState<'right' | 'off'>('right')
  // Mail search (feature 038) — lifted up from MessageListPane so the ribbon
  // (which renders above it) can own the input, while MessageListPane still
  // does the actual filtering. Visible in exactly the same circumstances the
  // search box was before it moved: the Mail module, its own message list
  // (not Ghost Practice), and not behind Settings.
  // The active theme, mirrored here only so the View tab's picker shows
  // the right value — applying it to the window is main.tsx's job, and a
  // change made anywhere (here, Settings, another window) arrives through
  // the same appearance broadcast.
  const [colorScheme, setColorScheme] = useState<ColorScheme>(DEFAULT_THEME_ID)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchScope, setSearchScope] = useState<'folder' | 'all'>('folder')
  const showMailSearch = activeModule === 'mail' && !showGhostPractice && !showSettings

  const refreshFolders = useCallback(async () => {
    const list = await window.api.data.folders.list()
    setFolders(list)
  }, [])

  useEffect(() => {
    let cancelled = false
    window.api.data.folders.list().then((list) => {
      if (!cancelled) setFolders(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    window.api.data.appearance.get().then((appearance) => {
      if (!cancelled) setColorScheme(appearance.colorScheme)
    })
    const unsubscribe = window.api.onAppearanceChanged(setColorScheme)
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  function handleColorSchemeChange(scheme: ColorScheme): void {
    setColorScheme(applyTheme(scheme))
    void window.api.data.appearance.set({ colorScheme: scheme })
  }

  useEffect(() => {
    return window.api.onMessagesChanged(() => {
      setMessagesVersion((version) => version + 1)
    })
  }, [])

  useEffect(() => {
    return window.api.onPersonaReplyFailed((sentMessageId, error) => {
      setLlmBackgroundFailure({ kind: 'personaReply', sentMessageId, error })
    })
  }, [])

  useEffect(() => {
    return window.api.onUnsolicitedMailFailed((error) => {
      setLlmBackgroundFailure({ kind: 'unsolicitedMail', error })
    })
  }, [])

  // Re-attempts the exact same failed call: personaReply with the same
  // sentMessageId (so it's genuinely "the same call, same inputs" per
  // AC2), unsolicitedMail via the same manual-retry channel the scheduler's
  // own tick() also uses. A second failure re-broadcasts through the same
  // listeners above, replacing this banner's contents rather than adding a
  // new one (AC2); success is read directly off the resolved result rather
  // than inferred from a broadcast, since `data:messages-changed` doesn't
  // fire when a persona legitimately declines to reply.
  async function handleRetryLlmFailure(): Promise<void> {
    if (!llmBackgroundFailure) return
    setRetryingLlmFailure(true)
    const result =
      llmBackgroundFailure.kind === 'personaReply'
        ? await window.api.llm.personaReply(llmBackgroundFailure.sentMessageId)
        : await window.api.llm.retryUnsolicitedMail()
    setRetryingLlmFailure(false)
    if (result.ok) setLlmBackgroundFailure(null)
  }

  useEffect(() => {
    return window.api.onReminderFired((reminder) => {
      setFiredReminders((prev) => [...prev, reminder])
    })
  }, [])

  function dismissReminder(id: string): void {
    setFiredReminders((prev) => prev.filter((reminder) => reminder.id !== id))
  }

  function handleSelectFolder(folderId: string): void {
    setSelectedFolderId(folderId)
    setSelectedMessageIds([])
    setShowSettings(false)
    setShowGhostPractice(false)
  }

  function handleSelectModule(moduleId: ModuleId): void {
    setActiveModule(moduleId)
    setShowSettings(false)
    setShowNewEventForm(false)
    setShowGhostPractice(false)
  }

  // Ghost Practice (which replaced FileVine, feature 047, in the same
  // slot) is a ribbon-tab overlay scoped to the Mail module — 047's spec: "swaps the center/right content area... while the
  // left-hand folder pane keeps showing the mail folder list". Selecting
  // either tab forces activeModule to 'mail' so that pane is always what's
  // underneath it.
  function handleSelectHomeTab(): void {
    setActiveModule('mail')
    setShowSettings(false)
    setShowGhostPractice(false)
    setViewTabActive(false)
  }

  function handleSelectGhostPracticeTab(): void {
    setActiveModule('mail')
    setShowSettings(false)
    setShowGhostPractice(true)
    setViewTabActive(false)
  }

  function handleSelectViewTab(): void {
    setViewTabActive(true)
  }

  function handleTasksPanelChange(show: boolean): void {
    setShowTasksPanel(show)
  }

  function handleEditDraft(message: MailMessage): void {
    window.api.compose.open({ draftId: message.id })
  }

  function handleReply(message: MailMessage): void {
    window.api.compose.open({ sourceMessageId: message.id, intent: 'reply' })
  }

  function handleReplyAll(message: MailMessage): void {
    window.api.compose.open({ sourceMessageId: message.id, intent: 'replyAll' })
  }

  function handleForward(message: MailMessage): void {
    window.api.compose.open({ sourceMessageId: message.id, intent: 'forward' })
  }

  async function moveMessageToDeleted(messageId: string, currentFolderId: string): Promise<void> {
    await window.api.data.messages.update(messageId, {
      folderId: 'deleted',
      previousFolderId: currentFolderId
    })
    setSelectedMessageIds([])
  }

  async function handleDeleteMessage(message: MailMessage): Promise<void> {
    await moveMessageToDeleted(message.id, message.folderId)
  }

  // The context menu's Delete (feature 040 AC5) — works on any selection
  // size, and (unlike the single-message Delete above, which the Reading
  // Pane only ever calls outside Deleted Items) can be invoked from within
  // Deleted Items too, where it permanently deletes instead of re-moving
  // there, mirroring the Reading Pane's own Delete/"Delete permanently"
  // split per folder.
  async function handleDeleteMessages(messagesToDelete: MailMessage[]): Promise<void> {
    await Promise.all(
      messagesToDelete.map((message) =>
        message.folderId === 'deleted'
          ? window.api.data.messages.delete(message.id)
          : window.api.data.messages.update(message.id, {
              folderId: 'deleted',
              previousFolderId: message.folderId
            })
      )
    )
    setSelectedMessageIds([])
  }

  // Mirrors the Reading Pane's Delete button for whatever message is
  // currently selected; disabled (via `canDeleteSelected` below) while
  // viewing Deleted Items, where "Delete" isn't a Reading Pane action
  // either — Restore/Delete permanently take its place there.
  function handleRibbonDelete(): void {
    if (!selectedMessageId) return
    moveMessageToDeleted(selectedMessageId, selectedFolderId)
  }

  async function handleRestoreMessage(message: MailMessage): Promise<void> {
    await window.api.data.messages.update(message.id, {
      folderId: message.previousFolderId ?? 'inbox',
      previousFolderId: null
    })
    setSelectedMessageIds([])
  }

  async function handlePermanentDeleteMessage(message: MailMessage): Promise<void> {
    await window.api.data.messages.delete(message.id)
    setSelectedMessageIds([])
  }

  const selectedFolder = folders.find((folder) => folder.id === selectedFolderId)
  const canDeleteSelected = Boolean(selectedMessageId) && selectedFolderId !== 'deleted'

  return (
    <div className="app-shell">
      {llmBackgroundFailure && (
        <div className="llm-error-banner" role="alert">
          <span>
            {llmBackgroundFailure.kind === 'personaReply'
              ? `Persona reply failed: ${llmBackgroundFailure.error}`
              : `Unsolicited mail generation failed: ${llmBackgroundFailure.error}`}
          </span>
          <span className="llm-error-banner-actions">
            <button type="button" onClick={handleRetryLlmFailure} disabled={retryingLlmFailure}>
              {retryingLlmFailure ? 'Retrying…' : 'Retry'}
            </button>
            <button type="button" aria-label="Dismiss" onClick={() => setLlmBackgroundFailure(null)}>
              &times;
            </button>
          </span>
        </div>
      )}
      {firedReminders.map((reminder) => (
        <div key={reminder.id} className="reminder-banner" role="alert">
          <span>
            Reminder: &quot;{reminder.title}&quot; at {new Date(reminder.startTime).toLocaleString()}
          </span>
          <button type="button" aria-label="Dismiss reminder" onClick={() => dismissReminder(reminder.id)}>
            &times;
          </button>
        </div>
      ))}
      <RibbonBar
        activeModule={activeModule}
        showGhostPractice={showGhostPractice}
        viewTabActive={viewTabActive}
        showTasksPanel={showTasksPanel}
        showMailSearch={showMailSearch}
        searchQuery={searchQuery}
        searchScope={searchScope}
        onSearchQueryChange={setSearchQuery}
        onSearchScopeChange={setSearchScope}
        readingPaneMode={readingPaneMode}
        onReadingPaneModeChange={setReadingPaneMode}
        colorScheme={colorScheme}
        onColorSchemeChange={handleColorSchemeChange}
        onSelectHomeTab={handleSelectHomeTab}
        onSelectGhostPracticeTab={handleSelectGhostPracticeTab}
        onSelectViewTab={handleSelectViewTab}
        onTasksPanelChange={handleTasksPanelChange}
        onOpenSettings={() => setShowSettings(true)}
        onNewEmail={() => window.api.compose.open()}
        onDelete={canDeleteSelected ? handleRibbonDelete : undefined}
        onNewEvent={() => setShowNewEventForm(true)}
      />
      <div className="app-body">
        <div className="app-nav-rail">
          {activeModule === 'mail' ? (
            <FolderPane
              folders={folders}
              selectedFolderId={selectedFolderId}
              onSelectFolder={handleSelectFolder}
              onFoldersChanged={refreshFolders}
            />
          ) : (
            <CalendarFolderPane />
          )}
          <NavSwitcher activeModule={activeModule} onSelectModule={handleSelectModule} />
        </div>
        {showSettings ? (
          <SettingsView
            onClose={() => setShowSettings(false)}
            onFreePlayStarted={() => setSelectedMessageIds([])}
            onScenarioPackLoaded={() => setSelectedMessageIds([])}
          />
        ) : activeModule === 'mail' ? (
          showGhostPractice ? (
            <GhostPracticeView />
          ) : (
            <>
              <MessageListPane
                selectedFolderId={selectedFolderId}
                selectedFolderName={selectedFolder?.name ?? ''}
                selectedMessageIds={selectedMessageIds}
                onSelectionChange={setSelectedMessageIds}
                messagesVersion={messagesVersion}
                folders={folders}
                searchQuery={searchQuery}
                searchScope={searchScope}
                fullWidth={readingPaneMode === 'off'}
                onReply={handleReply}
                onReplyAll={handleReplyAll}
                onForward={handleForward}
                onDeleteMessages={handleDeleteMessages}
              />
              {readingPaneMode === 'right' && (
                <ReadingPane
                  selectedMessageId={selectedMessageId}
                  selectedCount={selectedMessageIds.length}
                  messagesVersion={messagesVersion}
                  onEditDraft={handleEditDraft}
                  onReply={handleReply}
                  onReplyAll={handleReplyAll}
                  onForward={handleForward}
                  onDelete={handleDeleteMessage}
                  onRestore={handleRestoreMessage}
                  onPermanentDelete={handlePermanentDeleteMessage}
                />
              )}
            </>
          )
        ) : (
          <CalendarView
            showCreateForm={showNewEventForm}
            onCloseCreateForm={() => setShowNewEventForm(false)}
          />
        )}
        {showTasksPanel && !showSettings && <TasksPanel messagesVersion={messagesVersion} />}
      </div>
    </div>
  )
}

export default App
