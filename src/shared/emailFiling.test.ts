import { describe, expect, it } from 'vitest'
import type { MailMessage, Persona } from './data-types'
import { BLANK_GP_MATTER_FIELDS, type GpMatter, type GpRecord } from './ghostPractice'
import { emailDocument, otherParties, suggestFiling } from './emailFiling'

const TRAINEE = 'me@firm.example'

function message(overrides: Partial<MailMessage> = {}): MailMessage {
  return {
    id: 'msg-1',
    folderId: 'inbox',
    previousFolderId: null,
    subject: 'Your OCF-18',
    body: 'Please see the attached denial.',
    fromName: 'Ann Adjuster',
    fromEmail: 'ann@insurer.example',
    toName: 'Me',
    toEmail: TRAINEE,
    cc: [],
    timestamp: new Date('2026-03-04T10:00:00').getTime(),
    isRead: true,
    isFlagged: false,
    categories: [],
    attachments: [],
    ...overrides
  }
}

function matter(id: string, overrides: Partial<GpMatter> = {}): GpMatter {
  return { ...BLANK_GP_MATTER_FIELDS, id, matterNumber: `AB-2026-000${id}`, createdAt: 0, clientName: `Client ${id}`, ...overrides }
}

function contact(matterId: string, email: string, role: string): GpRecord {
  return { id: `c-${matterId}-${email}`, matterId, kind: 'contact', createdAt: 0, updatedAt: null, data: { name: 'Contact', email, role } }
}

const PERSONA: Persona = {
  id: 'p1',
  displayName: 'Jane Client',
  email: 'jane@client.example',
  role: 'Client',
  bio: '',
  writingStyleNotes: '',
  extraPrompt: '',
  isClient: true,
  reportsTo: ''
}

describe('otherParties', () => {
  it('leaves the trainee out and lists the sender first for incoming mail', () => {
    const parties = otherParties(message({ cc: [{ name: 'Clinic', email: 'clinic@example.com' }] }), TRAINEE)
    expect(parties.map((party) => party.email)).toEqual(['ann@insurer.example', 'clinic@example.com'])
  })

  it('gives the recipients for mail the trainee sent, ignoring case and duplicates', () => {
    const sent = message({ fromName: 'Me', fromEmail: 'ME@firm.example', toName: 'Ann', toEmail: 'ann@insurer.example', cc: [{ name: 'Ann', email: 'Ann@Insurer.example' }] })
    expect(otherParties(sent, TRAINEE).map((party) => party.email)).toEqual(['ann@insurer.example'])
  })
})

describe('suggestFiling', () => {
  it('matches the adjuster email on a matter and suggests the insurer folder', () => {
    const matters = [matter('1'), matter('2', { adjusterEmail: 'ANN@insurer.example' })]
    expect(suggestFiling(message(), matters, [], [], TRAINEE)).toEqual({
      matterId: '2',
      folderName: '02.02 Insurer / adjuster',
      who: 'Ann Adjuster'
    })
  })

  it('matches the client by the matter email or the linked persona', () => {
    const fromClient = message({ fromName: 'Jane', fromEmail: 'jane@client.example' })
    expect(suggestFiling(fromClient, [matter('1', { clientPersonaId: 'p1' })], [], [PERSONA], TRAINEE)).toMatchObject({
      matterId: '1',
      folderName: '02.01 Client'
    })
    expect(suggestFiling(fromClient, [matter('1', { clientEmail: 'jane@client.example' })], [], [], TRAINEE)).toMatchObject({
      matterId: '1',
      folderName: '02.01 Client'
    })
  })

  it('uses a contact record and its role, with unknown roles going to Other', () => {
    const matters = [matter('1')]
    expect(suggestFiling(message(), matters, [contact('1', 'ann@insurer.example', 'Clinic')], [], TRAINEE).folderName).toBe(
      '02.03 Clinics and treaters'
    )
    expect(suggestFiling(message(), matters, [contact('1', 'ann@insurer.example', 'Expert')], [], TRAINEE).folderName).toBe(
      '02.05 Other'
    )
  })

  it('prefers an open matter over a closed one with the same adjuster', () => {
    const matters = [matter('1', { status: 'closed', adjusterEmail: 'ann@insurer.example' }), matter('2', { adjusterEmail: 'ann@insurer.example' })]
    expect(suggestFiling(message(), matters, [], [], TRAINEE).matterId).toBe('2')
  })

  it('falls back to a claim or matter number in the subject or body', () => {
    const matters = [matter('1', { claimNumber: 'CLM-778' }), matter('2')]
    expect(suggestFiling(message({ subject: 'Re: claim clm-778' }), matters, [], [], TRAINEE)).toEqual({
      matterId: '1',
      folderName: '02 Correspondence',
      who: 'Ann Adjuster'
    })
    expect(suggestFiling(message({ body: 'Our file AB-2026-0002' }), matters, [], [], TRAINEE).matterId).toBe('2')
  })

  it('suggests no matter when nothing matches', () => {
    expect(suggestFiling(message(), [matter('1')], [], [], TRAINEE).matterId).toBeNull()
  })
})

describe('emailDocument', () => {
  it('names the document by date and subject and keeps the header and body', () => {
    const doc = emailDocument(
      message({ cc: [{ name: 'Clinic', email: 'clinic@example.com' }], attachments: [{ filename: 'denial.pdf' }] })
    )
    expect(doc.name).toBe('2026-03-04 Email - Your OCF-18')
    expect(doc.content).toContain('**From:** Ann Adjuster <ann@insurer.example>')
    expect(doc.content).toContain('**Cc:** Clinic <clinic@example.com>')
    expect(doc.content).toContain('**Attachments:** denial.pdf')
    expect(doc.content.endsWith('Please see the attached denial.')).toBe(true)
  })

  it('handles a message with no subject', () => {
    expect(emailDocument(message({ subject: '  ' })).name).toBe('2026-03-04 Email - (no subject)')
  })
})
