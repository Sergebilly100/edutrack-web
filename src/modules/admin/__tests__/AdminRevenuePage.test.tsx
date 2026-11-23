import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuthStore } from '@/shared/store/auth.store'
import type { RevenueSummaryResponse } from '../admin.api'

const mocks = vi.hoisted(() => ({ summary: vi.fn(), years: vi.fn() }))
vi.mock('../admin.api', async (load) => ({
  ...(await load<typeof import('../admin.api')>()),
  getRevenueSummary: mocks.summary,
  getConsoleSchoolYears: mocks.years,
}))
import AdminRevenuePage from '../AdminRevenuePage'

const summary = (key: string, isCurrent: boolean, collectedYear: number, previousCollected: number): RevenueSummaryResponse => ({
  cards: {
    mrrTotalFcfa: 100_000, arrFcfa: 1_200_000, totalCollectedThisYearFcfa: collectedYear, totalCollectedThisMonthFcfa: 10_000,
    schoolsWithOverdue: 0, totalOverdueFcfa: 0, newSubscriptionsThisMonth: 0, churnThisMonth: 0,
  },
  monthly: [],
  schools: isCurrent ? [{
    tenantId: 't1', school: 'Collège Avenir', smsMode: 'free', status: 'active', mrrFcfa: 100_000, billingCycle: 'monthly',
    amountPerPeriodFcfa: 100_000, effectiveMrr: 100_000, collectedThisYearFcfa: collectedYear, overdueMonths: 0, overdueFcfa: 0,
    lastPaymentDate: null, lastPaymentAmount: 0, paymentMode: 'Manuel',
  }] : [],
  schoolYear: {
    key, label: key, isCurrent, referenceMonth: isCurrent ? '2026-11' : '2026-08',
    previousKey: `${Number(key.slice(0, 4)) - 1}-${key.slice(0, 4)}`,
  },
  comparison: {
    mrrTotalFcfa: 80_000, totalCollectedThisYearFcfa: previousCollected, totalCollectedThisMonthFcfa: 5_000,
    schoolsWithOverdue: 0, totalOverdueFcfa: 0,
  },
})

const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/admin/revenue']}><AdminRevenuePage /></MemoryRouter>
  </QueryClientProvider>
)

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ user: { id: 'admin', role: 'super_admin' } as NonNullable<ReturnType<typeof useAuthStore.getState>['user']> })
  mocks.years.mockResolvedValue({ currentKey: '2026-2027', years: [{ key: '2026-2027', label: '2026-2027' }, { key: '2025-2026', label: '2025-2026' }] })
  mocks.summary.mockImplementation(async (key?: string) => key === '2025-2026'
    ? summary('2025-2026', false, 400_000, 200_000)
    : summary('2026-2027', true, 150_000, 100_000))
})

describe('Revenus écoles : année scolaire', () => {
  it('charge l’année en cours par défaut, avec l’écart à N-1 à date', async () => {
    mount()
    expect(await screen.findByText('Collège Avenir')).toBeInTheDocument()
    expect(mocks.summary).toHaveBeenCalledWith('2026-2027')
    expect(screen.getByText('Encaissé cette année')).toBeVisible()
    // 150 000 contre 100 000 : +50 %.
    expect(screen.getByText('+50%')).toBeVisible()
    expect(screen.getAllByText('vs 2025-2026 à date').length).toBeGreaterThan(0)
    expect(screen.queryByText(/clôturée, lecture seule/)).not.toBeInTheDocument()
  })

  it('affiche une année passée en lecture seule, avec son état vide', async () => {
    mount()
    await screen.findByText('Collège Avenir')
    fireEvent.click(screen.getByRole('combobox', { name: 'Année scolaire' }))
    fireEvent.click(screen.getByRole('option', { name: '2025-2026' }))

    await waitFor(() => expect(mocks.summary).toHaveBeenCalledWith('2025-2026'))
    expect(await screen.findByText(/Année 2025-2026 clôturée, lecture seule/)).toBeVisible()
    expect(screen.getByText("Encaissé sur l'année")).toBeVisible()
    expect(screen.getByText('Encaissé en août 2026')).toBeVisible()
    // Encaissé sur l'année : 400 000 contre 200 000 ; en août : 10 000 contre 5 000.
    expect(screen.getAllByText('+100%')).toHaveLength(2)
    expect(screen.getByText("Aucune école sur l'année 2025-2026")).toBeVisible()
  })

  it('propose de réessayer quand le chargement échoue', async () => {
    mocks.summary.mockRejectedValueOnce(new Error('unavailable'))
    mount()
    expect(await screen.findByText('Impossible de charger les données de revenus.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: /Réessayer/ }))
    expect(await screen.findByText('Collège Avenir')).toBeInTheDocument()
  })
})
