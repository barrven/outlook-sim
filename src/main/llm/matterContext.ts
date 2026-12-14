import type { Persona } from '../../shared/data-types'
import type { GpMatter, GpRecord, GpRecordKind } from '../../shared/ghostPractice'
import { GP_RECORD_FIELDS, GP_STATUS_LABELS } from '../../shared/ghostPractice'
import type { MailDb } from '../data/db'

// A per-document cap, not an LLM-generated summary — keeps a very large
// document from blowing out the prompt while staying free/instant. Content
// is already plain text or Markdown, so a hard slice is a reasonable
// "summary" for a training simulator's purposes.
const MAX_DOCUMENT_CONTENT_CHARS = 4000

function truncate(text: string): string {
  return text.length > MAX_DOCUMENT_CONTENT_CHARS
    ? `${text.slice(0, MAX_DOCUMENT_CONTENT_CHARS)}\n[...truncated]`
    : text
}

// Only the facts a client would plausibly know about their own file —
// enough for a persona to stay consistent with what the trainee sees.
function matterFacts(matter: GpMatter): string[] {
  return [
    matter.dateOfLoss && `Date of loss: ${matter.dateOfLoss}`,
    matter.accidentLocation && `Accident location: ${matter.accidentLocation}`,
    matter.insurerCompany && `Insurer: ${matter.insurerCompany}`,
    matter.claimNumber && `Claim #: ${matter.claimNumber}`,
    matter.adjusterName && `Adjuster: ${matter.adjusterName}`,
    matter.injuryTrack && `Injury track: ${matter.injuryTrack}`,
    `Status: ${GP_STATUS_LABELS[matter.status] ?? matter.status}`
  ].filter((line): line is string => Boolean(line))
}

// Feature 072: a persona can be on a file as more than its client. The
// adjuster (matter.adjusterEmail) and anyone on the People tab (contact
// records) see the file too, framed by the role they play on it.
export interface PersonaOnMatter {
  matter: GpMatter
  role: string
}

function normalize(email: string): string {
  return email.trim().toLowerCase()
}

export function mattersForPersona(db: MailDb, persona: Pick<Persona, 'id' | 'email'>): PersonaOnMatter[] {
  const email = normalize(persona.email)
  const contacts = email
    ? db.listGpRecords().filter((record) => record.kind === 'contact' && normalize(String(record.data.email ?? '')) === email)
    : []
  const result: PersonaOnMatter[] = []
  for (const matter of db.listGpMatters()) {
    if (matter.clientPersonaId === persona.id) {
      result.push({ matter, role: 'Client' })
    } else if (email && normalize(matter.adjusterEmail) === email) {
      result.push({ matter, role: 'Adjuster' })
    } else {
      const contact = contacts.find((record) => record.matterId === matter.id)
      if (contact) result.push({ matter, role: String(contact.data.role || 'Other') })
    }
  }
  return result
}

// What an accident-benefits correspondent in each role realistically
// writes about, so generated mail creates the work the File tracker is for
// (a denial to diary, a s. 33 request to answer, a plan to chase).
const ROLE_GUIDANCE: Record<string, string> = {
  Adjuster:
    "You are the auto insurer's adjuster on these Ontario statutory accident benefits (SABS, O. Reg. 34/10) claims; the trainee works at the injured person's law firm. Write as an adjuster really does, about one concrete step on one file, and put the claim number and the client's name in the subject. Typical reasons to write: a decision on a treatment and assessment plan (OCF-18), approving, partly approving or denying it with reasons (often relying on a s. 44 insurer examination); a request for information or documents under s. 33 (for example an updated OCF-3 disability certificate, employment or income records, clinical notes) with a deadline; notice of a s. 44 insurer examination with date, time and assessor; a request for an examination under oath; an explanation of benefits; an income replacement benefit calculation. A denial must name the benefit or plan denied, give reasons, and say the applicant may dispute it at the Licence Appeal Tribunal within two years. Use dates relative to today's date and stay consistent with where the file stands.",
  Clinic:
    "You are a treatment provider (clinic) treating this firm's client on an accident benefits file. Write about one concrete thing: a treatment and assessment plan (OCF-18) you submitted and its status, an invoice (OCF-21) the insurer has not paid, the client's attendance or progress, or a request for the claim number or adjuster contact. Mention the client's name and plan number where you have one.",
  Employer:
    "You are the client's employer. Write about one concrete thing the law firm needs for the accident benefits claim: the employer's confirmation form (OCF-2), pay stubs or a record of employment, the client's return-to-work or modified duties.",
  Expert:
    "You are an expert or assessor retained on this accident benefits file. Write about one concrete step: scheduling an assessment, a report that is ready or delayed, records you need, or your invoice."
}
const OTHER_GUIDANCE =
  'You are involved in this accident benefits file in the role shown. Write about one concrete step on the file that fits that role.'

