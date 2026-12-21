/*
The `Queries` legend, and above all its interaction.

Chart.js drew it INSIDE the canvas, and its stock `onClick` switched the series
off. Moving it out to HTML means reimplementing that interaction, so it is exactly
the one that can be lost without anything saying so. Inside the canvas it could
not be checked; outside it can, and that is what this file is about.

It lives in a file APART from `Dashboard.test.tsx`, and not on a whim: `vi.mock`
is whole-module, so doubling `./Chart` there broke "it draws all FOUR charts": the
four canvases became four doubles with the same `data-testid`. A double that makes
the test next door fail is badly placed, not badly written.
*/
import { describe, expect, it, vi, afterEach } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Dashboard } from './Dashboard'
import * as api from '../../api/dashboard'
import { formatLabel } from '../../api/chart-labels'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/*
The double exposes the switched-off series in an attribute. Chart.js needs a real
`<canvas>` and jsdom does not give one, so what is tested here is not the drawing:
it is that **the legend says what to switch off and the chart hears it**.
*/
vi.mock('./Chart', () => ({
  Chart: ({ hidden, type, aria }: { hidden?: ReadonlySet<string>; type: string; aria: string }) => (
    <div
      data-testid={`chart-${type}`}
      data-aria={aria}
      data-hidden={[...(hidden ?? [])].join(',')}
    />
  ),
}))

const dataset = (label: string, data: number[]) => ({ label, data })
const STATS = {
  stats: {
    totalQueries: 15, totalNoError: 5, totalServerFailure: 0, totalNxDomain: 0,
    totalRefused: 0, totalAuthoritative: 0, totalRecursive: 0, totalCached: 0,
    totalBlocked: 0, totalDropped: 0, totalClients: 2,
    zones: 1, cachedEntries: 0, allowedZones: 0, blockedZones: 0,
    allowListZones: 0, blockListZones: 0,
  },
  mainChartData: { labels: ['a', 'b'], datasets: [dataset('Total', [10, 5]), dataset('No Error', [4, 1])] },
  queryResponseChartData: { labels: ['a'], datasets: [dataset('x', [1])] },
  queryTypeChartData: { labels: ['a'], datasets: [dataset('x', [1])] },
  protocolTypeChartData: { labels: ['a'], datasets: [dataset('x', [1])] },
  topClients: [], topDomains: [], topBlockedDomains: [],
}

const renderDashboard = () => {
  vi.spyOn(api, 'getDashboardStats').mockResolvedValue({ kind: 'ok', data: STATS } as never)
  render(<Dashboard token="t" />)
}
const line = () => screen.getByTestId('chart-line')
const seriesButton = (n: RegExp) => screen.getByRole('button', { name: n })

describe('the Queries legend', () => {
  it('draws one entry per series, with its count', async () => {
    renderDashboard()
    expect(await screen.findByRole('button', { name: /^Total/ })).toHaveTextContent('15')
    expect(seriesButton(/^No Error/)).toHaveTextContent('5')
  })

  /* The one that matters: that pressing switches off, and the chart hears it. */
  it('pressing a series switches it off, and the chart receives it', async () => {
    const user = userEvent.setup()
    renderDashboard()
    await user.click(await screen.findByRole('button', { name: /^Total/ }))

    expect(seriesButton(/^Total/)).toHaveAttribute('aria-pressed', 'false')
    expect(line()).toHaveAttribute('data-hidden', 'Total')
  })

  it('and pressing again switches it back on', async () => {
    const user = userEvent.setup()
    renderDashboard()
    await user.click(await screen.findByRole('button', { name: /^Total/ }))
    await user.click(seriesButton(/^Total/))

    expect(seriesButton(/^Total/)).toHaveAttribute('aria-pressed', 'true')
    expect(line()).toHaveAttribute('data-hidden', '')
  })

  /* Independent: switching one off cannot switch the others off. */
  it('switching one off leaves the others on', async () => {
    const user = userEvent.setup()
    renderDashboard()
    await user.click(await screen.findByRole('button', { name: /^Total/ }))

    expect(seriesButton(/^No Error/)).toHaveAttribute('aria-pressed', 'true')
    expect(line()).toHaveAttribute('data-hidden', 'Total')
  })
})

