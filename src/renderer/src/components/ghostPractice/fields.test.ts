import { describe, expect, it } from 'vitest'
import { DEFAULT_GP_ADMIN, GP_RECORD_FIELDS } from '../../../../shared/ghostPractice'
import { applyDraftChange, initialDraft, type GpContext } from './fields'

const CTX: GpContext = { admin: DEFAULT_GP_ADMIN, today: '2026-03-02', currentUser: 'Me', personas: [] }

describe('default dates in record forms (073)', () => {
  it('an OCF-1 gets its due date once its status is Received, and follows the status date', () => {
    const fields = GP_RECORD_FIELDS.form
    let draft = initialDraft(fields, CTX)
    expect(draft.dueDate).toBe('')

    draft = applyDraftChange(fields, draft, 'status', 'Received', CTX)
    expect(draft.dueDate).toBe('2026-04-01')

    draft = applyDraftChange(fields, draft, 'date', '2026-03-10', CTX)
    expect(draft.dueDate).toBe('2026-04-09')

    // Back to another status: the default goes away again.
    draft = applyDraftChange(fields, draft, 'status', 'Submitted', CTX)
    expect(draft.dueDate).toBe('')
  })

  it('leaves a date the user typed alone', () => {
    const fields = GP_RECORD_FIELDS.plan
    let draft = applyDraftChange(fields, initialDraft(fields, CTX), 'dateSubmitted', '2026-03-02', CTX)
    expect(draft.responseDue).toBe('2026-03-16')
    draft = applyDraftChange(fields, draft, 'responseDue', '2026-03-20', CTX)
    draft = applyDraftChange(fields, draft, 'dateSubmitted', '2026-03-05', CTX)
    expect(draft.responseDue).toBe('2026-03-20')
  })

  it('a s. 33 request defaults its response date to 10 business days after it was received', () => {
    const fields = GP_RECORD_FIELDS.insurerEvent
    let draft = initialDraft(fields, CTX)
    expect(draft.type).toBe('s. 33 request')
    draft = applyDraftChange(fields, draft, 'received', '2026-03-06', CTX)
    expect(draft.date).toBe('2026-03-20')
    // A s. 44 exam date is the exam itself: switching type drops the default.
    draft = applyDraftChange(fields, draft, 'type', 's. 44 exam', CTX)
    expect(draft.date).toBe('')
  })

  it('the denial limitation date still defaults to two years', () => {
    const fields = GP_RECORD_FIELDS.denial
    expect(initialDraft(fields, CTX).limitationDate).toBe('2028-03-02')
  })
})
