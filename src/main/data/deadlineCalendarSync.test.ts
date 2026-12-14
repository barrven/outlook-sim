import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MailDb } from './db'
import { DEADLINE_REMINDER_MINUTES, dateStringToLocalMidnight, syncDeadlinesToCalendar } from './deadlineCalendarSync'

const NOW = new Date(2026, 5, 10, 9, 0).getTime() // 2026-06-10, 9 AM local

describe('syncDeadlinesToCalendar (071)', () => {
  let baseDir: string
  let db: MailDb

  beforeEach(() => {
    baseDir = mkdtempSync(join(tmpdir(), 'outlook-sim-sync-'))
    db = new MailDb(baseDir)
  })

  afterEach(() => {
    db.close()
    rmSync(baseDir, { recursive: true, force: true })
  })

  function matter(clientName = 'Rivera, Ana') {
    return db.createGpMatter({ clientName, createdAt: NOW })
  }

  it('mirrors each diary deadline as an all-day calendar deadline with a one-day reminder', () => {
    const file = matter()
    db.createGpRecord({ matterId: file.id, kind: 'task', data: { text: 'Chase OCF-3', dueDate: '2026-06-20', done: false }, createdAt: NOW })
    db.createGpRecord({ matterId: file.id, kind: 'denial', data: { dateReceived: '2026-06-01', denied: 'IRB', limitationDate: '2028-06-01' }, createdAt: NOW })
    db.createGpRecord({ matterId: file.id, kind: 'time', data: { date: '2026-06-01', hours: 1 }, createdAt: NOW })

    expect(syncDeadlinesToCalendar(db, NOW)).toBe(true)

    const items = db.listCalendarItems()
    expect(items.map((item) => item.title)).toEqual([
      `Task: Chase OCF-3 (${file.matterNumber} Rivera, Ana)`,
      `LAT limitation: IRB (${file.matterNumber} Rivera, Ana)`
    ])
    expect(items[0]).toMatchObject({
      startTime: dateStringToLocalMidnight('2026-06-20'),
      allDay: true,
      endTime: null,
      itemType: 'deadline',
      reminderMinutesBefore: DEADLINE_REMINDER_MINUTES,
      remindersFired: []
    })
    expect(items[0].description).toContain(file.matterNumber)
  })

  it('is idempotent: a second run with nothing changed reports no change', () => {
    const file = matter()
    db.createGpRecord({ matterId: file.id, kind: 'latStep', data: { step: 'Hearing', date: '2026-09-01' }, createdAt: NOW })
    syncDeadlinesToCalendar(db, NOW)
    expect(syncDeadlinesToCalendar(db, NOW)).toBe(false)
    expect(db.listCalendarItems()).toHaveLength(1)
  })

  it('moves the item when the date changes on the file and resets its reminder', () => {
    const file = matter()
    const task = db.createGpRecord({ matterId: file.id, kind: 'task', data: { text: 'Call adjuster', dueDate: '2026-06-01' }, createdAt: NOW })
    syncDeadlinesToCalendar(db, NOW)
    expect(db.listCalendarItems()[0].remindersFired).toEqual([dateStringToLocalMidnight('2026-06-01')])

    db.updateGpRecord(task.id, { dueDate: '2026-06-15' }, NOW)
    expect(syncDeadlinesToCalendar(db, NOW)).toBe(true)

    const [item] = db.listCalendarItems()
    expect(item.startTime).toBe(dateStringToLocalMidnight('2026-06-15'))
    expect(item.remindersFired).toEqual([])
  })

  it('marks reminders of already-past days as fired, but not today', () => {
    const file = matter()
    db.createGpRecord({ matterId: file.id, kind: 'task', data: { text: 'Past', dueDate: '2026-06-09' }, createdAt: NOW })
    db.createGpRecord({ matterId: file.id, kind: 'task', data: { text: 'Today', dueDate: '2026-06-10' }, createdAt: NOW })
    syncDeadlinesToCalendar(db, NOW)
    const byTitle = Object.fromEntries(db.listCalendarItems().map((item) => [item.title.split(' (')[0], item]))
    expect(byTitle['Task: Past'].remindersFired).toHaveLength(1)
    expect(byTitle['Task: Today'].remindersFired).toEqual([])
  })

  it('removes the item when the deadline is done, deleted, or its file is closed or deleted', () => {
    const file = matter()
    const other = matter('Doe, John')
    const task = db.createGpRecord({ matterId: file.id, kind: 'task', data: { text: 'A', dueDate: '2026-07-01' }, createdAt: NOW })
    const event = db.createGpRecord({ matterId: file.id, kind: 'insurerEvent', data: { type: 'EUO', date: '2026-07-02' }, createdAt: NOW })
    const step = db.createGpRecord({ matterId: file.id, kind: 'latStep', data: { step: 'Motion', date: '2026-07-03' }, createdAt: NOW })
    db.createGpRecord({ matterId: other.id, kind: 'task', data: { text: 'B', dueDate: '2026-07-04' }, createdAt: NOW })
    syncDeadlinesToCalendar(db, NOW)
    expect(db.listCalendarItems()).toHaveLength(4)

    db.updateGpRecord(task.id, { done: true }, NOW)
    db.updateGpRecord(event.id, { completed: true }, NOW)
    db.deleteGpRecord(step.id)
    syncDeadlinesToCalendar(db, NOW)
    expect(db.listCalendarItems().map((item) => item.title)).toEqual([`Task: B (${other.matterNumber} Doe, John)`])

    db.updateGpMatter(other.id, { status: 'closed' })
    syncDeadlinesToCalendar(db, NOW)
    expect(db.listCalendarItems()).toEqual([])
    expect(db.listGpCalendarLinks()).toEqual([])
  })

  it('leaves the trainee\'s own calendar items alone and puts back a mirrored one deleted on the calendar', () => {
    const own = db.createCalendarItem({ title: 'Lunch', description: '', startTime: NOW, endTime: null, allDay: false, reminderMinutesBefore: null, recurrenceRule: null, itemType: 'event' })
    const file = matter()
    db.createGpRecord({ matterId: file.id, kind: 'task', data: { text: 'A', dueDate: '2026-07-01' }, createdAt: NOW })
    syncDeadlinesToCalendar(db, NOW)
    const mirrored = db.listCalendarItems().find((item) => item.id !== own.id)!

    db.deleteCalendarItem(mirrored.id)
    expect(syncDeadlinesToCalendar(db, NOW)).toBe(true)
    expect(db.listCalendarItems()).toHaveLength(2)
    expect(db.getCalendarItem(own.id)).toMatchObject({ title: 'Lunch' })
  })

  it('does not count mirrored deadlines as the trainee\'s calendar data, and a reset clears the links', () => {
    const file = matter()
    db.createGpRecord({ matterId: file.id, kind: 'task', data: { text: 'A', dueDate: '2026-07-01' }, createdAt: NOW })
    syncDeadlinesToCalendar(db, NOW)
    expect(db.hasMailboxOrCalendarData()).toBe(false)

    db.resetMailboxAndCalendar()
    expect(db.listGpCalendarLinks()).toEqual([])
    syncDeadlinesToCalendar(db, NOW)
    expect(db.listCalendarItems()).toHaveLength(1)
  })
})