/*
The DOUGHNUT ones, which is where the first attempt left two things behind.

Only `Queries` had the legend; the three doughnuts still carried theirs inside the
canvas, even though the design shows their percentages outside. And what is
switched off there is not a series but a POINT: a doughnut has one dataset and as
many slices as labels, so treating them alike would have switched off the whole
chart on pressing one slice.
*/
describe('the doughnut charts legend', () => {
  const WITH_SLICES = {
    ...STATS,
    queryResponseChartData: { labels: ['A', 'AAAA', 'PTR'], datasets: [dataset('', [60, 30, 10])] },
  }
  const renderSectors = () => {
    vi.spyOn(api, 'getDashboardStats').mockResolvedValue({ kind: 'ok', data: WITH_SLICES } as never)
    render(<Dashboard token="t" />)
  }

  it('they have a legend outside the canvas, with its percentage', async () => {
    renderSectors()
    expect(await screen.findByRole('button', { name: /^A / })).toHaveTextContent('60.00%')
    expect(seriesButton(/^AAAA/)).toHaveTextContent('30.00%')
    expect(seriesButton(/^PTR/)).toHaveTextContent('10.00%')
  })

  it('pressing a slice switches it off without switching off the others', async () => {
    const user = userEvent.setup()
    renderSectors()
    await user.click(await screen.findByRole('button', { name: /^A / }))

    expect(seriesButton(/^A /)).toHaveAttribute('aria-pressed', 'false')
    expect(seriesButton(/^AAAA/)).toHaveAttribute('aria-pressed', 'true')
  })
})

/*
What is switched off is REMEMBERED, in the browser, as the stock console does.

Upstream's `main.js` (PR #221, `loadChartLegendSettings` and
`saveChartLegendSettings`) writes each chart's legend to `localStorage` under
`chart_<Chart.js id>_legend` on every click, and applies it again when the chart
is built and after every `updateChart`. Its charts are built once, in a fixed
order, so the ids are fixed: 0 is Queries and 1 is Query Response Types. Checked
on a stock 15.6.2 on 2026-12-21: a series switched off stayed off after a reload.

The keys and the format are upstream's own, so a browser that used the stock
console finds its choices here, and the other way round.

The doughnut is where a change of period does NOT unmount the chart (`Split`
depends only on `data`), so it is where a reset would show; the line chart
unmounts behind `!loading`, so it is where only storage can carry the state.
*/
describe('what is switched off is remembered', () => {
  const sectors = (labels: string[]) => ({
    ...STATS,
    queryResponseChartData: { labels, datasets: [dataset('', labels.map((_, i) => 10 * (i + 1)))] },
  })

  it('a switched-off slice stays off when new data arrives', async () => {
    const user = userEvent.setup()
    const spy = vi
      .spyOn(api, 'getDashboardStats')
      .mockResolvedValue({ kind: 'ok', data: sectors(['A', 'AAAA']) } as never)
    render(<Dashboard token="t" />)

    await user.click(await screen.findByRole('button', { name: /^A / }))
    /* Changing the period is what brings new data. */
    await user.click(screen.getByRole('button', { name: 'Last Day' }))

    await vi.waitFor(() => expect(spy).toHaveBeenCalledTimes(2))
    expect(seriesButton(/^A /)).toHaveAttribute('aria-pressed', 'false')
    expect(seriesButton(/^AAAA/)).toHaveAttribute('aria-pressed', 'true')
  })

  it('a switched-off series stays off after a reload', async () => {
    const user = userEvent.setup()
    renderDashboard()
    await user.click(await screen.findByRole('button', { name: /^Total/ }))
    cleanup()

    renderDashboard()
    expect(await screen.findByRole('button', { name: /^Total/ })).toHaveAttribute('aria-pressed', 'false')
    expect(line()).toHaveAttribute('data-hidden', 'Total')
    expect(seriesButton(/^No Error/)).toHaveAttribute('aria-pressed', 'true')
  })

  it('it is written where and as the stock console writes it', async () => {
    const user = userEvent.setup()
    renderDashboard()
    await user.click(await screen.findByRole('button', { name: /^Total/ }))

    const saved = JSON.parse(localStorage.getItem('chart_0_legend') ?? '[]')
    expect(saved).toContainEqual({ title: 'Total', hidden: true })
  })

  it('it reads what the stock console left', async () => {
    localStorage.setItem(
      'chart_1_legend',
      JSON.stringify([{ title: 'A', hidden: null }, { title: 'AAAA', hidden: true }]),
    )
    vi.spyOn(api, 'getDashboardStats').mockResolvedValue({ kind: 'ok', data: sectors(['A', 'AAAA']) } as never)
    render(<Dashboard token="t" />)

    expect(await screen.findByRole('button', { name: /^AAAA/ })).toHaveAttribute('aria-pressed', 'false')
    expect(seriesButton(/^A /)).toHaveAttribute('aria-pressed', 'true')
  })

  it('a damaged entry switches nothing off', async () => {
    localStorage.setItem('chart_0_legend', '{not json')
    renderDashboard()
    expect(await screen.findByRole('button', { name: /^Total/ })).toHaveAttribute('aria-pressed', 'true')
  })
})

