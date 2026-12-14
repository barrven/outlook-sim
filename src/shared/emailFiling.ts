import type { MailMessage, Persona } from './data-types'
import { toDateString, type GpMatter, type GpRecord } from './ghostPractice'

// Filing an email to a File tracker matter (spec LATER-03, "Outlook: file
// email to matter in one click"). Pure helpers; the dialog that uses them
// is `FileToMatterDialog.tsx`.

// The category a filed message gets, so the trainee can see in the
// message list which mail is already on a file.
export const FILED_CATEGORY = 'Filed'

// The document folder an email lands in, by who the other party is. Names
// match DEFAULT_GP_FOLDERS; a matter whose folders were renamed falls back
// to its top level (see `resolveFolderId` in the dialog).
export const CORRESPONDENCE_FOLDER = '02 Correspondence'
const FOLDER_BY_ROLE: Record<string, string> = {
  Client: '02.01 Client',
  Adjuster: '02.02 Insurer / adjuster',
  Clinic: '02.03 Clinics and treaters',
  Employer: '02.04 Employer'
}
const OTHER_FOLDER = '02.05 Other'

export interface EmailFilingSuggestion {
  // Null when nothing on any matter matches this email.
  matterId: string | null
  folderName: string
  // Who the email is with, for the activity log's "Who" column.
  who: string
}

function normalize(email: string): string {
  return email.trim().toLowerCase()
}

interface Party {
  name: string
  email: string
}

// Everyone on the email except the trainee. For mail the trainee sent this
// is the recipients; for incoming mail it is the sender (plus any other
// recipients, who come after the sender so the sender wins a tie).
export function otherParties(message: MailMessage, traineeEmail: string): Party[] {
  const me = normalize(traineeEmail)
  const all: Party[] = [
    { name: message.fromName, email: message.fromEmail },
    { name: message.toName, email: message.toEmail },
    ...message.cc.map((recipient) => ({ name: recipient.name, email: recipient.email }))
  ]
  const seen = new Set<string>()
  return all.filter((party) => {
    const email = normalize(party.email)
    if (!email || email === me || seen.has(email)) return false
    seen.add(email)
    return true
  })
}

// Which role a party plays on a matter, or null if they aren't on it.
function roleOnMatter(
  email: string,
  matter: GpMatter,
  contacts: GpRecord[],
  personasById: Map<string, Persona>
): string | null {
  const clientPersona = matter.clientPersonaId ? personasById.get(matter.clientPersonaId) : undefined
  if (normalize(matter.clientEmail) === email || (clientPersona && normalize(clientPersona.email) === email)) {
    return 'Client'
  }
  if (normalize(matter.adjusterEmail) === email) return 'Adjuster'
  const contact = contacts.find(
    (record) => record.matterId === matter.id && normalize(String(record.data.email ?? '')) === email
  )
  return contact ? String(contact.data.role || 'Other') : null
}

// Picks the matter and folder an email most likely belongs to: first by
// matching an address against the client, adjuster and contacts on each
// open matter, then by a claim or matter number appearing in the subject
// or body. Closed matters are only matched when no open one is.
export function suggestFiling(
  message: MailMessage,
  matters: GpMatter[],
  contacts: GpRecord[],
  personas: Persona[],
  traineeEmail: string
): EmailFilingSuggestion {
  const parties = otherParties(message, traineeEmail)
  const firstParty = parties[0]
  const fallbackWho = firstParty ? firstParty.name || firstParty.email : ''
  const personasById = new Map(personas.map((persona) => [persona.id, persona]))
  const ordered = [
    ...matters.filter((matter) => matter.status !== 'closed'),
    ...matters.filter((matter) => matter.status === 'closed')
  ]

  for (const party of parties) {
    const email = normalize(party.email)
    for (const matter of ordered) {
      const role = roleOnMatter(email, matter, contacts, personasById)
      if (role) {
        return {
          matterId: matter.id,
          folderName: FOLDER_BY_ROLE[role] ?? OTHER_FOLDER,
          who: party.name || party.email
        }
      }
    }
  }

  const text = `${message.subject}\n${message.body}`.toLowerCase()
  const byNumber = ordered.find(
    (matter) =>
      (matter.claimNumber.trim() && text.includes(matter.claimNumber.trim().toLowerCase())) ||
      text.includes(matter.matterNumber.toLowerCase())
  )
  return { matterId: byNumber?.id ?? null, folderName: CORRESPONDENCE_FOLDER, who: fallbackWho }
}

function formatParty(name: string, email: string): string {
  if (name && email) return `${name} <${email}>`
  return name || email
}

// The filed copy of an email: a Markdown note with the header block an
// email printout carries, then the body as-is.
export function emailDocument(message: MailMessage): { name: string; content: string } {
  const subject = message.subject.trim() || '(no subject)'
  const lines = [
    `**From:** ${formatParty(message.fromName, message.fromEmail)}  `,
    `**To:** ${formatParty(message.toName, message.toEmail)}  `
  ]
  if (message.cc.length > 0) {
    lines.push(`**Cc:** ${message.cc.map((recipient) => formatParty(recipient.name, recipient.email)).join(', ')}  `)
  }
  lines.push(`**Date:** ${new Date(message.timestamp).toLocaleString()}  `)
  lines.push(`**Subject:** ${subject}  `)
  if (message.attachments.length > 0) {
    lines.push(`**Attachments:** ${message.attachments.map((attachment) => attachment.filename).join(', ')}  `)
  }
  return {
    name: `${toDateString(message.timestamp)} Email - ${subject}`,
    content: `${lines.join('\n')}\n\n---\n\n${message.body}`
  }
}
