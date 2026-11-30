import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/shared/store/auth.store'
import type { SchoolDetailsResponse } from '../admin.api'

const mocks = vi.hoisted(() => ({
  details: vi.fn(),
  flag: vi.fn(),
  toast: vi.fn(),
  year: vi.fn(),
  smsStats: vi.fn(),
  updatePlan: vi.fn(),
  billingYears: vi.fn(),
  billingYear: vi.fn(),
}))
vi.mock('../admin.api', async (load) => ({
  ...(await load<typeof import('../admin.api')>()),
  getSchoolDetails: mocks.details, setMidYearFlag: mocks.flag, getSchoolYearStatus: mocks.year,
  getSchoolUsers: vi.fn().mockResolvedValue(null),
  getSchoolBillingYears: mocks.billingYears, getSchoolBillingYear: mocks.billingYear,
  getSchoolSmsFeatureStats: mocks.smsStats,
  updateSchoolPlan: mocks.updatePlan,
}))
vi.mock('@/components/ui/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }))
import AdminSchoolDetailPage from '../AdminSchoolDetailPage'

const school = (enabled: boolean): SchoolDetailsResponse => ({
  tenantId: 'tenant-1',
  metadata: { name: 'École de recette', subdomain: 'recette', schemaName: 'school_recette', status: 'active', city: 'Abidjan', address: null, teachingType: 'secondaire', maxAdminPositions: 5, maxUsers: 50, maxSmsPerMonth: 0, studentLabel: 'Élève', directorTitle: 'Directeur', canEditSmsTemplate: false, canExportData: true, midYearOnboarding: enabled, activeSchoolYear: null, logoUrl: null, createdAt: '2026-01-01', updatedAt: '2026-01-01' },
  usageStats: { nbUsers: 1, activeUsers7d: 0, teachersCount: 0, studentsCount: 0, attendanceRecords30d: 0, mrrFcfa: 50000, amountPerPeriodFcfa: 150000, subscriptionStartedAt: null, currentPeriodStart: null, currentPeriodEnd: null, billingCycle: null, paidCurrentPeriodFcfa: 0, remainingCurrentPeriodFcfa: 0, nextDueDate: null, lastPaymentReminderAt: null, lastConnection: null },
  connectionHistory30d: [],
  plan: {
    amountFcfa: 150000, billingCycle: 'quarterly', maxTeachers: 40, maxStaff: 4, smsMode: 'free',
    commissionPct: 0, planNumber: 2, periodMonths: 3, monthlyEquivalentFcfa: 50000,
  },
})
const smsStats = (isEnabled: boolean, monetizeParentAlerts: boolean) => ({
  config: {
    is_enabled: isEnabled,
    commission_pct: 12,
    sms_cap_per_student: 60,
    monetize_parent_alerts: monetizeParentAlerts,
    use_real_hours: false,
    geo_check_enabled: false,
  },
  current_month: {
    subscriptions_active: 0,
    subscriptions_new: 0,
    total_collected_fcfa: 0,
    commission_due_fcfa: 0,
    commission_paid_fcfa: 0,
    commission_remaining_fcfa: 0,
  },
  history: [],
  sms_sent_this_month: 0,
})
const billingYear = (key: string, label: string, isReadOnly: boolean) => ({
  key, label, startDate: isReadOnly ? '2025-09-01' : '2026-09-01', endDate: isReadOnly ? '2026-08-31' : '2027-08-31',
  status: isReadOnly ? 'closed' as const : 'active' as const, isDefault: !isReadOnly, isReadOnly,
})
const billingRecap = (key: string, label: string, isReadOnly: boolean, dueFcfa: number) => ({
  source: 'platform' as const,
  year: billingYear(key, label, isReadOnly),
  months: [{ month: isReadOnly ? '2025-09' : '2026-09', dueFcfa, coveredFcfa: 0, remainingFcfa: dueFcfa, status: 'unpaid' as const, isCurrent: false, isFuture: false }],
  totals: { yearDueFcfa: dueFcfa, expectedToDateFcfa: dueFcfa, coveredFcfa: 0, remainingToDateFcfa: dueFcfa, overdueMonths: 1, collectedFcfa: 0 },
  plans: [{ effectiveFrom: '2025-09-01', effectiveTo: null, amountFcfa: dueFcfa, billingCycle: 'monthly' as const, monthlyEquivalentFcfa: dueFcfa, maxTeachers: 40, maxStaff: 4, smsMode: 'free' as const, commissionPct: 0, planNumber: 2 as const }],
  payments: [],
})
const mount = (tab = '') => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
  <MemoryRouter initialEntries={[`/admin/schools/tenant-1${tab ? `?tab=${tab}` : ''}`]}><Routes><Route path='/admin/schools/:tenantId' element={<AdminSchoolDetailPage />} /></Routes></MemoryRouter>
</QueryClientProvider>)
const openImports = async () => {
  fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Imports de l’école' }), { button: 0, ctrlKey: false })
  await screen.findByRole('checkbox', { name: 'Activer la reprise en cours d’année' })
}
beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ user: { id: 'admin', role: 'super_admin' } as NonNullable<ReturnType<typeof useAuthStore.getState>['user']> })
  mocks.details.mockResolvedValue(school(false))
  mocks.year.mockResolvedValue({ activeYear: { id: 'year-1', label: '2026-2027' } })
  mocks.smsStats.mockResolvedValue(smsStats(false, false))
  mocks.billingYears.mockResolvedValue({
    source: 'platform', defaultKey: '2026-2027',
    years: [billingYear('2026-2027', '2026-2027', false), billingYear('2025-2026', '2025-2026', true)],
  })
  mocks.billingYear.mockImplementation(async (_tenantId: string, key?: string) => key === '2025-2026'
    ? billingRecap('2025-2026', '2025-2026', true, 20000)
    : billingRecap('2026-2027', '2026-2027', false, 50000))
  mocks.flag.mockImplementation(async (_id: string, enabled: boolean) => { mocks.details.mockResolvedValue(school(enabled)); return { enabled } })
})

