import { BrowserWindow, ipcMain } from 'electron'
import type {
  AppearanceConfig,
  ApplyScenarioPackResult,
  CalendarItemPatch,
  FiredReminder,
  LlmGenerateInput,
  MailMessagePatch,
  NewCalendarItem,
  NewFolder,
  NewMailMessage,
  NewTask,
  Persona,
  ScenarioPack,
  Settings,
  StartFreePlayResult,
  SystemPromptConfig,
  TaskPatch,
  TraineeIdentity
} from '../../shared/data-types'
import type {
  GpAdmin,
  GpDocumentPatch,
  GpFolderPatch,
  GpMatterPatch,
  GpRecordData,
  NewGpDocument,
  NewGpFolder,
  NewGpMatter,
  NewGpRecord
} from '../../shared/ghostPractice'
import type { LetterEmailDraftInput } from '../../shared/letterTemplates'
import { generateText } from '../llm/client'
import { writeGeneratedAttachment } from '../llm/generatedAttachment'
import { generatePersonas } from '../llm/generatePersonas'
import { generatePersonaReply } from '../llm/personaReply'
import { attemptUnsolicitedMail } from '../llm/scheduler'
import { applyScenarioPack } from './scenarioPack'
import { syncDeadlinesToCalendar } from './deadlineCalendarSync'
import type { SimClock } from './clock'
import type { ConfigStore } from './config'
import type { MailDb } from './db'

export function broadcastMessagesChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('data:messages-changed')
  }
}

function broadcastPersonaReplyFailed(sentMessageId: string, error: string): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('llm:persona-reply-failed', sentMessageId, error)
  }
}

export function broadcastUnsolicitedMailFailed(error: string): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('llm:unsolicited-mail-failed', error)
  }
}

export function broadcastReminderFired(reminder: FiredReminder): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('calendar:reminder-fired', reminder)
  }
}

// Feature 044 — mirrors broadcastMessagesChanged: a calendar item edited or
// deleted from a pop-out window needs the main window's own CalendarView to
// refetch and re-render live, same cross-window pattern messages already use.
export function broadcastCalendarItemsChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('data:calendar-items-changed')
  }
}

// Feature 061 — same cross-window pattern as the broadcasts above: every
// open window (main, Compose, pop-outs) is its own document with its own
// `data-theme` attribute, so changing the scheme in Settings needs to reach
// all of them, not just the window Settings happens to be open in (AC2).
export function broadcastAppearanceChanged(colorScheme: AppearanceConfig['colorScheme']): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('config:appearance-changed', colorScheme)
  }
}

