import type { LetterEmailDraftInput } from '../shared/letterTemplates'
import type {
  AppearanceConfig,
  ApplyScenarioPackResult,
  CalendarItem,
  CalendarItemPatch,
  ClockState,
  ColorScheme,
  ComposeOpenOptions,
  FiredReminder,
  Folder,
  GeneratePersonasResult,
  GenerateUnsolicitedMailResult,
  LlmGenerateInput,
  LlmGenerateResult,
  MailMessage,
  MailMessagePatch,
  NewCalendarItem,
  NewFolder,
  NewMailMessage,
  NewTask,
  Persona,
  PersonaReplyResult,
  PickAttachmentResult,
  PickPersonasFileResult,
  PickScenarioPackResult,
  SaveScenarioPackResult,
  ScenarioPack,
  Settings,
  StartFreePlayResult,
  SystemPromptConfig,
  Task,
  TaskPatch,
  TraineeIdentity
} from '../shared/data-types'
import type {
  GpAdmin,
  GpDocument,
  GpDocumentPatch,
  GpFolder,
  GpFolderPatch,
  GpMatter,
  GpMatterPatch,
  GpRecord,
  GpRecordData,
  NewGpDocument,
  NewGpFolder,
  NewGpMatter,
  NewGpRecord
} from '../shared/ghostPractice'

export interface GhostPracticeApi {
  matters: {
    list: () => Promise<GpMatter[]>
    get: (id: string) => Promise<GpMatter | null>
    create: (matter: NewGpMatter) => Promise<GpMatter>
    update: (id: string, patch: GpMatterPatch) => Promise<GpMatter | null>
    delete: (id: string) => Promise<void>
  }
  records: {
    list: (matterId?: string) => Promise<GpRecord[]>
    create: (record: NewGpRecord) => Promise<GpRecord>
    update: (id: string, data: GpRecordData) => Promise<GpRecord | null>
    delete: (id: string) => Promise<void>
  }
  folders: {
    list: (matterId: string) => Promise<GpFolder[]>
    create: (folder: NewGpFolder) => Promise<GpFolder>
    update: (id: string, patch: GpFolderPatch) => Promise<GpFolder | null>
    delete: (id: string) => Promise<void>
  }
  documents: {
    list: (matterId: string) => Promise<GpDocument[]>
    create: (document: NewGpDocument) => Promise<GpDocument>
    update: (id: string, patch: GpDocumentPatch) => Promise<GpDocument | null>
    delete: (id: string) => Promise<void>
  }
  admin: {
    get: () => Promise<GpAdmin>
    set: (admin: GpAdmin) => Promise<void>
  }
  letters: {
    // Creates an email draft with the letter attached; returns its id.
    createEmailDraft: (input: LetterEmailDraftInput) => Promise<string>
  }
}

export interface DataApi {
  folders: {
    list: () => Promise<Folder[]>
    create: (folder: NewFolder) => Promise<Folder>
    rename: (id: string, name: string) => Promise<void>
    delete: (id: string) => Promise<void>
  }
  messages: {
    list: (folderId?: string) => Promise<MailMessage[]>
    get: (id: string) => Promise<MailMessage | null>
    create: (message: NewMailMessage) => Promise<MailMessage>
    update: (id: string, patch: MailMessagePatch) => Promise<MailMessage | null>
    delete: (id: string) => Promise<void>
  }
  calendarItems: {
    list: () => Promise<CalendarItem[]>
    get: (id: string) => Promise<CalendarItem | null>
    create: (item: NewCalendarItem) => Promise<CalendarItem>
    update: (id: string, patch: CalendarItemPatch) => Promise<CalendarItem | null>
    delete: (id: string) => Promise<void>
  }
  tasks: {
    list: () => Promise<Task[]>
    get: (id: string) => Promise<Task | null>
    create: (task: NewTask) => Promise<Task>
    update: (id: string, patch: TaskPatch) => Promise<Task | null>
    delete: (id: string) => Promise<void>
  }
  settings: {
    get: () => Promise<Settings>
    set: (settings: Settings) => Promise<void>
  }
  systemPrompt: {
    get: () => Promise<SystemPromptConfig>
    set: (value: SystemPromptConfig) => Promise<void>
  }
  appearance: {
    get: () => Promise<AppearanceConfig>
    set: (value: AppearanceConfig) => Promise<void>
  }
  identity: {
    get: () => Promise<TraineeIdentity>
    set: (identity: TraineeIdentity) => Promise<void>
  }
  personas: {
    get: () => Promise<Persona[]>
    set: (personas: Persona[]) => Promise<void>
  }
  clock: {
    get: () => Promise<ClockState>
    now: () => Promise<number>
    start: () => Promise<ClockState>
    pause: () => Promise<ClockState>
    setSpeed: (speed: number) => Promise<ClockState>
  }
}

export interface AppApi {
  getVersion: () => Promise<string>
}

export interface ComposeApi {
  open: (options?: ComposeOpenOptions) => Promise<void>
}

export interface MessagePopoutApi {
  open: (messageId: string) => Promise<void>
}

export interface CalendarPopoutApi {
  open: (seriesId: string, originalStartTime: number) => Promise<void>
}

export interface AttachmentPopoutApi {
  open: (messageId: string, attachmentIndex: number) => Promise<void>
}

export interface SessionApi {
  startFreePlay: (confirmed?: boolean) => Promise<StartFreePlayResult>
}

export interface ScenarioApi {
  pickPack: () => Promise<PickScenarioPackResult>
  applyPack: (pack: ScenarioPack, confirmed?: boolean) => Promise<ApplyScenarioPackResult>
  savePack: () => Promise<SaveScenarioPackResult>
}

export interface PersonasFileApi {
  pick: () => Promise<PickPersonasFileResult>
}

export interface AttachmentsApi {
  pick: () => Promise<PickAttachmentResult>
  extractText: (filePath: string) => Promise<string | undefined>
  open: (filePath: string) => Promise<string>
  pathForFile: (file: File) => string
}

export interface LlmApi {
  generate: (input: LlmGenerateInput) => Promise<LlmGenerateResult>
  test: (settings: Settings) => Promise<LlmGenerateResult>
  personaReply: (sentMessageId: string) => Promise<PersonaReplyResult>
  retryUnsolicitedMail: () => Promise<GenerateUnsolicitedMailResult>
  generatePersonas: (description: string) => Promise<GeneratePersonasResult>
}

export {}

declare global {
  interface Window {
    api: {
      app: AppApi
      data: DataApi
      gp: GhostPracticeApi
      compose: ComposeApi
      messagePopout: MessagePopoutApi
      calendarPopout: CalendarPopoutApi
      attachmentPopout: AttachmentPopoutApi
      session: SessionApi
      scenario: ScenarioApi
      personasFile: PersonasFileApi
      attachments: AttachmentsApi
      llm: LlmApi
      onMessagesChanged: (callback: () => void) => () => void
      onCalendarItemsChanged: (callback: () => void) => () => void
      onPersonaReplyFailed: (callback: (sentMessageId: string, error: string) => void) => () => void
      onUnsolicitedMailFailed: (callback: (error: string) => void) => () => void
      onReminderFired: (callback: (reminder: FiredReminder) => void) => () => void
      onAppearanceChanged: (callback: (colorScheme: ColorScheme) => void) => () => void
    }
  }
}
