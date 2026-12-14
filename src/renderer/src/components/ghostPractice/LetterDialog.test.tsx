// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LetterDialog from './LetterDialog'
import { BLANK_GP_MATTER_FIELDS, DEFAULT_GP_ADMIN, type GpFolder, type GpMatter } from '../../../../shared/ghostPractice'
import type { GpContext } from './fields'

const MATTER: GpMatter = {
  ...BLANK_GP_MATTER_FIELDS,
  id: 'm1',
  matterNumber: 'AB-2026-0001',
  createdAt: 0,
  clientName: 'Ana Rivera',
  adjusterName: 'Ann Adjuster',
  adjusterEmail: 'ann@insurer.example',
  claimNumber: 'CLM-1'
}
const CTX: GpContext = { admin: { ...DEFAULT_GP_ADMIN, firmName: 'Smith LLP' }, today: '2026-03-01', currentUser: 'Jordan', personas: [] }
const FOLDERS: GpFolder[] = [
  { id: 'f-ins', matterId: 'm1', name: '02.02 Insurer / adjuster', parentId: null },
  { id: 'f-clinic', matterId: 'm1', name: '02.03 Clinics and treaters', parentId: null }
]

function setUp(): void {
  vi.mocked(window.api.gp.folders.list).mockResolvedValue(FOLDERS)
  vi.mocked(window.api.gp.records.list).mockResolvedValue([
    { id: 'c1', matterId: 'm1', kind: 'contact', createdAt: 0, updatedAt: null, data: { name: 'Dr. Lee', organization: 'Spine Rehab', role: 'Clinic', email: 'front@spine.example' } }
  ])
}

describe('LetterDialog (073)', () => {
  it('fills the first template for the adjuster and saves it to the insurer folder', async () => {
    setUp()
    const onClose = vi.fn()
    const onSaved = vi.fn()
    render(<LetterDialog matter={MATTER} ctx={CTX} onClose={onClose} onSaved={onSaved} />)

    expect(screen.getByRole('combobox', { name: 'To' })).toHaveDisplayValue('Ann Adjuster <ann@insurer.example>')
    expect((screen.getByRole('textbox', { name: 'Letter text' }) as HTMLTextAreaElement).value).toContain('Claim #: CLM-1')
    // Let the folder list load, so the save can find the insurer folder.
    await waitFor(() => expect(window.api.gp.folders.list).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))

    await userEvent.click(screen.getByRole('button', { name: 'Save to file' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(window.api.gp.documents.create).toHaveBeenCalledWith(
      expect.objectContaining({ matterId: 'm1', folderId: 'f-ins', name: '2026-03-01 Letter - Notice of representation' })
    )
    expect(onSaved).toHaveBeenCalled()
    expect(window.api.gp.letters.createEmailDraft).not.toHaveBeenCalled()
  })

  it('a clinic letter goes to a clinic from the People tab, and Save and email opens a draft with the edited text', async () => {
    setUp()
    render(<LetterDialog matter={MATTER} ctx={CTX} onClose={vi.fn()} onSaved={vi.fn()} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Letter' }), 'clinic-records-request')
    await screen.findByRole('option', { name: 'Spine Rehab <front@spine.example>' })

    const textarea = screen.getByRole('textbox', { name: 'Letter text' })
    expect((textarea as HTMLTextAreaElement).value).toContain('Spine Rehab')
    await userEvent.type(textarea, ' Thank you.')
    await userEvent.click(screen.getByRole('button', { name: 'Save and email' }))

    await waitFor(() => expect(window.api.compose.open).toHaveBeenCalledWith({ draftId: 'draft-1' }))
    const input = vi.mocked(window.api.gp.letters.createEmailDraft).mock.calls[0][0]
    expect(input).toMatchObject({ toName: 'Spine Rehab', toEmail: 'front@spine.example', subject: 'Records request: Ana Rivera' })
    expect(input.markdown.endsWith(' Thank you.')).toBe(true)
    expect(window.api.gp.documents.create).toHaveBeenCalledWith(expect.objectContaining({ folderId: 'f-clinic' }))
  })

  it('explains a missing adjuster and only allows saving to the file', () => {
    setUp()
    render(<LetterDialog matter={{ ...MATTER, adjusterName: '', adjusterEmail: '' }} ctx={CTX} onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.getByText(/No adjuster on this file yet/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save and email' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save to file' })).toBeEnabled()
  })
})
