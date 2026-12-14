import { matterDeadlines, type GpRecord } from '../../shared/ghostPractice'
import type { MailDb } from './db'

// Feature 071: every File tracker deadline on an open matter (the same list
// the Diary shows: open tasks with a due date, limitation dates not yet
// taken to the LAT, LAT steps, incomplete s. 33 / s. 44 / EUO events) is
// mirrored onto the calendar as an all-day deadline with a reminder, so a
// trainee working in the mail and calendar still sees it coming.
//
// The File tracker record is the source of truth. The sync is global and
// idempotent: it runs after any matter or record change and at startup, and
// brings the calendar in line by creating, updating or deleting the linked
// items. Changing a mirrored item on the calendar is overwritten next time.

// One day before, the longest lead time the calendar UI offers.
export const DEADLINE_REMINDER_MINUTES = 24 * 60

// 'YYYY-MM-DD' → local midnight, the same way the calendar stores an
// all-day date it was given in a date picker.
export function dateStringToLocalMidnight(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime()
}

function startOfDay(ms: number): number {
  const date = new Date(ms)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

// A deadline whose day is already over when it lands on the calendar
// (back-dated, or caught up at first launch) has its reminder marked as
// fired, so syncing an old file doesn't set off a burst of reminders.
// One still to come, even today, keeps its reminder.
function remindersFiredFor(startTime: number, now: number): number[] {
  return startTime < startOfDay(now) ? [startTime] : []
}

interface DesiredItem {
  title: string
  description: string
  startTime: number
}

// Returns true when anything on the calendar changed, so the caller knows
// whether to tell open windows to refresh.
export function syncDeadlinesToCalendar(db: MailDb, now: number): boolean {
  const recordsByMatter = new Map<string, GpRecord[]>()
  for (const record of db.listGpRecords()) {
    const list = recordsByMatter.get(record.matterId) ?? []
    list.push(record)
    recordsByMatter.set(record.matterId, list)
  }

  const desired = new Map<string, DesiredItem>()
  for (const matter of db.listGpMatters()) {
    if (matter.status === 'closed') continue
    for (const deadline of matterDeadlines(recordsByMatter.get(matter.id) ?? [])) {
      const startTime = dateStringToLocalMidnight(deadline.date)
      if (startTime === null) continue
      desired.set(deadline.recordId, {
        title: `${deadline.label} (${matter.matterNumber} ${matter.clientName})`,
        description: `File tracker deadline on ${matter.matterNumber}, ${matter.clientName}. Change it on the file: edits made here are overwritten.`,
        startTime
      })
    }
  }

  let changed = false
  const links = new Map(db.listGpCalendarLinks().map((link) => [link.recordId, link.calendarItemId]))

  for (const [recordId, calendarItemId] of links) {
    if (!desired.has(recordId)) {
      if (db.getCalendarItem(calendarItemId)) {
        db.deleteCalendarItem(calendarItemId)
        changed = true
      }
      db.deleteGpCalendarLink(recordId)
      links.delete(recordId)
    }
  }

  for (const [recordId, item] of desired) {
    const linkedId = links.get(recordId)
    const existing = linkedId ? db.getCalendarItem(linkedId) : null
    if (existing) {
      const dateMoved = existing.startTime !== item.startTime
      if (dateMoved || existing.title !== item.title || existing.description !== item.description || !existing.allDay) {
        db.updateCalendarItem(existing.id, {
          ...item,
          endTime: null,
          allDay: true,
          itemType: 'deadline',
          recurrenceRule: null,
          ...(dateMoved ? { remindersFired: remindersFiredFor(item.startTime, now) } : {})
        })
        changed = true
      }
      continue
    }
    // New, or its calendar item was deleted on the calendar or by a
    // mailbox reset: the deadline still stands, so it goes back on.
    const created = db.createCalendarItem({
      ...item,
      endTime: null,
      allDay: true,
      reminderMinutesBefore: DEADLINE_REMINDER_MINUTES,
      recurrenceRule: null,
      itemType: 'deadline',
      remindersFired: remindersFiredFor(item.startTime, now)
    })
    db.setGpCalendarLink(recordId, created.id)
    changed = true
  }

  return changed
}
