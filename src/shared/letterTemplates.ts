import type { GpAdmin, GpMatter } from './ghostPractice'

// Letter templates (File tracker spec LATER-02): a few everyday accident-
// benefits letters, filled from the matter, saved to the file and
// optionally attached to a new email. Plain Markdown with {{placeholders}};
// a value the file doesn't have yet shows as a [bracketed gap] so the
// trainee sees what to fill in rather than a silently blank line.

// What the main process needs to turn a letter into an email draft with
// the letter attached as an HTML file.
export interface LetterEmailDraftInput {
  filename: string
  markdown: string
  toName: string
  toEmail: string
  subject: string
  body: string
}

export type LetterRecipient = 'adjuster' | 'client' | 'clinic'

export interface LetterTemplate {
  id: string
  name: string
  recipient: LetterRecipient
  // Where the saved copy goes, by DEFAULT_GP_FOLDERS name.
  folderName: string
  subject: string
  body: string
}

const SIGN_OFF = `Yours truly,

{{senderName}}
{{senderTitle}}
{{firmName}}`

const INSURER_HEADER = `{{letterhead}}

{{today}}

{{insurerCompany}}
Attention: {{adjusterName}}

**Re: {{clientName}}**
**Claim #: {{claimNumber}} · Policy #: {{policyNumber}} · Date of loss: {{dateOfLoss}}**
**Our file: {{matterNumber}}**`

export const LETTER_TEMPLATES: LetterTemplate[] = [
  {
    id: 'notice-of-representation',
    name: 'Notice of representation',
    recipient: 'adjuster',
    folderName: '02.02 Insurer / adjuster',
    subject: 'Notice of representation: {{clientName}}, claim {{claimNumber}}',
    body: `${INSURER_HEADER}

Please be advised that we have been retained by {{clientName}} with respect to the accident benefits claim arising from the motor vehicle accident of {{dateOfLoss}}.

Please direct all further communication about this claim to our office, and do not contact our client directly. We ask that you send us a copy of your complete accident benefits file, including all applications, OCF forms, explanations of benefits, insurer examination reports and payment records.

${SIGN_OFF}`
  },
  {
    id: 's33-response',
    name: 'Response to s. 33 request',
    recipient: 'adjuster',
    folderName: '02.02 Insurer / adjuster',
    subject: 'Response to s. 33 request: {{clientName}}, claim {{claimNumber}}',
    body: `${INSURER_HEADER}

We write in response to your request under section 33 of the Statutory Accident Benefits Schedule. Enclosed please find:

- [list each document provided]

[Note any item that is not in our possession, and when or from whom it has been requested.]

${SIGN_OFF}`
  },
  {
    id: 'dispute-denial',
    name: 'Dispute of denial',
    recipient: 'adjuster',
    folderName: '02.02 Insurer / adjuster',
    subject: 'Dispute of denial: {{clientName}}, claim {{claimNumber}}',
    body: `${INSURER_HEADER}

We are in receipt of your denial dated [date of denial] regarding [benefit or treatment plan denied].

Our client disputes this determination. [Brief reasons, with reference to the supporting medical documentation.] We ask that you reconsider your position and advise us of your decision.

Please note that our client reserves the right to apply to the Licence Appeal Tribunal to resolve this dispute.

${SIGN_OFF}`
  },
  {
    id: 'clinic-records-request',
    name: 'Request for clinical records',
    recipient: 'clinic',
    folderName: '02.03 Clinics and treaters',
    subject: 'Records request: {{clientName}}',
    body: `{{letterhead}}

{{today}}

{{recipientName}}

**Re: {{clientName}}, date of birth {{clientDob}}**
**Our file: {{matterNumber}}**

We represent the above-named patient regarding injuries sustained in a motor vehicle accident on {{dateOfLoss}}.

Please provide a complete copy of your clinical notes and records, including intake assessments, treatment and assessment plans (OCF-18), invoices (OCF-21) and any reports, from {{dateOfLoss}} to date. A signed authorization is enclosed. Please forward your account for the cost of producing these records.

${SIGN_OFF}`
  },
  {
    id: 'client-update',
    name: 'Client status update',
    recipient: 'client',
    folderName: '02.01 Client',
    subject: 'Update on your accident benefits claim',
    body: `{{letterhead}}

{{today}}

{{clientName}}
{{clientAddress}}

**Re: Your accident benefits claim, claim #{{claimNumber}}**

Dear {{clientName}},

We are writing to update you on your accident benefits claim with {{insurerCompany}}.

[Summary of recent developments: treatment plans approved or denied, insurer examinations scheduled, documents still needed from you.]

Please contact our office if you have any questions or if anything about your treatment, work or health changes.

${SIGN_OFF}`
  }
]

export interface LetterContext {
  matter: GpMatter
  admin: GpAdmin
  senderName: string
  senderTitle: string
  today: string
  recipientName: string
}

export function letterValues(context: LetterContext): Record<string, string> {
  const { matter, admin } = context
  return {
    letterhead: admin.letterhead || admin.firmName,
    firmName: admin.firmName,
    today: context.today,
    senderName: context.senderName,
    senderTitle: context.senderTitle,
    recipientName: context.recipientName,
    matterNumber: matter.matterNumber,
    clientName: matter.clientName,
    clientDob: matter.clientDob,
    clientAddress: matter.clientAddress,
    dateOfLoss: matter.dateOfLoss,
    insurerCompany: matter.insurerCompany,
    adjusterName: matter.adjusterName,
    claimNumber: matter.claimNumber,
    policyNumber: matter.policyNumber
  }
}

// Readable names for a gap, e.g. {{claimNumber}} → [claim number].
function gapLabel(key: string): string {
  return `[${key.replace(/([A-Z])/g, ' $1').toLowerCase().replace('dob', 'date of birth')}]`
}

export function fillTemplate(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const value = values[key]?.trim()
    return value ? value : gapLabel(key)
  })
}