/*
What these tests do NOT cover, said here.

Inside `Chart`, the effect that applies the visibility depends on `data` so it is
applied again when Chart.js rebuilds the chart. **That is not tested in this
file**: `Chart` is doubled, so its effect never runs. And it cannot be tested in
jsdom, which does not give a `<canvas>` with a 2D context.

It is written down rather than simulated: a test that doubles the very piece it
wants to check verifies nothing, and that already happened once in this session.
*/

/* The live Last Hour lays new figures over the chart every 2 seconds. A switched-off
   series has to survive them, or it comes back before the eye finds it gone. */
describe('the legend and the live figures', () => {
  it('a series switched off stays off while the live figures move', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(Date.UTC(2026, 9, 3, 19, 42, 10))
    const timed = {
      ...STATS,
      mainChartData: {
        labelFormat: 'HH:mm',
        /* As `getDashboardStats` hands them: already written in local time. */
        labels: ['2026-10-03T19:40:00.000Z', '2026-10-03T19:41:00.000Z', '2026-10-03T19:42:00.000Z'].map((l) => formatLabel(l, 'HH:mm')),
        instants: ['2026-10-03T19:40:00.000Z', '2026-10-03T19:41:00.000Z', '2026-10-03T19:42:00.000Z'],
        datasets: [dataset('Total', [0, 5, 0]), dataset('No Error', [0, 1, 0])],
      },
    }
    vi.spyOn(api, 'getDashboardStats').mockResolvedValue({ kind: 'ok', data: timed } as never)
    const counters = (q: number) => ({
      kind: 'ok' as const,
      data: {
        uptimestamp: 'u1',
        lifetimeCounters: {
          totalQueries: q, totalNoError: 0, totalServerFailure: 0, totalNxDomain: 0, totalRefused: 0,
          totalAuthoritative: 0, totalRecursive: 0, totalCached: 0, totalBlocked: 0, totalDropped: 0,
          totalClients: 1,
        },
      },
    })
    vi.spyOn(api, 'getMetrics').mockResolvedValueOnce(counters(100)).mockResolvedValue(counters(103))
    render(<Dashboard token="t" />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })

    await act(async () => { seriesButton(/^Total/).click() })
    expect(seriesButton(/^Total/)).toHaveAttribute('aria-pressed', 'false')

    await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    /* The live reading arrived: the legend's Total went from 5 to 8. */
    expect(seriesButton(/^Total/)).toHaveTextContent('8')
    expect(seriesButton(/^Total/)).toHaveAttribute('aria-pressed', 'false')
    expect(line()).toHaveAttribute('data-hidden', 'Total')
  })
})