export function registerDataIpcHandlers(db: MailDb, config: ConfigStore, clock: SimClock, userDataDir: string): void {
  ipcMain.handle('db:folders:list', () => db.listFolders())
  ipcMain.handle('db:folders:create', (_event, folder: NewFolder) => db.createFolder(folder))
  ipcMain.handle('db:folders:rename', (_event, id: string, name: string) => db.renameFolder(id, name))
  ipcMain.handle('db:folders:delete', (_event, id: string) => db.deleteFolder(id))

  ipcMain.handle('db:messages:list', (_event, folderId?: string) => db.listMessages(folderId))
  ipcMain.handle('db:messages:get', (_event, id: string) => db.getMessage(id))
  ipcMain.handle('db:messages:create', (_event, message: NewMailMessage) => {
    const created = db.createMessage(message)
    broadcastMessagesChanged()
    return created
  })
  ipcMain.handle('db:messages:update', (_event, id: string, patch: MailMessagePatch) => {
    const updated = db.updateMessage(id, patch)
    broadcastMessagesChanged()
    return updated
  })
  ipcMain.handle('db:messages:delete', (_event, id: string) => {
    db.deleteMessage(id)
    broadcastMessagesChanged()
  })

  ipcMain.handle('db:calendarItems:list', () => db.listCalendarItems())
  ipcMain.handle('db:calendarItems:get', (_event, id: string) => db.getCalendarItem(id))
  ipcMain.handle('db:calendarItems:create', (_event, item: NewCalendarItem) => {
    const created = db.createCalendarItem(item)
    broadcastCalendarItemsChanged()
    return created
  })
  ipcMain.handle('db:calendarItems:update', (_event, id: string, patch: CalendarItemPatch) => {
    const updated = db.updateCalendarItem(id, patch)
    broadcastCalendarItemsChanged()
    return updated
  })
  ipcMain.handle('db:calendarItems:delete', (_event, id: string) => {
    db.deleteCalendarItem(id)
    broadcastCalendarItemsChanged()
  })

  // Ghost Practice. Creation timestamps come from the simulated office
  // clock, not the wall clock, so "date uploaded" and matter numbers agree
  // with the date the trainee sees in the ribbon.
  ipcMain.handle('gp:matters:list', () => db.listGpMatters())
  ipcMain.handle('gp:matters:get', (_event, id: string) => db.getGpMatter(id))
  ipcMain.handle('gp:matters:create', (_event, matter: NewGpMatter) =>
    db.createGpMatter({ ...matter, createdAt: clock.now() })
  )
  // Feature 071: after any change that can move a deadline, bring the
  // calendar's mirrored deadline items back in line with the files.
  function syncDeadlines(): void {
    if (syncDeadlinesToCalendar(db, clock.now())) broadcastCalendarItemsChanged()
  }

  ipcMain.handle('gp:matters:update', (_event, id: string, patch: GpMatterPatch) => {
    const result = db.updateGpMatter(id, patch)
    syncDeadlines()
    return result
  })
  ipcMain.handle('gp:matters:delete', (_event, id: string) => {
    db.deleteGpMatter(id)
    syncDeadlines()
  })

  ipcMain.handle('gp:records:list', (_event, matterId?: string) => db.listGpRecords(matterId))
  ipcMain.handle('gp:records:create', (_event, record: NewGpRecord) => {
    const result = db.createGpRecord({ ...record, createdAt: clock.now() })
    syncDeadlines()
    return result
  })
  ipcMain.handle('gp:records:update', (_event, id: string, data: GpRecordData) => {
    const result = db.updateGpRecord(id, data, clock.now())
    syncDeadlines()
    return result
  })
  ipcMain.handle('gp:records:delete', (_event, id: string) => {
    db.deleteGpRecord(id)
    syncDeadlines()
  })

  ipcMain.handle('gp:folders:list', (_event, matterId: string) => db.listGpFolders(matterId))
  ipcMain.handle('gp:folders:create', (_event, folder: NewGpFolder) => db.createGpFolder(folder))
  ipcMain.handle('gp:folders:update', (_event, id: string, patch: GpFolderPatch) => db.updateGpFolder(id, patch))
  ipcMain.handle('gp:folders:delete', (_event, id: string) => db.deleteGpFolder(id))

  ipcMain.handle('gp:documents:list', (_event, matterId: string) => db.listGpDocuments(matterId))
  ipcMain.handle('gp:documents:create', (_event, document: NewGpDocument) =>
    db.createGpDocument({ ...document, createdAt: clock.now() })
  )
  ipcMain.handle('gp:documents:update', (_event, id: string, patch: GpDocumentPatch) =>
    db.updateGpDocument(id, patch)
  )
  ipcMain.handle('gp:documents:delete', (_event, id: string) => db.deleteGpDocument(id))

  ipcMain.handle('gp:admin:get', () => db.getGpAdmin())
  ipcMain.handle('gp:admin:set', (_event, admin: GpAdmin) => db.setGpAdmin(admin))

  // LATER-02: a letter built on a file goes out as an email draft with the
  // letter attached as an HTML file, the same way LLM-generated documents
  // are attached (feature 065), so it can be previewed and opened.
  ipcMain.handle('gp:letters:createEmailDraft', (_event, input: LetterEmailDraftInput): string => {
    const identity = config.getIdentity()
    const attachment = writeGeneratedAttachment(userDataDir, input.filename, input.markdown)
    const draft = db.createMessage({
      folderId: 'drafts',
      subject: input.subject,
      body: input.body,
      fromName: identity.displayName,
      fromEmail: identity.fromEmail,
      toName: input.toName,
      toEmail: input.toEmail,
      timestamp: clock.now(),
      isRead: true,
      attachments: [attachment]
    })
    broadcastMessagesChanged()
    return draft.id
  })

  ipcMain.handle('db:tasks:list', () => db.listTasks())
  ipcMain.handle('db:tasks:get', (_event, id: string) => db.getTask(id))
  ipcMain.handle('db:tasks:create', (_event, task: NewTask) => db.createTask(task))
  ipcMain.handle('db:tasks:update', (_event, id: string, patch: TaskPatch) => db.updateTask(id, patch))
  ipcMain.handle('db:tasks:delete', (_event, id: string) => db.deleteTask(id))

  ipcMain.handle('config:settings:get', () => config.getSettings())
  ipcMain.handle('config:settings:set', (_event, settings: Settings) => config.setSettings(settings))

  ipcMain.handle('config:systemPrompt:get', () => config.getSystemPrompt())
  ipcMain.handle('config:systemPrompt:set', (_event, value: SystemPromptConfig) => config.setSystemPrompt(value))

  ipcMain.handle('config:appearance:get', () => config.getAppearance())
  ipcMain.handle('config:appearance:set', (_event, value: AppearanceConfig) => {
    config.setAppearance(value)
    broadcastAppearanceChanged(value.colorScheme)
  })

  ipcMain.handle('config:identity:get', () => config.getIdentity())
  ipcMain.handle('config:identity:set', (_event, identity: TraineeIdentity) => config.setIdentity(identity))

  ipcMain.handle('config:personas:get', () => config.getPersonas())
  ipcMain.handle('config:personas:set', (_event, personas: Persona[]) => config.setPersonas(personas))

  ipcMain.handle('clock:get', () => clock.getState())
  ipcMain.handle('clock:now', () => clock.now())
  ipcMain.handle('clock:start', () => clock.start())
  ipcMain.handle('clock:pause', () => clock.pause())
  ipcMain.handle('clock:setSpeed', (_event, speed: number) => clock.setSpeed(speed))

  ipcMain.handle('llm:generate', (_event, input: LlmGenerateInput) => generateText(config.getSettings(), input))
  ipcMain.handle('llm:test', async (_event, settings: Settings) => {
    const result = await generateText(settings, { userPrompt: 'Reply with exactly one word: pong' })
    if (!result.ok) {
      config.appendLlmFailureLog({ timestamp: Date.now(), source: 'testConnection', error: result.error })
    }
    return result
  })
  ipcMain.handle('llm:personaReply', async (_event, sentMessageId: string) => {
    const result = await generatePersonaReply(db, config, clock, sentMessageId, userDataDir)
    if (!result.ok) {
      config.appendLlmFailureLog({ timestamp: Date.now(), source: 'personaReply', error: result.error })
      broadcastPersonaReplyFailed(sentMessageId, result.error)
    } else if (result.replied) {
      broadcastMessagesChanged()
    }
    return result
  })
  ipcMain.handle('llm:generatePersonas', async (_event, description: string) => {
    const result = await generatePersonas(config, description)
    if (!result.ok) {
      config.appendLlmFailureLog({ timestamp: Date.now(), source: 'generatePersonas', error: result.error })
    }
    return result
  })
  // A manual Retry (feature 027) for a failed unsolicited-mail attempt —
  // distinct from the scheduler's own tick(), which also calls
  // attemptUnsolicitedMail but is gated by simulated due-time bookkeeping
  // this retry deliberately bypasses (a retry is an explicit, immediate
  // request, not a scheduled one).
  ipcMain.handle('llm:retryUnsolicitedMail', async () => {
    const result = await attemptUnsolicitedMail(db, config, clock, userDataDir)
    if (!result.ok) {
      broadcastUnsolicitedMailFailed(result.error)
    } else if (result.sent) {
      broadcastMessagesChanged()
    }
    return result
  })

  ipcMain.handle('session:startFreePlay', (_event, confirmed?: boolean): StartFreePlayResult => {
    if (!confirmed && db.hasMailboxOrCalendarData()) {
      return { ok: false, needsConfirmation: true }
    }
    db.resetMailboxAndCalendar()
    syncDeadlinesToCalendar(db, clock.now())
    broadcastMessagesChanged()
    broadcastCalendarItemsChanged()
    return { ok: true }
  })

  ipcMain.handle(
    'scenario:applyPack',
    (_event, pack: ScenarioPack, confirmed?: boolean): ApplyScenarioPackResult => {
      if (!confirmed && db.hasMailboxOrCalendarData()) {
        return { ok: false, needsConfirmation: true }
      }
      applyScenarioPack(db, config, clock, pack)
      syncDeadlinesToCalendar(db, clock.now())
      broadcastMessagesChanged()
      broadcastCalendarItemsChanged()
      return { ok: true }
    }
  )
}
