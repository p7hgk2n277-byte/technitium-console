import { describe, expect, it } from 'vitest'
import { endOfMinute, toIso } from './dates'

/*
The To that Query sends (v15.7's logs.js, upstream develop 5ed3d474): upstream adds
59 s to the field's minute, "to allow selecting all entries for the minute".
*/
describe('endOfMinute', () => {
  it('a minute, as upstream\'s field always holds, asks up to its 59th second: moment(end).add(59, "s")', () => {
    expect(endOfMinute('2026-11-20T14:30')).toBe('2026-11-20T14:30:59')
    // The same instant upstream sends, in any zone.
    expect(toIso(endOfMinute('2026-11-20T14:30'), 'UTC')).toBe('2026-11-20T14:30:59.000Z')
    expect(toIso(endOfMinute('2026-11-20T14:30'), 'Asia/Kolkata')).toBe('2026-11-20T09:00:59.000Z')
    expect(toIso(endOfMinute('2026-11-20T23:59'), 'UTC')).toBe('2026-11-20T23:59:59.000Z')
  })

  it('a value with seconds stays inside its minute: the Dashboard\'s jump keeps its last second', () => {
    // A jump's span ends at the last second of its bucket (`spanFilters`).
    expect(endOfMinute('2026-10-15T21:04:59')).toBe('2026-10-15T21:04:59')
    // A quick range's "now", and the ":00" a field may write.
    expect(endOfMinute('2026-11-20T12:30:15')).toBe('2026-11-20T12:30:59')
    expect(endOfMinute('2026-11-20T12:30:00')).toBe('2026-11-20T12:30:59')
    expect(endOfMinute('2026-11-20T12:30:15.000')).toBe('2026-11-20T12:30:59')
  })

  it('an empty To stays empty, and what is not a date is left for toIso to drop', () => {
    expect(endOfMinute('')).toBe('')
    expect(toIso(endOfMinute(''))).toBe('')
    expect(endOfMinute('soon')).toBe('soon')
  })
})
