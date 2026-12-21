/*
Settings > Cache: the suffixes upstream writes after its TTL fields.

v15.7 (upstream develop adadf744) gave Cache Failure TTL a range of 1-300 and wrote
it in the suffix. The range is the server's to enforce: upstream does not check it
before saving, and neither does the console.
*/
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Cache } from './Cache'
import { buildBody, enabled, formFromSettings } from '../model'
import { SETTINGS } from '../settings.fixture'

const form = () => formFromSettings(SETTINGS)

/** The suffix drawn right after a field. */
function suffixOf(label: string): string {
  return screen.getByLabelText(label).nextElementSibling?.textContent ?? ''
}

describe('Settings > Cache', () => {
  it('Cache Failure TTL says its valid range, word for word as upstream (index.html in v15.7)', () => {
    const f = form()
    render(<Cache f={f} set={() => {}} en={enabled(f)} />)
    expect(suffixOf('Cache Failure TTL')).toBe('seconds (valid range 1-300; recommended 10)')
    // The other TTLs keep theirs: v15.7 changed only this one.
    expect(suffixOf('Cache Minimum TTL')).toBe('seconds (recommended 10)')
    expect(suffixOf('Cache Negative TTL')).toBe('seconds (recommended 300/5m)')
  })

  it('a Cache Failure TTL out of that range is sent as typed: the server is the one that refuses it', () => {
    for (const ttl of ['0', '600']) {
      const r = buildBody({ ...form(), cacheFailureRecordTtl: ttl })
      expect(r.error).toBeUndefined()
      expect(r.body?.cacheFailureRecordTtl).toBe(ttl)
    }
  })
})
