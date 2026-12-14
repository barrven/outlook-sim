import { useEffect, useState, type FormEvent, type ReactElement } from 'react'
import type { MailMessage, Persona } from '../../../shared/data-types'
import { toDateString, type GpFolder, type GpMatter, type GpRecord } from '../../../shared/ghostPractice'
import { emailDocument, FILED_CATEGORY, suggestFiling } from '../../../shared/emailFiling'

interface FileToMatterDialogProps {
  // One email from the Reading Pane, or several from the message list's
  // right-click menu.
  messages: MailMessage[]
  onClose: () => void
}

// "By sender" files each email into the correspondence subfolder for the
// role its other party plays on the chosen matter (client, adjuster,
// clinic...). It is the only choice that makes sense for several emails at
// once, and the default for one.
const BY_SENDER = 'by-sender'
const TOP_LEVEL = 'top-level'

interface Lookup {
  matters: GpMatter[]
  contacts: GpRecord[]
  personas: Persona[]
  traineeEmail: string
}

// Files emails to a File tracker matter in one step (spec LATER-03): each
// email becomes a Markdown document in the matter's correspondence
// folders, its attachments are saved next to it, an "Email" entry goes on
// the matter's activity log, and the message gets the "Filed" category.
function FileToMatterDialog({ messages, onClose }: FileToMatterDialogProps): ReactElement {
  const [lookup, setLookup] = useState<Lookup | null>(null)
  const [matterId, setMatterId] = useState('')
  const [folders, setFolders] = useState<GpFolder[]>([])
  const [folderChoice, setFolderChoice] = useState(BY_SENDER)
  const [saveAttachments, setSaveAttachments] = useState(true)
  const [addToLog, setAddToLog] = useState(true)
  const [newClientName, setNewClientName] = useState('')
  const [filing, setFiling] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      window.api.gp.matters.list(),
      window.api.gp.records.list(),
      window.api.data.personas.get(),
      window.api.data.identity.get()
    ]).then(([matters, records, personas, identity]) => {
      if (cancelled) return
      const next: Lookup = {
        matters,
        contacts: (records as GpRecord[]).filter((record) => record.kind === 'contact'),
        personas: personas ?? [],
        traineeEmail: identity?.fromEmail ?? ''
      }
      setLookup(next)
      const first = messages[0]
      const suggested = first
        ? suggestFiling(first, next.matters, next.contacts, next.personas, next.traineeEmail).matterId
        : null
      setMatterId(suggested ?? next.matters[0]?.id ?? '')
    })
    return () => {
      cancelled = true
    }
  }, [messages])

  useEffect(() => {
    if (!matterId) return
    let cancelled = false
    window.api.gp.folders.list(matterId).then((result) => {
      if (!cancelled) setFolders(result)
    })
    return () => {
      cancelled = true
    }
  }, [matterId])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const savableAttachmentCount = messages.reduce(
    (count, message) =>
      count + message.attachments.filter((attachment) => attachment.path || attachment.extractedText !== undefined).length,
    0
  )
  const alreadyFiled = messages.some((message) => message.categories.includes(FILED_CATEGORY))
  const matter = lookup?.matters.find((candidate) => candidate.id === matterId) ?? null

  // The folder an email goes into on the chosen matter. A suggested folder
  // the matter no longer has (renamed or deleted) falls back to the parent
  // "Correspondence" folder, then to the matter's top level.
  function folderIdFor(message: MailMessage, target: GpMatter, targetFolders: GpFolder[]): string | null {
    if (folderChoice === TOP_LEVEL) return null
    if (folderChoice !== BY_SENDER) return folderChoice
    if (!lookup) return null
    const { folderName } = suggestFiling(message, [target], lookup.contacts, lookup.personas, lookup.traineeEmail)
    const byName = (name: string): GpFolder | undefined => targetFolders.find((folder) => folder.name === name)
    return (byName(folderName) ?? byName('02 Correspondence'))?.id ?? null
  }

  async function fileInto(target: GpMatter, targetFolders: GpFolder[]): Promise<void> {
    if (!lookup) return
    for (const message of messages) {
      const folderId = folderIdFor(message, target, targetFolders)
      const { name, content } = emailDocument(message)
      const document = await window.api.gp.documents.create({ matterId: target.id, folderId, name, content })
      if (saveAttachments) {
        for (const attachment of message.attachments) {
          if (!attachment.path && attachment.extractedText === undefined) continue
          await window.api.gp.documents.create({
            matterId: target.id,
            folderId,
            name: attachment.filename,
            content: attachment.extractedText ?? '',
            path: attachment.path ?? null
          })
        }
      }
      if (addToLog) {
        const { who } = suggestFiling(message, [target], lookup.contacts, lookup.personas, lookup.traineeEmail)
        await window.api.gp.records.create({
          matterId: target.id,
          kind: 'log',
          data: {
            date: toDateString(message.timestamp),
            type: 'Email',
            who,
            summary: message.subject.trim() || '(no subject)',
            documentId: document.id
          }
        })
      }
      if (!message.categories.includes(FILED_CATEGORY)) {
        await window.api.data.messages.update(message.id, { categories: [...message.categories, FILED_CATEGORY] })
      }
    }
  }

  async function handleFile(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!matter || filing) return
    setFiling(true)
    await fileInto(matter, folders)
    onClose()
  }

  async function handleCreateAndFile(event: FormEvent): Promise<void> {
    event.preventDefault()
    const clientName = newClientName.trim()
    if (!clientName || filing) return
    setFiling(true)
    const created = await window.api.gp.matters.create({ clientName })
    const createdFolders = await window.api.gp.folders.list(created.id)
    await fileInto(created, createdFolders)
    onClose()
  }

  const title = messages.length === 1 ? 'File email to matter' : `File ${messages.length} emails to matter`

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-dialog file-to-matter-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="file-to-matter-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="file-to-matter-title" className="modal-title">
          {title}
        </h2>
        {!lookup ? (
          <p className="file-to-matter-note">Loading files…</p>
        ) : lookup.matters.length === 0 ? (
          <form className="file-to-matter-form" onSubmit={handleCreateAndFile}>
            <p className="file-to-matter-note">No File tracker files yet. Create one to file into.</p>
            <input
              autoFocus
              aria-label="New file client name"
              placeholder="Client name"
              value={newClientName}
              onChange={(event) => setNewClientName(event.target.value)}
            />
            <div className="modal-actions file-to-matter-actions">
              <button type="submit" className="btn-primary" disabled={!newClientName.trim() || filing}>
                Create file and file
              </button>
              <button type="button" onClick={onClose}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <form className="file-to-matter-form" onSubmit={handleFile}>
            <label className="file-to-matter-row">
              <span>File</span>
              <select value={matterId} onChange={(event) => setMatterId(event.target.value)}>
                {lookup.matters.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.matterNumber} — {candidate.clientName}
                    {candidate.status === 'closed' ? ' (closed)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="file-to-matter-row">
              <span>Folder</span>
              <select value={folderChoice} onChange={(event) => setFolderChoice(event.target.value)}>
                <option value={BY_SENDER}>Correspondence, by sender</option>
                <option value={TOP_LEVEL}>Top level</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </label>
            {savableAttachmentCount > 0 && (
              <label className="file-to-matter-check">
                <input
                  type="checkbox"
                  checked={saveAttachments}
                  onChange={(event) => setSaveAttachments(event.target.checked)}
                />
                Save {savableAttachmentCount === 1 ? 'the attachment' : `${savableAttachmentCount} attachments`} too
              </label>
            )}
            <label className="file-to-matter-check">
              <input type="checkbox" checked={addToLog} onChange={(event) => setAddToLog(event.target.checked)} />
              Add to the file&apos;s activity log
            </label>
            {alreadyFiled && (
              <p className="file-to-matter-note">
                {messages.length === 1 ? 'This email has' : 'Some of these emails have'} already been filed once.
              </p>
            )}
            <div className="modal-actions file-to-matter-actions">
              <button type="submit" className="btn-primary" disabled={!matter || filing}>
                File
              </button>
              <button type="button" onClick={onClose}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export default FileToMatterDialog