const RECORD_KIND_LABELS: Partial<Record<GpRecordKind, string>> = {
  benefit: 'Benefit',
  form: 'Form',
  plan: 'Treatment plan',
  denial: 'Denial',
  insurerEvent: 'Insurer step',
  latStep: 'LAT step'
}

// One line per tracker entry ("Treatment plan: Clinic: Spine Rehab; Plan
// #: 4471; Status: Pending"), so a correspondent's mail matches the file
// rather than inventing a second set of facts.
function fileStatusLines(records: GpRecord[]): string[] {
  const lines: string[] = []
  for (const record of records) {
    const label = RECORD_KIND_LABELS[record.kind]
    if (!label) continue
    const parts = GP_RECORD_FIELDS[record.kind]
      .filter((field) => field.type !== 'document')
      .map((field) => {
        const value = record.data[field.key]
        if (field.type === 'checkbox') return value === true ? field.label : ''
        return value === undefined || value === '' ? '' : `${field.label}: ${value}`
      })
      .filter(Boolean)
    if (parts.length > 0) lines.push(`- ${label}: ${parts.join('; ')}`)
  }
  return lines
}

/**
 * Assembles every File tracker matter this persona is on (as the linked
 * client, the adjuster, or a contact) into a prompt section: the persona's
 * role, key file facts, the tracker entries, the file summary note, and the
 * matter's documents, plus guidance on what someone in that role writes
 * about. Always re-reads from the db, no caching, so an edit is reflected
 * in the very next call. Returns null when the persona is on no matter, so
 * callers can omit the section entirely.
 */
export function buildMatterContextPrompt(db: MailDb, persona: Pick<Persona, 'id' | 'email'>): string | null {
  const onMatters = mattersForPersona(db, persona)
  if (onMatters.length === 0) return null

  const sections = onMatters.map(({ matter, role }) => {
    const header = `File ${matter.matterNumber} — "${matter.clientName}"`
    const lines = [role === 'Client' ? `${header}:` : `${header} (your role on this file: ${role}):`, ...matterFacts(matter)]
    const status = fileStatusLines(db.listGpRecords(matter.id))
    if (status.length > 0) lines.push('Where the file stands:', ...status)
    if (matter.summary) lines.push(`File summary: ${truncate(matter.summary)}`)
    const documents = db.listGpDocuments(matter.id)
    if (documents.length === 0) {
      lines.push('No documents on this file yet.')
    } else {
      lines.push(
        'Documents:',
        documents
          .map((document) =>
            document.content ? `- ${document.name}:\n${truncate(document.content)}` : `- ${document.name}`
          )
          .join('\n\n')
      )
    }
    return lines.join('\n')
  })

  const roles = Array.from(new Set(onMatters.map(({ role }) => role))).filter((role) => role !== 'Client')
  const guidance = roles.map((role) => ROLE_GUIDANCE[role] ?? OTHER_GUIDANCE)

  return [
    `File tracker case file contents for this persona (reference specifics from here when relevant):\n\n${sections.join('\n\n')}`,
    ...guidance
  ].join('\n\n')
}
