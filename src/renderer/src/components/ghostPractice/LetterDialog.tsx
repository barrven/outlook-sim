import { useEffect, useState, type ReactElement } from 'react'
import type { Persona } from '../../../../shared/data-types'
import type { GpFolder, GpMatter, GpRecord } from '../../../../shared/ghostPractice'
import {
  fillTemplate,
  letterValues,
  LETTER_TEMPLATES,
  type LetterRecipient,
  type LetterTemplate
} from '../../../../shared/letterTemplates'
import type { GpContext } from './fields'

interface LetterDialogProps {
  matter: GpMatter
  ctx: GpContext
  onClose: () => void
  onSaved: () => void
}

interface Recipient {
  key: string
  name: string
  email: string
}

// Who a letter can go to on this file, by the template's recipient kind:
// the adjuster from the file's insurer fields, the client from the file
// (or its linked persona), clinics from the People tab.
function recipientsFor(kind: LetterRecipient, matter: GpMatter, contacts: GpRecord[], personas: Persona[]): Recipient[] {
  if (kind === 'adjuster') {
    return matter.adjusterName || matter.adjusterEmail
      ? [{ key: 'adjuster', name: matter.adjusterName, email: matter.adjusterEmail }]
      : []
  }
  if (kind === 'client') {
    const persona = personas.find((candidate) => candidate.id === matter.clientPersonaId)
    return [{ key: 'client', name: matter.clientName, email: matter.clientEmail || persona?.email || '' }]
  }
  return contacts
    .filter((record) => record.data.role === 'Clinic')
    .map((record) => ({
      key: record.id,
      name: String(record.data.organization || record.data.name || ''),
      email: String(record.data.email ?? '')
    }))
}

// Builds one of the standard letters from the file (LATER-02). The trainee
// edits the text, then saves it to the file's correspondence folder, or
// saves it and opens a new email to the recipient with the letter attached.
function LetterDialog({ matter, ctx, onClose, onSaved }: LetterDialogProps): ReactElement {
  const [template, setTemplate] = useState<LetterTemplate>(LETTER_TEMPLATES[0])
  const [contacts, setContacts] = useState<GpRecord[]>([])
  const [folders, setFolders] = useState<GpFolder[]>([])
  const [senderTitle, setSenderTitle] = useState('')
  const [recipientKey, setRecipientKey] = useState('')
  const [text, setText] = useState('')
  // Once the trainee edits the text, switching recipient no longer
  // overwrites it; switching template does (that's asking for a new letter).
  const [edited, setEdited] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      window.api.gp.records.list(matter.id),
      window.api.gp.folders.list(matter.id),
      window.api.data.identity.get()
    ]).then(([records, folderList, identity]) => {
      if (cancelled) return
      setContacts((records as GpRecord[]).filter((record) => record.kind === 'contact'))
      setFolders(folderList)
      setSenderTitle(identity?.jobTitle ?? '')
    })
    return () => {
      cancelled = true
    }
  }, [matter.id])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const recipients = recipientsFor(template.recipient, matter, contacts, ctx.personas)
  const recipient = recipients.find((candidate) => candidate.key === recipientKey) ?? recipients[0] ?? null
  const values = letterValues({
    matter,
    admin: ctx.admin,
    senderName: ctx.currentUser,
    senderTitle,
    today: ctx.today,
    recipientName: recipient?.name ?? ''
  })
  const generated = fillTemplate(template.body, values)
  const letterText = edited ? text : generated

  function chooseTemplate(id: string): void {
    const next = LETTER_TEMPLATES.find((candidate) => candidate.id === id)
    if (!next) return
    setTemplate(next)
    setRecipientKey('')
    setEdited(false)
  }

  const documentName = `${ctx.today} Letter - ${template.name}`

  async function saveToFile(): Promise<void> {
    const folder = folders.find((candidate) => candidate.name === template.folderName)
    await window.api.gp.documents.create({
      matterId: matter.id,
      folderId: folder?.id ?? null,
      name: documentName,
      content: letterText
    })
  }

  async function handleSave(): Promise<void> {
    if (busy) return
    setBusy(true)
    await saveToFile()
    onSaved()
    onClose()
  }

  async function handleSaveAndEmail(): Promise<void> {
    if (busy || !recipient) return
    setBusy(true)
    await saveToFile()
    const draftId = await window.api.gp.letters.createEmailDraft({
      filename: documentName,
      markdown: letterText,
      toName: recipient.name,
      toEmail: recipient.email,
      subject: fillTemplate(template.subject, values),
      body: `Please see the attached letter regarding ${matter.clientName}.\n\n${ctx.currentUser}`
    })
    await window.api.compose.open({ draftId })
    onSaved()
    onClose()
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-dialog gp-letter-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gp-letter-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id="gp-letter-title" className="modal-title">
          New letter
        </h2>
        <div className="gp-letter-row">
          <label htmlFor="gp-letter-template">Letter</label>
          <select id="gp-letter-template" value={template.id} onChange={(event) => chooseTemplate(event.target.value)}>
            {LETTER_TEMPLATES.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.name}
              </option>
            ))}
          </select>
        </div>
        <div className="gp-letter-row">
          <label htmlFor="gp-letter-recipient">To</label>
          {recipients.length > 0 ? (
            <select
              id="gp-letter-recipient"
              value={recipient?.key ?? ''}
              onChange={(event) => setRecipientKey(event.target.value)}
            >
              {recipients.map((candidate) => (
                <option key={candidate.key} value={candidate.key}>
                  {candidate.name || '(no name)'}
                  {candidate.email ? ` <${candidate.email}>` : ''}
                </option>
              ))}
            </select>
          ) : (
            <span className="gp-muted">
              {template.recipient === 'clinic'
                ? 'No clinic on the People tab yet.'
                : 'No adjuster on this file yet. Add one in Edit file details.'}
            </span>
          )}
        </div>
        <textarea
          aria-label="Letter text"
          className="gp-letter-text"
          value={letterText}
          onChange={(event) => {
            setText(event.target.value)
            setEdited(true)
          }}
        />
        <p className="gp-muted gp-letter-note">
          Gaps in [brackets] are details this file doesn&apos;t have yet. The copy is saved to {template.folderName}.
        </p>
        <div className="modal-actions gp-letter-actions">
          <button type="button" className="btn-primary" disabled={busy || !recipient?.email} onClick={handleSaveAndEmail}>
            Save and email
          </button>
          <button type="button" disabled={busy} onClick={handleSave}>
            Save to file
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

export default LetterDialog
