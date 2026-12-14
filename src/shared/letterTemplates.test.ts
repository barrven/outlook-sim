import { describe, expect, it } from 'vitest'
import { BLANK_GP_MATTER_FIELDS, DEFAULT_GP_ADMIN, DEFAULT_GP_FOLDERS, type GpMatter } from './ghostPractice'
import { fillTemplate, letterValues, LETTER_TEMPLATES } from './letterTemplates'

const MATTER: GpMatter = {
  ...BLANK_GP_MATTER_FIELDS,
  id: 'm1',
  matterNumber: 'AB-2026-0001',
  createdAt: 0,
  clientName: 'Ana Rivera',
  insurerCompany: 'Northern Mutual',
  adjusterName: 'Ann Adjuster',
  claimNumber: 'CLM-55812',
  dateOfLoss: '2026-01-05'
}

describe('letter templates (073)', () => {
  it('fills placeholders from the file and marks missing ones as bracketed gaps', () => {
    const values = letterValues({
      matter: MATTER,
      admin: { ...DEFAULT_GP_ADMIN, firmName: 'Smith LLP', letterhead: '' },
      senderName: 'Jordan',
      senderTitle: 'Legal assistant',
      today: '2026-03-01',
      recipientName: ''
    })
    const text = fillTemplate('{{letterhead}} / {{claimNumber}} / {{policyNumber}} / {{clientDob}}', values)
    expect(text).toBe('Smith LLP / CLM-55812 / [policy number] / [client date of birth]')
  })

  it('every template files into a default folder and uses only known placeholders', () => {
    const folderNames = new Set(DEFAULT_GP_FOLDERS.flatMap((folder) => [folder.name, ...(folder.children ?? []).map((child) => child.name)]))
    const known = new Set(
      Object.keys(letterValues({ matter: MATTER, admin: DEFAULT_GP_ADMIN, senderName: '', senderTitle: '', today: '', recipientName: '' }))
    )
    for (const template of LETTER_TEMPLATES) {
      expect(folderNames.has(template.folderName)).toBe(true)
      for (const [, key] of `${template.subject}${template.body}`.matchAll(/\{\{(\w+)\}\}/g)) {
        expect(known.has(key), `${template.id} uses {{${key}}}`).toBe(true)
      }
    }
  })

  it('the notice of representation names the client, claim and date of loss', () => {
    const template = LETTER_TEMPLATES.find((candidate) => candidate.id === 'notice-of-representation')!
    const values = letterValues({ matter: MATTER, admin: DEFAULT_GP_ADMIN, senderName: 'Jordan', senderTitle: '', today: '2026-03-01', recipientName: '' })
    const body = fillTemplate(template.body, values)
    expect(body).toContain('**Re: Ana Rivera**')
    expect(body).toContain('Claim #: CLM-55812')
    expect(body).toContain('accident of 2026-01-05')
    expect(fillTemplate(template.subject, values)).toBe('Notice of representation: Ana Rivera, claim CLM-55812')
  })
})
