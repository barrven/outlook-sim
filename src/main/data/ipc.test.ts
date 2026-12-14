import { mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  CalendarItem,
  ClockState,
  FiredReminder,
  Folder,
  LlmGenerateResult,
  MailMessage,
  ScenarioPack,
  Settings,
  Task
} from '../../shared/data-types'
import type { GpAdmin, GpDocument, GpFolder, GpMatter, GpRecord } from '../../shared/ghostPractice'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const handlers = new Map<string, Handler>()
type FakeWindow = { webContents: { send: (channel: string, ...args: unknown[]) => void } }
const getAllWindowsMock = vi.fn<() => FakeWindow[]>(() => [])

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: Handler) => {
      handlers.set(channel, fn)
    }
  },
  BrowserWindow: {
    getAllWindows: () => getAllWindowsMock()
  }
}))

const { broadcastReminderFired, registerDataIpcHandlers } = await import('./ipc')
const { MailDb } = await import('./db')
const { ConfigStore } = await import('./config')
const { SimClock } = await import('./clock')

describe('registerDataIpcHandlers', () => {
  let baseDir: string
  let db: InstanceType<typeof MailDb>
  let config: InstanceType<typeof ConfigStore>
  let clock: InstanceType<typeof SimClock>
  const fakeEvent = {} as never

  beforeEach(() => {
    baseDir = mkdtempSync(join(tmpdir(), 'outlook-sim-ipc-'))
    db = new MailDb(baseDir)
    config = new ConfigStore(baseDir)
    clock = new SimClock(baseDir)
    handlers.clear()
    getAllWindowsMock.mockReset().mockReturnValue([])
    registerDataIpcHandlers(db, config, clock, baseDir)
  })

  afterEach(() => {
    db.close()
    rmSync(baseDir, { recursive: true, force: true })
  })

  it('registers every documented db and config channel', () => {
    expect([...handlers.keys()].sort()).toEqual(
      [
        'db:folders:list',
        'db:folders:create',
        'db:folders:rename',
        'db:folders:delete',
        'db:messages:list',
        'db:messages:get',
        'db:messages:create',
        'db:messages:update',
        'db:messages:delete',
        'db:calendarItems:list',
        'db:calendarItems:get',
        'db:calendarItems:create',
        'db:calendarItems:update',
        'db:calendarItems:delete',
'gp:matters:list',
        'gp:matters:get',
        'gp:matters:create',
        'gp:matters:update',
        'gp:matters:delete',
        'gp:records:list',
        'gp:records:create',
        'gp:records:update',
        'gp:records:delete',
        'gp:folders:list',
        'gp:folders:create',
        'gp:folders:update',
        'gp:folders:delete',
        'gp:documents:list',
        'gp:documents:create',
        'gp:documents:update',
        'gp:documents:delete',
        'gp:admin:get',
        'gp:admin:set',
        'gp:letters:createEmailDraft',
        'db:tasks:list',
        'db:tasks:get',
        'db:tasks:create',
        'db:tasks:update',
        'db:tasks:delete',
        'config:settings:get',
        'config:settings:set',
        'config:systemPrompt:get',
        'config:systemPrompt:set',
        'config:appearance:get',
        'config:appearance:set',
        'config:identity:get',
        'config:identity:set',
        'config:personas:get',
        'config:personas:set',
        'clock:get',
        'clock:now',
        'clock:start',
        'clock:pause',
        'clock:setSpeed',
        'llm:generate',
        'llm:test',
        'llm:personaReply',
        'llm:retryUnsolicitedMail',
        'llm:generatePersonas',
        'session:startFreePlay',
        'scenario:applyPack'
      ].sort()
    )
  })

  it('lists the default folders through db:folders:list', () => {
    const result = handlers.get('db:folders:list')!(fakeEvent) as Folder[]
    expect(result.map((f) => f.id)).toEqual(['inbox', 'drafts', 'sent', 'deleted'])
  })

  it('creates and reads back a message through the IPC channels', () => {
    const created = handlers.get('db:messages:create')!(fakeEvent, {
      folderId: 'inbox',
      subject: 'Hi',
      body: 'there',
      fromName: 'A',
      fromEmail: 'a@x.com',
      toName: 'B',
      toEmail: 'b@x.com',
      timestamp: 1
    }) as MailMessage

    const fetched = handlers.get('db:messages:get')!(fakeEvent, created.id) as MailMessage
    expect(fetched.subject).toBe('Hi')

    handlers.get('db:messages:update')!(fakeEvent, created.id, { isRead: true })
    expect((handlers.get('db:messages:get')!(fakeEvent, created.id) as MailMessage).isRead).toBe(true)

    handlers.get('db:messages:delete')!(fakeEvent, created.id)
    expect(handlers.get('db:messages:get')!(fakeEvent, created.id)).toBeNull()
  })

  it('creates a calendar item through the IPC channels', () => {
    const created = handlers.get('db:calendarItems:create')!(fakeEvent, {
      title: 'Deadline',
      description: '',
      startTime: 100,
      endTime: null,
      allDay: false,
      reminderMinutesBefore: null,
      recurrenceRule: null,
      itemType: 'deadline'
    }) as CalendarItem

    expect((handlers.get('db:calendarItems:list')!(fakeEvent) as CalendarItem[]).map((i) => i.id)).toEqual([
      created.id
    ])
  })

  it('046: creates, lists, updates, and deletes a task through the IPC channels', () => {
    const created = handlers.get('db:tasks:create')!(fakeEvent, {
      text: 'Call client',
      done: false,
      dueAt: null
    }) as Task

    expect((handlers.get('db:tasks:list')!(fakeEvent) as Task[]).map((t) => t.id)).toEqual([created.id])
    expect(handlers.get('db:tasks:get')!(fakeEvent, created.id)).toMatchObject({ text: 'Call client', done: false })

    const updated = handlers.get('db:tasks:update')!(fakeEvent, created.id, { done: true }) as Task
    expect(updated.done).toBe(true)

    handlers.get('db:tasks:delete')!(fakeEvent, created.id)
    expect(handlers.get('db:tasks:list')!(fakeEvent) as Task[]).toEqual([])
  })

  it('Ghost Practice: creates, updates, and deletes a matter, stamping it from the simulated clock', () => {
    const created = handlers.get('gp:matters:create')!(fakeEvent, { clientName: 'Rivera, Ana' }) as GpMatter
    const simYear = new Date(clock.now()).getFullYear()
    expect(created.matterNumber).toBe(`AB-${simYear}-0001`)
    expect(Math.abs(created.createdAt - clock.now())).toBeLessThan(5000)
    // DOC-02: a new matter arrives with the default folder tree.
    expect((handlers.get('gp:folders:list')!(fakeEvent, created.id) as GpFolder[]).length).toBeGreaterThan(10)

    const updated = handlers.get('gp:matters:update')!(fakeEvent, created.id, { status: 'lat' }) as GpMatter
    expect(updated.status).toBe('lat')
    expect(handlers.get('gp:matters:get')!(fakeEvent, created.id)).toMatchObject({ status: 'lat' })

    handlers.get('gp:matters:delete')!(fakeEvent, created.id)
    expect(handlers.get('gp:matters:list')!(fakeEvent)).toEqual([])
    expect(handlers.get('gp:folders:list')!(fakeEvent, created.id)).toEqual([])
  })

  it('073: a letter becomes an email draft with the letter attached as an HTML file', () => {
    const draftId = handlers.get('gp:letters:createEmailDraft')!(fakeEvent, {
      filename: '2026-03-01 Letter - Notice of representation',
      markdown: '**Re: Ana Rivera**',
      toName: 'Ann Adjuster',
      toEmail: 'ann@insurer.example',
      subject: 'Notice of representation',
      body: 'Please see attached.'
    }) as string
    const draft = handlers.get('db:messages:get')!(fakeEvent, draftId) as MailMessage
    expect(draft).toMatchObject({ folderId: 'drafts', toEmail: 'ann@insurer.example', subject: 'Notice of representation', isRead: true })
    expect(draft.attachments).toHaveLength(1)
    expect(draft.attachments[0].filename).toMatch(/\.html$/)
    expect(draft.attachments[0].extractedText).toBe('**Re: Ana Rivera**')
    expect(readFileSync(draft.attachments[0].path!, 'utf-8')).toContain('<strong>Re: Ana Rivera</strong>')
  })

  it('071: File tracker deadlines follow the file onto the calendar through the record and matter handlers', () => {
    const matter = handlers.get('gp:matters:create')!(fakeEvent, { clientName: 'Rivera, Ana' }) as GpMatter
    const task = handlers.get('gp:records:create')!(fakeEvent, {
      matterId: matter.id,
      kind: 'task',
      data: { text: 'Send OCF-1', dueDate: '2099-01-15' }
    }) as { id: string }
    const titles = (): string[] => (handlers.get('db:calendarItems:list')!(fakeEvent) as { title: string }[]).map((item) => item.title)
    expect(titles()).toEqual([`Task: Send OCF-1 (${matter.matterNumber} Rivera, Ana)`])

    handlers.get('gp:records:update')!(fakeEvent, task.id, { done: true })
    expect(titles()).toEqual([])

    handlers.get('gp:records:update')!(fakeEvent, task.id, { done: false })
    handlers.get('gp:matters:update')!(fakeEvent, matter.id, { status: 'closed' })
    expect(titles()).toEqual([])

    handlers.get('gp:matters:update')!(fakeEvent, matter.id, { status: 'benefits' })
    expect(titles()).toHaveLength(1)
    handlers.get('gp:matters:delete')!(fakeEvent, matter.id)
    expect(titles()).toEqual([])
  })

  it('Ghost Practice: records are listed per matter or across all, and an update merges and marks the edit', () => {
    const matter = handlers.get('gp:matters:create')!(fakeEvent, { clientName: 'Rivera, Ana' }) as GpMatter
    const other = handlers.get('gp:matters:create')!(fakeEvent, { clientName: 'Doe, John' }) as GpMatter
    const entry = handlers.get('gp:records:create')!(fakeEvent, {
      matterId: matter.id,
      kind: 'time',
      data: { date: '2026-03-01', hours: 0.5, description: 'Call with adjuster' }
    }) as GpRecord
    handlers.get('gp:records:create')!(fakeEvent, { matterId: other.id, kind: 'task', data: { text: 'Serve application' } })
    expect(entry.updatedAt).toBeNull()

    expect((handlers.get('gp:records:list')!(fakeEvent, matter.id) as GpRecord[]).map((r) => r.id)).toEqual([entry.id])
    expect(handlers.get('gp:records:list')!(fakeEvent) as GpRecord[]).toHaveLength(2)

    const voided = handlers.get('gp:records:update')!(fakeEvent, entry.id, { voided: true }) as GpRecord
    expect(voided.data).toEqual({ date: '2026-03-01', hours: 0.5, description: 'Call with adjuster', voided: true })
    expect(voided.updatedAt).not.toBeNull()

    handlers.get('gp:records:delete')!(fakeEvent, entry.id)
    expect(handlers.get('gp:records:list')!(fakeEvent, matter.id)).toEqual([])
  })

  it('Ghost Practice: folders and documents are created, moved, and deleted through the IPC channels', () => {
    const matter = handlers.get('gp:matters:create')!(fakeEvent, { clientName: 'Rivera, Ana' }) as GpMatter
    const folder = handlers.get('gp:folders:create')!(fakeEvent, { matterId: matter.id, name: 'Scans' }) as GpFolder
    const document = handlers.get('gp:documents:create')!(fakeEvent, {
      matterId: matter.id,
      name: 'April EOB.pdf',
      content: 'Explanation of benefits',
      path: '/tmp/eob.pdf',
      uploadedBy: 'Trainee'
    }) as GpDocument
    expect(document).toMatchObject({ folderId: null, path: '/tmp/eob.pdf', uploadedBy: 'Trainee' })

    const moved = handlers.get('gp:documents:update')!(fakeEvent, document.id, { folderId: folder.id }) as GpDocument
    expect(moved.folderId).toBe(folder.id)
    const renamed = handlers.get('gp:folders:update')!(fakeEvent, folder.id, { name: 'Scanned mail' }) as GpFolder
    expect(renamed.name).toBe('Scanned mail')

    handlers.get('gp:folders:delete')!(fakeEvent, folder.id)
    expect(handlers.get('gp:documents:list')!(fakeEvent, matter.id)).toEqual([])
  })

  it('Ghost Practice: firm admin round-trips, starting from the default pick-lists', () => {
    const initial = handlers.get('gp:admin:get')!(fakeEvent) as GpAdmin
    expect(initial.chargeCategories).toContain('Records')

    const next: GpAdmin = { ...initial, firmName: 'Example LLP', users: [{ name: 'Sam', role: 'Assistant', defaultRate: 90 }] }
    handlers.get('gp:admin:set')!(fakeEvent, next)
    expect(handlers.get('gp:admin:get')!(fakeEvent)).toEqual(next)
  })

  it('broadcasts a messages-changed event to every open window on create, update, and delete', () => {
    const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
    getAllWindowsMock.mockReturnValue([fakeWindow])

    const created = handlers.get('db:messages:create')!(fakeEvent, {
      folderId: 'inbox',
      subject: 'Hi',
      body: 'there',
      fromName: 'A',
      fromEmail: 'a@x.com',
      toName: 'B',
      toEmail: 'b@x.com',
      timestamp: 1
    }) as MailMessage
    expect(fakeWindow.webContents.send).toHaveBeenCalledWith('data:messages-changed')

    vi.mocked(fakeWindow.webContents.send).mockClear()
    handlers.get('db:messages:update')!(fakeEvent, created.id, { isRead: true })
    expect(fakeWindow.webContents.send).toHaveBeenCalledWith('data:messages-changed')

    vi.mocked(fakeWindow.webContents.send).mockClear()
    handlers.get('db:messages:delete')!(fakeEvent, created.id)
    expect(fakeWindow.webContents.send).toHaveBeenCalledWith('data:messages-changed')
  })

  it('044: broadcasts a calendar-items-changed event to every open window on create, update, and delete', () => {
    const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
    getAllWindowsMock.mockReturnValue([fakeWindow])

    const created = handlers.get('db:calendarItems:create')!(fakeEvent, {
      title: 'Deadline',
      description: '',
      startTime: 100,
      endTime: null,
      allDay: false,
      reminderMinutesBefore: null,
      recurrenceRule: null,
      itemType: 'deadline'
    }) as CalendarItem
    expect(fakeWindow.webContents.send).toHaveBeenCalledWith('data:calendar-items-changed')

    vi.mocked(fakeWindow.webContents.send).mockClear()
    handlers.get('db:calendarItems:update')!(fakeEvent, created.id, { title: 'Renamed' })
    expect(fakeWindow.webContents.send).toHaveBeenCalledWith('data:calendar-items-changed')

    vi.mocked(fakeWindow.webContents.send).mockClear()
    handlers.get('db:calendarItems:delete')!(fakeEvent, created.id)
    expect(fakeWindow.webContents.send).toHaveBeenCalledWith('data:calendar-items-changed')
  })

  it('round-trips settings through the config channels', () => {
    handlers.get('config:settings:set')!(fakeEvent, {
      provider: 'anthropic',
      model: 'm',
      apiKeys: { openai: '', anthropic: 'k', gemini: '', xai: '' }
    })
    const settings = handlers.get('config:settings:get')!(fakeEvent) as Settings
    expect(settings.provider).toBe('anthropic')
    expect(settings.apiKeys.anthropic).toBe('k')
  })

  it('061 AC3: round-trips appearance through the config channels', () => {
    expect(handlers.get('config:appearance:get')!(fakeEvent)).toEqual({ colorScheme: 'default' })

    handlers.get('config:appearance:set')!(fakeEvent, { colorScheme: 'dark' })
    expect(handlers.get('config:appearance:get')!(fakeEvent)).toEqual({ colorScheme: 'dark' })
  })

  it('061 AC2: broadcasts config:appearance-changed with the new scheme to every open window on set', () => {
    const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
    getAllWindowsMock.mockReturnValue([fakeWindow])

    handlers.get('config:appearance:set')!(fakeEvent, { colorScheme: 'plum' })

    expect(fakeWindow.webContents.send).toHaveBeenCalledWith('config:appearance-changed', 'plum')
  })

  it('drives the simulated clock through the IPC channels', () => {
    const initial = handlers.get('clock:get')!(fakeEvent) as ClockState
    expect(initial.running).toBe(false)

    const started = handlers.get('clock:start')!(fakeEvent) as ClockState
    expect(started.running).toBe(true)

    const sped = handlers.get('clock:setSpeed')!(fakeEvent, 10) as ClockState
    expect(sped.speed).toBe(10)

    const now = handlers.get('clock:now')!(fakeEvent) as number
    expect(typeof now).toBe('number')

    const paused = handlers.get('clock:pause')!(fakeEvent) as ClockState
    expect(paused.running).toBe(false)
    expect(handlers.get('clock:get')!(fakeEvent)).toEqual(paused)
  })

  describe('llm channels', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('registering the IPC handlers makes no network call by itself', () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch')
      handlers.clear()
      registerDataIpcHandlers(db, config, clock, baseDir)
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('llm:generate reads provider/model/key from persisted settings, not the caller', async () => {
      config.setSettings({
        provider: 'openai',
        model: 'gpt-4o',
        apiKeys: { openai: 'sk-persisted', anthropic: '', gemini: '', xai: '' }
      })
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: () => Promise.resolve({ choices: [{ message: { content: 'Hi back' } }] })
      } as Response)

      const result = (await handlers.get('llm:generate')!(fakeEvent, { userPrompt: 'Hi' })) as LlmGenerateResult

      expect(result).toEqual({ ok: true, text: 'Hi back' })
      expect((fetchSpy.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe('Bearer sk-persisted')
    })

    it('llm:test uses the explicit settings passed by the caller, ignoring persisted config', async () => {
      config.setSettings({
        provider: 'openai',
        model: 'gpt-4o',
        apiKeys: { openai: 'sk-persisted', anthropic: '', gemini: '', xai: '' }
      })
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: () => Promise.resolve({ content: [{ type: 'text', text: 'pong' }] })
      } as Response)

      const unsavedSettings: Settings = {
        provider: 'anthropic',
        model: 'claude-x',
        apiKeys: { openai: '', anthropic: 'sk-unsaved', gemini: '', xai: '' }
      }
      const result = (await handlers.get('llm:test')!(fakeEvent, unsavedSettings)) as LlmGenerateResult

      expect(result).toEqual({ ok: true, text: 'pong' })
      expect(fetchSpy.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/messages')
      expect((fetchSpy.mock.calls[0][1]?.headers as Record<string, string>)['x-api-key']).toBe('sk-unsaved')
    })

    it('027 AC4: llm:test logs a failure durably, but logs nothing on success', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'))
      const failingSettings: Settings = {
        provider: 'openai',
        model: 'gpt-4o',
        apiKeys: { openai: 'sk-bad', anthropic: '', gemini: '', xai: '' }
      }

      const result = (await handlers.get('llm:test')!(fakeEvent, failingSettings)) as LlmGenerateResult

      expect(result).toEqual({ ok: false, error: 'Network error: fetch failed' })
      expect(config.getLlmFailureLog()).toEqual([
        { timestamp: expect.any(Number), source: 'testConnection', error: 'Network error: fetch failed' }
      ])

      vi.restoreAllMocks()
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: () => Promise.resolve({ choices: [{ message: { content: 'pong' } }] })
      } as Response)
      await handlers.get('llm:test')!(fakeEvent, failingSettings)

      // Still just the one entry from the earlier failure — success adds nothing.
      expect(config.getLlmFailureLog()).toHaveLength(1)
    })

    it('llm:generate resolves with an error result instead of rejecting on failure', async () => {
      config.setSettings({
        provider: 'openai',
        model: 'gpt-4o',
        apiKeys: { openai: 'sk-persisted', anthropic: '', gemini: '', xai: '' }
      })
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'))

      const result = (await handlers.get('llm:generate')!(fakeEvent, { userPrompt: 'Hi' })) as LlmGenerateResult

      expect(result).toEqual({ ok: false, error: 'Network error: fetch failed' })
    })

    describe('llm:generatePersonas', () => {
      it('AC1: reads provider/model/key from persisted settings', async () => {
        config.setSettings({
          provider: 'openai',
          model: 'gpt-4o',
          apiKeys: { openai: 'sk-persisted', anthropic: '', gemini: '', xai: '' }
        })
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
          ok: true,
          status: 200,
          statusText: 'OK',
          json: () =>
            Promise.resolve({
              choices: [
                {
                  message: {
                    content: JSON.stringify([
                      {
                        displayName: 'Alice Chen',
                        email: 'alice@firm.com',
                        role: 'Partner',
                        bio: 'Senior partner.',
                        writingStyleNotes: 'Formal.',
                        extraPrompt: '',
                        isClient: false,
                        reportsTo: ''
                      }
                    ])
                  }
                }
              ]
            })
        } as Response)

        const result = (await handlers.get('llm:generatePersonas')!(fakeEvent, 'a small law firm')) as {
          ok: true
          personas: unknown[]
        }

        expect(result.ok).toBe(true)
        expect(result.personas).toHaveLength(1)
        expect((fetchSpy.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe(
          'Bearer sk-persisted'
        )
      })

      it('AC4: logs a failure durably with source generatePersonas, but logs nothing on success', async () => {
        config.setSettings({
          provider: 'openai',
          model: 'gpt-4o',
          apiKeys: { openai: 'sk-test', anthropic: '', gemini: '', xai: '' }
        })
        vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'))

        const result = await handlers.get('llm:generatePersonas')!(fakeEvent, 'a small law firm')

        expect(result).toEqual({ ok: false, error: 'Network error: fetch failed' })
        expect(config.getLlmFailureLog()).toEqual([
          { timestamp: expect.any(Number), source: 'generatePersonas', error: 'Network error: fetch failed' }
        ])

        vi.restoreAllMocks()
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
          ok: true,
          status: 200,
          statusText: 'OK',
          json: () => Promise.resolve({ choices: [{ message: { content: '[]' } }] })
        } as Response)
        await handlers.get('llm:generatePersonas')!(fakeEvent, 'a small law firm')

        // Still just the one entry from the earlier failure — success adds nothing.
        expect(config.getLlmFailureLog()).toHaveLength(1)
      })

      it('AC4: malformed JSON output logs a failure and never touches the persisted persona list', async () => {
        config.setPersonas([
          {
            id: 'p1',
            displayName: 'Existing',
            email: 'existing@x.com',
            role: '',
            bio: '',
            writingStyleNotes: '',
            extraPrompt: '',
            isClient: false,
            reportsTo: ''
          }
        ])
        const before = config.getPersonas()
        config.setSettings({
          provider: 'openai',
          model: 'gpt-4o',
          apiKeys: { openai: 'sk-test', anthropic: '', gemini: '', xai: '' }
        })
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
          ok: true,
          status: 200,
          statusText: 'OK',
          json: () => Promise.resolve({ choices: [{ message: { content: 'not json' } }] })
        } as Response)

        const result = await handlers.get('llm:generatePersonas')!(fakeEvent, 'a small law firm')

        expect((result as { ok: boolean }).ok).toBe(false)
        expect(config.getLlmFailureLog()).toHaveLength(1)
        expect(config.getLlmFailureLog()[0].source).toBe('generatePersonas')
        expect(config.getPersonas()).toEqual(before)
      })

      it('never persists the generated personas itself — that only happens if/when the caller accepts', async () => {
        const before = config.getPersonas()
        config.setSettings({
          provider: 'openai',
          model: 'gpt-4o',
          apiKeys: { openai: 'sk-test', anthropic: '', gemini: '', xai: '' }
        })
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
          ok: true,
          status: 200,
          statusText: 'OK',
          json: () =>
            Promise.resolve({
              choices: [
                {
                  message: {
                    content: JSON.stringify([
                      {
                        displayName: 'Alice Chen',
                        email: 'alice@firm.com',
                        role: '',
                        bio: '',
                        writingStyleNotes: '',
                        extraPrompt: '',
                        isClient: false,
                        reportsTo: ''
                      }
                    ])
                  }
                }
              ]
            })
        } as Response)

        await handlers.get('llm:generatePersonas')!(fakeEvent, 'a small law firm')

        expect(config.getPersonas()).toEqual(before)
      })
    })

    describe('llm:personaReply', () => {
      it('broadcasts data:messages-changed when the persona replies', async () => {
        config.setPersonas([
          {
            id: 'p1',
            displayName: 'Morgan Rivera',
            email: 'morgan@example.com',
            role: 'Manager',
            bio: '',
            writingStyleNotes: '',
            extraPrompt: '',
            isClient: true,
            reportsTo: ''
          }
        ])
        config.setIdentity({
          displayName: 'Jordan',
          jobTitle: '',
          fromEmail: 'jordan@example.com',
          reportsTo: '',
          department: ''
        })
        config.setSettings({
          provider: 'openai',
          model: 'gpt-4o',
          apiKeys: { openai: 'sk-test', anthropic: '', gemini: '', xai: '' }
        })
        const sent = db.createMessage({
          folderId: 'sent',
          subject: 'Hi',
          body: 'Hello',
          fromName: 'Jordan',
          fromEmail: 'jordan@example.com',
          toName: 'Morgan Rivera',
          toEmail: 'morgan@example.com',
          timestamp: 1
        })
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
          ok: true,
          status: 200,
          statusText: 'OK',
          json: () => Promise.resolve({ choices: [{ message: { content: 'Hi there!' } }] })
        } as Response)
        const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
        getAllWindowsMock.mockReturnValue([fakeWindow])

        await handlers.get('llm:personaReply')!(fakeEvent, sent.id)

        expect(fakeWindow.webContents.send).toHaveBeenCalledWith('data:messages-changed')
        expect(db.listMessages('inbox')).toHaveLength(1)
      })

      it('broadcasts llm:persona-reply-failed with the error, and inserts nothing, on failure', async () => {
        config.setPersonas([
          {
            id: 'p1',
            displayName: 'Morgan Rivera',
            email: 'morgan@example.com',
            role: 'Manager',
            bio: '',
            writingStyleNotes: '',
            extraPrompt: '',
            isClient: true,
            reportsTo: ''
          }
        ])
        config.setIdentity({
          displayName: 'Jordan',
          jobTitle: '',
          fromEmail: 'jordan@example.com',
          reportsTo: '',
          department: ''
        })
        config.setSettings({
          provider: 'openai',
          model: 'gpt-4o',
          apiKeys: { openai: 'sk-test', anthropic: '', gemini: '', xai: '' }
        })
        const sent = db.createMessage({
          folderId: 'sent',
          subject: 'Hi',
          body: 'Hello',
          fromName: 'Jordan',
          fromEmail: 'jordan@example.com',
          toName: 'Morgan Rivera',
          toEmail: 'morgan@example.com',
          timestamp: 1
        })
        vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'))
        const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
        getAllWindowsMock.mockReturnValue([fakeWindow])

        await handlers.get('llm:personaReply')!(fakeEvent, sent.id)

        expect(fakeWindow.webContents.send).toHaveBeenCalledWith(
          'llm:persona-reply-failed',
          sent.id,
          'Network error: fetch failed'
        )
        expect(fakeWindow.webContents.send).not.toHaveBeenCalledWith('data:messages-changed')
        expect(db.listMessages('inbox')).toEqual([])
        // 027 AC4: logged durably, independent of any UI banner.
        expect(config.getLlmFailureLog()).toEqual([
          { timestamp: expect.any(Number), source: 'personaReply', error: 'Network error: fetch failed' }
        ])
      })

      it('027 AC2/AC3: Retry (re-calling with the same sentMessageId) can succeed after a prior failure, completing the original action', async () => {
        config.setPersonas([
          {
            id: 'p1',
            displayName: 'Morgan Rivera',
            email: 'morgan@example.com',
            role: 'Manager',
            bio: '',
            writingStyleNotes: '',
            extraPrompt: '',
            isClient: true,
            reportsTo: ''
          }
        ])
        config.setIdentity({
          displayName: 'Jordan',
          jobTitle: '',
          fromEmail: 'jordan@example.com',
          reportsTo: '',
          department: ''
        })
        config.setSettings({
          provider: 'openai',
          model: 'gpt-4o',
          apiKeys: { openai: 'sk-test', anthropic: '', gemini: '', xai: '' }
        })
        const sent = db.createMessage({
          folderId: 'sent',
          subject: 'Hi',
          body: 'Hello',
          fromName: 'Jordan',
          fromEmail: 'jordan@example.com',
          toName: 'Morgan Rivera',
          toEmail: 'morgan@example.com',
          timestamp: 1
        })
        const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('fetch failed'))
        const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
        getAllWindowsMock.mockReturnValue([fakeWindow])

        const firstResult = await handlers.get('llm:personaReply')!(fakeEvent, sent.id)
        expect(firstResult).toEqual({ ok: false, error: 'Network error: fetch failed' })

        // Retry: the exact same call, same sentMessageId — this time it succeeds.
        fetchSpy.mockResolvedValueOnce({
          ok: true,
          status: 200,
          statusText: 'OK',
          json: () => Promise.resolve({ choices: [{ message: { content: 'Hi there!' } }] })
        } as Response)
        const secondResult = await handlers.get('llm:personaReply')!(fakeEvent, sent.id)

        expect(secondResult).toMatchObject({ ok: true, replied: true })
        expect(fakeWindow.webContents.send).toHaveBeenCalledWith('data:messages-changed')
        expect(db.listMessages('inbox')).toHaveLength(1)
        // The failure log keeps the first attempt's entry — logging doesn't get retroactively erased by a later success.
        expect(config.getLlmFailureLog()).toHaveLength(1)
      })

      it('does nothing (no broadcast, no message) when the recipient is not a persona', async () => {
        const sent = db.createMessage({
          folderId: 'sent',
          subject: 'Hi',
          body: 'Hello',
          fromName: 'Jordan',
          fromEmail: 'jordan@example.com',
          toName: 'Stranger',
          toEmail: 'stranger@example.com',
          timestamp: 1
        })
        const fetchSpy = vi.spyOn(globalThis, 'fetch')
        const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
        getAllWindowsMock.mockReturnValue([fakeWindow])

        await handlers.get('llm:personaReply')!(fakeEvent, sent.id)

        expect(fetchSpy).not.toHaveBeenCalled()
        expect(fakeWindow.webContents.send).not.toHaveBeenCalled()
      })
    })

    describe('llm:retryUnsolicitedMail', () => {
      it('027: on failure, broadcasts llm:unsolicited-mail-failed and logs it durably', async () => {
        config.setPersonas([
          {
            id: 'p1',
            displayName: 'Morgan Rivera',
            email: 'morgan@example.com',
            role: 'Manager',
            bio: '',
            writingStyleNotes: '',
            extraPrompt: '',
            isClient: false,
            reportsTo: ''
          }
        ])
        config.setSettings({
          provider: 'openai',
          model: 'gpt-4o',
          apiKeys: { openai: 'sk-test', anthropic: '', gemini: '', xai: '' }
        })
        vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'))
        const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
        getAllWindowsMock.mockReturnValue([fakeWindow])

        const result = await handlers.get('llm:retryUnsolicitedMail')!(fakeEvent)

        expect(result).toEqual({ ok: false, error: 'Network error: fetch failed' })
        expect(fakeWindow.webContents.send).toHaveBeenCalledWith(
          'llm:unsolicited-mail-failed',
          'Network error: fetch failed'
        )
        expect(config.getLlmFailureLog()).toEqual([
          { timestamp: expect.any(Number), source: 'unsolicitedMail', error: 'Network error: fetch failed' }
        ])
      })

      it('027 AC3: on success, broadcasts data:messages-changed and completes the original action (a message is inserted)', async () => {
        config.setPersonas([
          {
            id: 'p1',
            displayName: 'Morgan Rivera',
            email: 'morgan@example.com',
            role: 'Manager',
            bio: '',
            writingStyleNotes: '',
            extraPrompt: '',
            isClient: false,
            reportsTo: ''
          }
        ])
        config.setIdentity({
          displayName: 'Jordan',
          jobTitle: '',
          fromEmail: 'jordan@example.com',
          reportsTo: '',
          department: ''
        })
        config.setSettings({
          provider: 'openai',
          model: 'gpt-4o',
          apiKeys: { openai: 'sk-test', anthropic: '', gemini: '', xai: '' }
        })
        vi.spyOn(globalThis, 'fetch').mockResolvedValue({
          ok: true,
          status: 200,
          statusText: 'OK',
          json: () => Promise.resolve({ choices: [{ message: { content: 'Subject: Hi\n\nBody text' } }] })
        } as Response)
        const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
        getAllWindowsMock.mockReturnValue([fakeWindow])

        const result = await handlers.get('llm:retryUnsolicitedMail')!(fakeEvent)

        expect(result).toMatchObject({ ok: true, sent: true })
        expect(fakeWindow.webContents.send).toHaveBeenCalledWith('data:messages-changed')
        expect(db.listMessages('inbox')).toHaveLength(1)
        expect(config.getLlmFailureLog()).toEqual([])
      })
    })
  })

  describe('session:startFreePlay', () => {
    it('resets an already-empty mailbox/calendar with no confirmation needed', () => {
      const result = handlers.get('session:startFreePlay')!(fakeEvent)
      expect(result).toEqual({ ok: true })
    })

    it('refuses to wipe a non-empty mailbox without confirmation, and leaves the data intact', () => {
      const message = db.createMessage({
        folderId: 'inbox',
        subject: 'Keep me',
        body: 'body',
        fromName: 'A',
        fromEmail: 'a@x.com',
        toName: 'B',
        toEmail: 'b@x.com',
        timestamp: 1
      })

      const result = handlers.get('session:startFreePlay')!(fakeEvent)

      expect(result).toEqual({ ok: false, needsConfirmation: true })
      expect(db.getMessage(message.id)).not.toBeNull()
    })

    it('refuses to wipe non-empty calendar data without confirmation, even with no messages', () => {
      db.createCalendarItem({
        title: 'Deadline',
        description: '',
        startTime: 100,
        endTime: null,
        allDay: false,
        reminderMinutesBefore: null,
        recurrenceRule: null,
        itemType: 'deadline'
      })

      const result = handlers.get('session:startFreePlay')!(fakeEvent)

      expect(result).toEqual({ ok: false, needsConfirmation: true })
      expect(db.listCalendarItems()).toHaveLength(1)
    })

    it('wipes mailbox and calendar data when called with confirmed:true, and broadcasts the change', () => {
      const message = db.createMessage({
        folderId: 'inbox',
        subject: 'Gone',
        body: 'body',
        fromName: 'A',
        fromEmail: 'a@x.com',
        toName: 'B',
        toEmail: 'b@x.com',
        timestamp: 1
      })
      const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
      getAllWindowsMock.mockReturnValue([fakeWindow])

      const result = handlers.get('session:startFreePlay')!(fakeEvent, true)

      expect(result).toEqual({ ok: true })
      expect(db.getMessage(message.id)).toBeNull()
      expect(fakeWindow.webContents.send).toHaveBeenCalledWith('data:messages-changed')
    })

    it('does not broadcast when confirmation is still needed', () => {
      db.createMessage({
        folderId: 'inbox',
        subject: 'Keep me',
        body: 'body',
        fromName: 'A',
        fromEmail: 'a@x.com',
        toName: 'B',
        toEmail: 'b@x.com',
        timestamp: 1
      })
      const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
      getAllWindowsMock.mockReturnValue([fakeWindow])

      handlers.get('session:startFreePlay')!(fakeEvent)

      expect(fakeWindow.webContents.send).not.toHaveBeenCalled()
    })
  })

  describe('scenario:applyPack', () => {
    const PACK: ScenarioPack = {
      name: 'Grillo Law Intake',
      description: '',
      personas: [
        {
          displayName: 'Morgan Rivera',
          email: 'morgan@example.com',
          role: 'Claims Adjuster',
          bio: '',
          writingStyleNotes: '',
          extraPrompt: ''
        }
      ],
      inbox: [
        {
          subject: 'Welcome to the file',
          body: 'body',
          fromName: 'Morgan Rivera',
          fromEmail: 'morgan@example.com',
          toName: 'Trainee',
          toEmail: 'trainee@example.com',
          offsetMinutes: -60
        }
      ],
      calendarItems: [
        {
          title: 'Discovery deadline',
          description: '',
          offsetMinutes: 1440,
          durationMinutes: null,
          allDay: false,
          reminderMinutesBefore: null,
          itemType: 'deadline'
        }
      ],
      timedMessages: []
    }

    it('applies an already-empty mailbox/calendar with no confirmation needed', () => {
      const result = handlers.get('scenario:applyPack')!(fakeEvent, PACK)

      expect(result).toEqual({ ok: true })
      expect(db.listMessages('inbox')).toHaveLength(1)
      expect(db.listCalendarItems()).toHaveLength(1)
      expect(config.getPersonas().map((p) => p.email)).toEqual(['morgan@example.com'])
    })

    it('refuses to overwrite a non-empty mailbox without confirmation, and leaves the data intact', () => {
      const message = db.createMessage({
        folderId: 'inbox',
        subject: 'Keep me',
        body: 'body',
        fromName: 'A',
        fromEmail: 'a@x.com',
        toName: 'B',
        toEmail: 'b@x.com',
        timestamp: 1
      })

      const result = handlers.get('scenario:applyPack')!(fakeEvent, PACK)

      expect(result).toEqual({ ok: false, needsConfirmation: true })
      expect(db.getMessage(message.id)).not.toBeNull()
      expect(db.listMessages('inbox')).toHaveLength(1)
    })

    it('applies regardless when called with confirmed:true, and broadcasts the change', () => {
      db.createMessage({
        folderId: 'inbox',
        subject: 'Old message',
        body: 'body',
        fromName: 'A',
        fromEmail: 'a@x.com',
        toName: 'B',
        toEmail: 'b@x.com',
        timestamp: 1
      })
      const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
      getAllWindowsMock.mockReturnValue([fakeWindow])

      const result = handlers.get('scenario:applyPack')!(fakeEvent, PACK, true)

      expect(result).toEqual({ ok: true })
      const messages = db.listMessages('inbox')
      expect(messages.map((m) => m.subject)).toEqual(['Welcome to the file'])
      expect(fakeWindow.webContents.send).toHaveBeenCalledWith('data:messages-changed')
    })

    it('does not broadcast, and does not apply, when confirmation is still needed', () => {
      db.createMessage({
        folderId: 'inbox',
        subject: 'Keep me',
        body: 'body',
        fromName: 'A',
        fromEmail: 'a@x.com',
        toName: 'B',
        toEmail: 'b@x.com',
        timestamp: 1
      })
      const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
      getAllWindowsMock.mockReturnValue([fakeWindow])

      handlers.get('scenario:applyPack')!(fakeEvent, PACK)

      expect(fakeWindow.webContents.send).not.toHaveBeenCalled()
      expect(config.getPersonas()).toEqual([])
    })
  })
})

