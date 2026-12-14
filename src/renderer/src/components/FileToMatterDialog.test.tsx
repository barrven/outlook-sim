// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FileToMatterDialog from './FileToMatterDialog'
import type { MailMessage } from '../../../shared/data-types'
import { BLANK_GP_MATTER_FIELDS, type GpFolder, type GpMatter } from '../../../shared/ghostPractice'

const MESSAGE: MailMessage = {
  id: 'msg-1',
  folderId: 'inbox',
  previousFolderId: null,
  subject: 'OCF-18 denied',
  body: 'See attached.',
  fromName: 'Ann Adjuster',
  fromEmail: 'ann@insurer.example',
  toName: 'Me',
  toEmail: 'me@firm.example',
  cc: [],
  timestamp: new Date('2026-03-04T10:00:00').getTime(),
  isRead: true,
  isFlagged: false,
  categories: [],
  attachments: [{ filename: 'denial.html', path: '/tmp/denial.html', extractedText: '# Denied' }, { filename: 'mock.txt' }]
}

function matter(id: string, overrides: Partial<GpMatter> = {}): GpMatter {
  return { ...BLANK_GP_MATTER_FIELDS, id, matterNumber: `AB-2026-000${id}`, createdAt: 0, clientName: `Client ${id}`, ...overrides }
}

const FOLDERS: GpFolder[] = [
  { id: 'f-corr', matterId: '2', name: '02 Correspondence', parentId: null },
  { id: 'f-ins', matterId: '2', name: '02.02 Insurer / adjuster', parentId: 'f-corr' },
  { id: 'f-lat', matterId: '2', name: '08 LAT', parentId: null }
]

function setUp(matters: GpMatter[]): void {
  vi.mocked(window.api.gp.matters.list).mockResolvedValue(matters)
  vi.mocked(window.api.gp.folders.list).mockResolvedValue(FOLDERS)
  vi.mocked(window.api.gp.documents.create).mockImplementation(async (doc) => ({ id: `doc-${doc.name}`, ...doc }) as never)
  vi.mocked(window.api.data.identity.get).mockResolvedValue({ displayName: 'Me', jobTitle: '', fromEmail: 'me@firm.example', reportsTo: '', department: '' })
}

describe('FileToMatterDialog', () => {
  it('preselects the matter whose adjuster sent the email', async () => {
    setUp([matter('1'), matter('2', { adjusterEmail: 'ann@insurer.example' })])
    render(<FileToMatterDialog messages={[MESSAGE]} onClose={vi.fn()} />)

    const fileSelect = await screen.findByRole('combobox', { name: 'File' })
    await waitFor(() => expect(fileSelect).toHaveValue('2'))
  })

  it('files the email, its real attachment and a log entry into the sender folder, then tags it Filed', async () => {
    setUp([matter('2', { adjusterEmail: 'ann@insurer.example' })])
    const onClose = vi.fn()
    render(<FileToMatterDialog messages={[MESSAGE]} onClose={onClose} />)
    await screen.findByRole('combobox', { name: 'File' })
    await waitFor(() => expect(window.api.gp.folders.list).toHaveBeenCalledWith('2'))

    await userEvent.click(screen.getByRole('button', { name: 'File' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const created = vi.mocked(window.api.gp.documents.create).mock.calls.map(([doc]) => doc)
    expect(created).toHaveLength(2)
    expect(created[0]).toMatchObject({ matterId: '2', folderId: 'f-ins', name: '2026-03-04 Email - OCF-18 denied' })
    expect(created[1]).toMatchObject({ matterId: '2', folderId: 'f-ins', name: 'denial.html', path: '/tmp/denial.html', content: '# Denied' })
    expect(window.api.gp.records.create).toHaveBeenCalledWith({
      matterId: '2',
      kind: 'log',
      data: { date: '2026-03-04', type: 'Email', who: 'Ann Adjuster', summary: 'OCF-18 denied', documentId: 'doc-2026-03-04 Email - OCF-18 denied' }
    })
    expect(window.api.data.messages.update).toHaveBeenCalledWith('msg-1', { categories: ['Filed'] })
  })

  it('respects a chosen folder and the unticked attachment and log options', async () => {
    setUp([matter('2')])
    const onClose = vi.fn()
    render(<FileToMatterDialog messages={[MESSAGE]} onClose={onClose} />)
    await screen.findByRole('option', { name: '08 LAT' })

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Folder' }), 'f-lat')
    await userEvent.click(screen.getByRole('checkbox', { name: /Save the attachment too/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /activity log/ }))
    await userEvent.click(screen.getByRole('button', { name: 'File' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(window.api.gp.documents.create).toHaveBeenCalledTimes(1)
    expect(window.api.gp.documents.create).toHaveBeenCalledWith(expect.objectContaining({ folderId: 'f-lat' }))
    expect(window.api.gp.records.create).not.toHaveBeenCalled()
  })

  it('files several emails at once and says when one was filed before', async () => {
    setUp([matter('2')])
    const second = { ...MESSAGE, id: 'msg-2', attachments: [], categories: ['Filed'] }
    const onClose = vi.fn()
    render(<FileToMatterDialog messages={[MESSAGE, second]} onClose={onClose} />)

    expect(await screen.findByRole('heading', { name: 'File 2 emails to matter' })).toBeInTheDocument()
    expect(screen.getByText('Some of these emails have already been filed once.')).toBeInTheDocument()
    await screen.findByRole('option', { name: '08 LAT' })
    await userEvent.click(screen.getByRole('button', { name: 'File' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(window.api.gp.records.create).toHaveBeenCalledTimes(2)
    // No unknown sender: both go to the Correspondence folder.
    expect(vi.mocked(window.api.gp.documents.create).mock.calls.every(([doc]) => doc.folderId === 'f-corr')).toBe(true)
    // The already-filed one isn't tagged twice.
    expect(window.api.data.messages.update).toHaveBeenCalledTimes(1)
  })

  it('offers to create a file when there are none, and files into it', async () => {
    setUp([])
    vi.mocked(window.api.gp.matters.create).mockResolvedValue(matter('2'))
    const onClose = vi.fn()
    render(<FileToMatterDialog messages={[MESSAGE]} onClose={onClose} />)

    await userEvent.type(await screen.findByRole('textbox', { name: 'New file client name' }), 'Jane Smith')
    await userEvent.click(screen.getByRole('button', { name: 'Create file and file' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(window.api.gp.matters.create).toHaveBeenCalledWith({ clientName: 'Jane Smith' })
    expect(window.api.gp.documents.create).toHaveBeenCalledWith(expect.objectContaining({ matterId: '2', folderId: 'f-corr' }))
  })

  it('closes on Cancel and Escape without filing', async () => {
    setUp([matter('2')])
    const onClose = vi.fn()
    render(<FileToMatterDialog messages={[MESSAGE]} onClose={onClose} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(window.api.gp.documents.create).not.toHaveBeenCalled()
  })
})