describe('school imports regrouping', () => {
  it('provides one import entry and keeps assignments available without enabling recovery', async () => {
    mount(); await openImports()
    expect(screen.queryByRole('tab', { name: 'Données professeurs' })).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Reprise de données' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('region', { name: 'Imports de l’école' })).toHaveLength(1)
    expect(screen.getByRole('button', { name: /Professeurs : affectations/ })).toBeVisible()
    expect(screen.queryByRole('button', { name: /Élèves et inscriptions/ })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Activer la reprise en cours d’année' })).not.toBeChecked()
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Configuration', exact: true }), { button: 0, ctrlKey: false })
    expect(screen.queryByRole('checkbox', { name: 'Activer la reprise en cours d’année' })).not.toBeInTheDocument()
  })
  it('opens all recovery operations within the same tab, then withdraws them on deactivation', async () => {
    mount(); await openImports()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Activer la reprise en cours d’année' }))
    await screen.findByRole('button', { name: /Élèves et inscriptions/ })
    expect(mocks.flag).toHaveBeenCalledWith('tenant-1', true)
    expect(screen.getByRole('tab', { name: 'Imports de l’école' })).toHaveAttribute('data-state', 'active')
    expect(screen.getByRole('button', { name: /Paiements déjà reçus/ })).toBeVisible()
    expect(screen.getAllByRole('region', { name: 'Imports de l’école' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /Élèves et inscriptions/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Activer la reprise en cours d’année' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: /Élèves et inscriptions/ })).not.toBeInTheDocument())
    expect(screen.getByRole('tab', { name: 'Imports de l’école' })).toHaveAttribute('data-state', 'active')
    expect(screen.getByRole('heading', { name: 'Importer les affectations des professeurs' })).toBeVisible()
    expect(screen.getByLabelText(/Fichier Excel/)).toBeDisabled()
    expect(mocks.flag).toHaveBeenLastCalledWith('tenant-1', false)
  })
  it('does not expose recovery imports when activation fails', async () => {
    mocks.flag.mockRejectedValue(new Error('unavailable'))
    mount(); await openImports()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Activer la reprise en cours d’année' }))
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' })))
    expect(screen.queryByRole('button', { name: /Élèves et inscriptions/ })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Activer la reprise en cours d’année' })).not.toBeChecked()
  })
  it.each(['imports', 'teacher-data', 'import-midyear'])('opens the common entry from the %s link', async (tab) => {
    mount(tab)
    await screen.findByRole('heading', { name: 'Importer les affectations des professeurs' })
    expect(screen.getByRole('tab', { name: 'Imports de l’école' })).toHaveAttribute('data-state', 'active')
  })
  it('keeps the school detail and its imports reserved for the super administrator', async () => {
    useAuthStore.setState({ user: { id: 'director', role: 'director' } as NonNullable<ReturnType<typeof useAuthStore.getState>['user']> })
    mount('imports')
    expect(screen.getByText('Cette page est réservée au super admin.')).toBeVisible()
    expect(screen.queryByRole('tab', { name: 'Imports de l’école' })).not.toBeInTheDocument()
    expect(mocks.details).not.toHaveBeenCalled()
  })

  it('shows the school plan in Facturation and edits it (plan Medium requires a commission)', async () => {
    mocks.updatePlan.mockResolvedValue({})
    mount('abonnement')

    expect(await screen.findByText('150 000 FCFA par trimestre')).toBeVisible()
    expect(screen.getByText('40 professeurs · 4 staff')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier le plan' }))

    fireEvent.click(screen.getByRole('radio', { name: /Plan Medium · SMS via abonnement/ }))
    fireEvent.change(screen.getByLabelText('Commission négociée (%)'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le plan' }))
    expect(await screen.findByText('Commission entre 0 et 100 %')).toBeVisible()
    expect(mocks.updatePlan).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Commission négociée (%)'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le plan' }))
    await waitFor(() => expect(mocks.updatePlan).toHaveBeenCalledWith('tenant-1', {
      amount_fcfa: 150000, billing_cycle: 'quarterly', max_teachers: 40, max_staff: 4, sms_mode: 'subscription', commission_pct: 0,
    }))
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Plan de l’école mis à jour' }))
  })

  it('shows a past school year in Facturation as read-only (no payment, plan change or reminder)', async () => {
    mount('abonnement')
    expect(await screen.findByText('Calendrier de paiement - 2026-2027')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Modifier le plan' })).toBeVisible()
    expect(screen.getByText('Enregistrer un paiement')).toBeVisible()
    expect(screen.queryByText(/lecture seule/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('combobox', { name: 'Année scolaire' }))
    fireEvent.click(screen.getByRole('option', { name: '2025-2026 (clôturée)' }))

    expect(await screen.findByText('Calendrier de paiement - 2025-2026')).toBeVisible()
    expect(mocks.billingYear).toHaveBeenCalledWith('tenant-1', '2025-2026')
    expect(screen.getByText('Année clôturée, lecture seule.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Modifier le plan' })).not.toBeInTheDocument()
    expect(screen.queryByText('Enregistrer un paiement')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Envoyer relance/ })).not.toBeInTheDocument()
    expect(screen.getByText('Aucun versement sur cette année')).toBeVisible()
  })

  it('offers a retry when the billing of the year cannot be loaded', async () => {
    mocks.billingYear.mockRejectedValueOnce(new Error('unavailable'))
    mount('abonnement')
    expect(await screen.findByText('Impossible de charger la facturation de cette année.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: /Réessayer/ }))
    expect(await screen.findByText('Calendrier de paiement - 2026-2027')).toBeVisible()
  })

  it('no longer offers the legacy parent-service toggle in the SMS tab', async () => {
    mount('sms-revenus')
    expect(await screen.findByText(/Plan SMS de l.école/)).toBeVisible()
    expect(screen.getAllByText('Plan Premium · SMS inclus').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Activer le portail/ })).toBeNull()
  })
})