describe('broadcastReminderFired', () => {
  it('sends the fired reminder to every open window on the calendar:reminder-fired channel', () => {
    const reminder: FiredReminder = {
      id: 'cal-1:5000',
      seriesId: 'cal-1',
      title: 'Filing deadline',
      startTime: 5000
    }
    const fakeWindow: FakeWindow = { webContents: { send: vi.fn() } }
    getAllWindowsMock.mockReset().mockReturnValue([fakeWindow])

    broadcastReminderFired(reminder)

    expect(fakeWindow.webContents.send).toHaveBeenCalledWith('calendar:reminder-fired', reminder)
  })

  it('sends to every open window, not just the first', () => {
    const reminder: FiredReminder = {
      id: 'cal-1:5000',
      seriesId: 'cal-1',
      title: 'Filing deadline',
      startTime: 5000
    }
    const windowA: FakeWindow = { webContents: { send: vi.fn() } }
    const windowB: FakeWindow = { webContents: { send: vi.fn() } }
    getAllWindowsMock.mockReset().mockReturnValue([windowA, windowB])

    broadcastReminderFired(reminder)

    expect(windowA.webContents.send).toHaveBeenCalledWith('calendar:reminder-fired', reminder)
    expect(windowB.webContents.send).toHaveBeenCalledWith('calendar:reminder-fired', reminder)
  })
})
