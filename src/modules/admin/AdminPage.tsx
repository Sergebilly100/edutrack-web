import { useEffect, useState } from "react"
import { Navigate, useLocation, useNavigate } from "react-router-dom"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { AlertTriangle, BarChart3, Building2, TrendingDown, TrendingUp, Users } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  getAdminMetrics,
  getRevenueSummary,
  getSmsFeatureGlobalStats,
  getSmsFeatureGlobalYearStats,
  getAllRecentPayments,
  getSmsDashboard,
  listAllActiveSchools,
  listSchools,
  type SchoolListItem,
  type TenantStatus,
} from "@/modules/admin/admin.api"
import { SCHOOL_SMS_MODES, planLabel, type SchoolSmsMode } from "@/shared/lib/school-plan"
import AdminSchoolRow from "@/modules/admin/components/AdminSchoolRow"
import ConsoleYearSelect from "@/modules/admin/components/ConsoleYearSelect"
import { monthLabel, useConsoleSchoolYear, yearOverYearTrend } from "@/modules/admin/admin-year"
import RevenueChart from "@/modules/admin/components/RevenueChart"
import SchoolFormModal from "@/modules/admin/components/SchoolFormModal"
import { OfflineGuard, OfflineIndicator, QueryErrorState, StatCard } from "@/shared/components"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { useAuthStore } from "@/shared/store/auth.store"

type FilterPlan = "all" | SchoolSmsMode
type FilterStatus = "all" | TenantStatus

const ALL_ACTIVE_SCHOOLS_VALUE = "all-active"
const STATUS_OPTIONS: TenantStatus[] = ["trial", "active", "suspended", "cancelled"]

const fmt = (value: number) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} FCFA`

const computeRetentionRate = (schools: SchoolListItem[]) => {
  if (schools.length === 0) {
    return 0
  }

  const now = Date.now()
  const activeOver30Days = schools.filter((school) => {
    if (!school.lastConnection) {
      return false
    }
    const diffDays = (now - new Date(school.lastConnection).getTime()) / (1000 * 60 * 60 * 24)
    return diffDays <= 30
  }).length

  return Math.round((activeOver30Days / schools.length) * 100)
}

export default function AdminPage() {
  const user = useAuthStore((state) => state.user)
  const navigate = useNavigate()
  const location = useLocation()

  const [page, setPage] = useState(1)
  const [limit] = useState(25)
  const [planFilter, setPlanFilter] = useState<FilterPlan>("all")
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("all")
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(ALL_ACTIVE_SCHOOLS_VALUE)
  const isSchoolsView = location.pathname.startsWith("/admin/schools")

  const schoolsQuery = useQuery({
    queryKey: ["admin", "schools", page, limit, planFilter, statusFilter, debouncedSearch],
    queryFn: () =>
      listSchools({
        page,
        limit,
        sms_mode: planFilter !== "all" ? planFilter : undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
        search: debouncedSearch || undefined,
      }),
    enabled: isSchoolsView,
    // Changement de page, de filtre ou de recherche : on garde la liste précédente (atténuée).
    placeholderData: keepPreviousData,
  })

  const recentSchoolsQuery = useQuery({
    queryKey: ["admin", "schools", "recent"],
    queryFn: () => listSchools({ page: 1, limit: 10 }),
    enabled: !isSchoolsView,
  })

  const activeSchoolsForPaymentsQuery = useQuery({
    queryKey: ["admin", "schools", "active-payment-filter"],
    queryFn: listAllActiveSchools,
    enabled: !isSchoolsView,
  })

  // Tableau de bord : année plateforme choisie (septembre → août), comparée à N-1.
  const consoleYear = useConsoleSchoolYear()
  const dashboardYear = isSchoolsView ? undefined : consoleYear.schoolYear

  const metricsQuery = useQuery({
    queryKey: ["admin", "metrics", dashboardYear ?? "current"],
    queryFn: () => getAdminMetrics(dashboardYear),
    enabled: isSchoolsView || consoleYear.ready,
    // Changement d'année : on garde les chiffres précédents (atténués).
    placeholderData: keepPreviousData,
  })

  const revenueQuery = useQuery({
    queryKey: ["admin", "revenue", "summary", dashboardYear ?? "current"],
    queryFn: () => getRevenueSummary(dashboardYear),
    enabled: !isSchoolsView && consoleYear.ready,
    placeholderData: keepPreviousData,
  })

  const smsDashboardQuery = useQuery({
    queryKey: ["admin", "sms", "dashboard"],
    queryFn: getSmsDashboard,
  })

  const schoolPaymentsQuery = useQuery({
    queryKey: ["admin", "school-payments", selectedSchoolId],
    queryFn: () =>
      getAllRecentPayments(
        selectedSchoolId !== ALL_ACTIVE_SCHOOLS_VALUE ? selectedSchoolId : undefined
      ),
  })
  const smsFeatureGlobalStatsQuery = useQuery({
    queryKey: ["admin", "sms-feature", "global-stats", dashboardYear ?? "current", "reference"],
    queryFn: () => dashboardYear
      ? getSmsFeatureGlobalYearStats(dashboardYear).then((stats) => stats.items)
      : getSmsFeatureGlobalStats(),
    enabled: !isSchoolsView && consoleYear.ready,
    placeholderData: keepPreviousData,
  })
  const isYearSwitching = !isSchoolsView && (metricsQuery.isPlaceholderData || revenueQuery.isPlaceholderData || smsFeatureGlobalStatsQuery.isPlaceholderData)
  const isSchoolListSwitching = isSchoolsView && schoolsQuery.isPlaceholderData

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timeoutId)
  }, [search])

  useEffect(() => {
    setPage(1)
  }, [planFilter, statusFilter, debouncedSearch])

  if (!user) {
    return <Navigate to="/" replace />
  }

  if (user.role !== "super_admin") {
    return (
      <div className="p-4 md:p-6">
        <Alert variant="destructive">
          <AlertDescription>Cette page est réservée au super admin.</AlertDescription>
        </Alert>
      </div>
    )
  }

  const metrics  = metricsQuery.data
  const revenue  = revenueQuery.data
  const visibleSchools = isSchoolsView
    ? schoolsQuery.data?.schools ?? []
    : recentSchoolsQuery.data?.schools ?? []
  const activeSchoolsForPayments = activeSchoolsForPaymentsQuery.data ?? []
  const retentionRate = computeRetentionRate(schoolsQuery.data?.schools ?? recentSchoolsQuery.data?.schools ?? [])
  const dau7d = metrics?.dauLast7d[metrics.dauLast7d.length - 1]?.uniqueUsers ?? 0
  const pagination = schoolsQuery.data?.pagination
  const schoolYear = revenue?.schoolYear ?? metrics?.schoolYear
  const isPastYear = schoolYear ? !schoolYear.isCurrent : false
  const previousLabel = schoolYear?.isCurrent ? `${schoolYear.previousKey} à date` : schoolYear?.previousKey ?? "N-1"
  const revenueComparison = revenue?.comparison
  const metricsComparison = metrics?.comparison
  const commissionToCollect = (smsFeatureGlobalStatsQuery.data ?? []).reduce((acc, r) => acc + r.commission_remaining_fcfa, 0)
  const failedDashboardQueries = [metricsQuery, revenueQuery, schoolsQuery, smsDashboardQuery, recentSchoolsQuery, activeSchoolsForPaymentsQuery]
    .filter((query) => query.isError)
  const selectedSmsStats =
    selectedSchoolId === ALL_ACTIVE_SCHOOLS_VALUE
      ? {
          sent: (smsDashboardQuery.data?.bySchool ?? [])
            .filter((entry) => activeSchoolsForPayments.some((school) => school.tenantId === entry.tenantId))
            .reduce((total, entry) => total + entry.sent, 0),
          quota: (smsDashboardQuery.data?.bySchool ?? [])
            .filter((entry) => activeSchoolsForPayments.some((school) => school.tenantId === entry.tenantId))
            .reduce((total, entry) => total + entry.quota, 0),
        }
      : {
          sent: smsDashboardQuery.data?.bySchool.find((entry) => entry.tenantId === selectedSchoolId)?.sent ?? 0,
          quota: smsDashboardQuery.data?.bySchool.find((entry) => entry.tenantId === selectedSchoolId)?.quota ?? 0,
        }

  return (
    <div className="space-y-6 px-4 py-6 md:px-6 md:py-8">
      <OfflineIndicator />
      <header className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {isSchoolsView ? "Écoles" : "Console IvoirEdu"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isSchoolsView
              ? "Gestion des établissements (plan personnalisé, statut, usage, configuration)."
              : "Monitoring multi-tenant et pilotage des écoles."}
          </p>
        </div>
        {isSchoolsView ? (
          <OfflineGuard>
            <Button onClick={() => setCreateModalOpen(true)}>
              Créer une école
            </Button>
          </OfflineGuard>
        ) : (
          <ConsoleYearSelect
            years={consoleYear.years}
            value={consoleYear.schoolYear}
            onChange={consoleYear.setSchoolYear}
            currentKey={consoleYear.years[0]?.key}
          />
        )}
      </header>

      {!isSchoolsView && isPastYear ? (
        <Alert>
          <AlertDescription>
            Année {schoolYear!.label} clôturée, lecture seule : chiffres au 31 août recalculés avec l&apos;historique des plans.
            L&apos;activité sur 7 jours n&apos;a pas d&apos;historique et n&apos;est montrée que pour l&apos;année en cours.
          </AlertDescription>
        </Alert>
      ) : null}

      {!isSchoolsView ? (
        <div className={`space-y-6 ${busyZoneClass(isYearSwitching)}`} aria-busy={isYearSwitching}>
          {/* Ligne 1 - Financier prioritaire */}
          {(revenue?.cards?.totalOverdueFcfa ?? 0) > 0 && (
            <Alert variant="destructive" className="py-2">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                <strong>{revenue!.cards.schoolsWithOverdue} école{revenue!.cards.schoolsWithOverdue > 1 ? "s" : ""} en retard</strong>
                {" - "}IvoirEdu est dû <strong>{fmt(revenue!.cards.totalOverdueFcfa)}</strong> sur les mensualités impayées
                {schoolYear ? ` de l'année ${schoolYear.label}` : ""}.
                {" "}<Button variant="link" type="button" className="underline underline-offset-2 ml-1 h-auto p-0 align-baseline font-normal text-inherit hover:translate-y-0" onClick={() => navigate("/admin/revenue")}>Voir détail →</Button>
              </AlertDescription>
            </Alert>
          )}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title={isPastYear && schoolYear ? `Encaissé en ${monthLabel(schoolYear.referenceMonth)}` : "Encaissé ce mois"}
              value={fmt(revenue?.cards?.totalCollectedThisMonthFcfa ?? 0)}
              subtitle={`MRR cible : ${fmt(revenue?.cards?.mrrTotalFcfa ?? 0)}`}
              trend={yearOverYearTrend(revenue?.cards?.totalCollectedThisMonthFcfa ?? 0, revenueComparison?.totalCollectedThisMonthFcfa, previousLabel)}
              icon={<TrendingUp className="h-4 w-4" />}
              variant="success"
              loading={revenueQuery.isLoading || !consoleYear.ready}
            />
            <StatCard
              title={isPastYear ? "Encaissé sur l'année" : "Encaissé cette année"}
              value={fmt(revenue?.cards?.totalCollectedThisYearFcfa ?? 0)}
              subtitle={revenueComparison ? `${previousLabel} : ${fmt(revenueComparison.totalCollectedThisYearFcfa)}` : "Depuis septembre (année scolaire)"}
              trend={yearOverYearTrend(revenue?.cards?.totalCollectedThisYearFcfa ?? 0, revenueComparison?.totalCollectedThisYearFcfa, previousLabel)}
              icon={<TrendingUp className="h-4 w-4" />}
              loading={revenueQuery.isLoading || !consoleYear.ready}
            />
            <StatCard
              title="Impayé cumulé"
              value={fmt(revenue?.cards?.totalOverdueFcfa ?? 0)}
              subtitle={`${revenue?.cards?.schoolsWithOverdue ?? 0} école(s) en retard`}
              trend={yearOverYearTrend(revenue?.cards?.totalOverdueFcfa ?? 0, revenueComparison?.totalOverdueFcfa, previousLabel)}
              trendSemantic="lower-is-better"
              icon={<TrendingDown className="h-4 w-4" />}
              variant={(revenue?.cards?.totalOverdueFcfa ?? 0) > 0 ? "danger" : "default"}
              loading={revenueQuery.isLoading || !consoleYear.ready}
            />

            <StatCard
              title="Commission SMS à percevoir"
              value={fmt(commissionToCollect)}
              subtitle={isPastYear && schoolYear ? `Reste à reverser sur ${monthLabel(schoolYear.referenceMonth)}` : "Reversements en attente des écoles"}
              icon={<BarChart3 className="h-4 w-4" />}
              variant={commissionToCollect > 0 ? "danger" : "default"}
              loading={smsFeatureGlobalStatsQuery.isLoading || !consoleYear.ready}
            />
          </section>
          {/* Ligne 2 - Utilisation (activité sur 7 jours : année en cours seulement) */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {metrics?.activityAvailable === false ? (
              <StatCard
                title="Écoles au 31 août"
                value={metrics.totalSchools}
                subtitle={metricsComparison ? `${previousLabel} : ${metricsComparison.totalSchools}` : "Écoles existantes en fin d'année"}
                trend={yearOverYearTrend(metrics.totalSchools, metricsComparison?.totalSchools, previousLabel)}
                icon={<Building2 className="h-4 w-4" />}
              />
            ) : (
              <StatCard
                title="Écoles actives (7j)"
                value={metrics?.activeSchools ?? 0}
                subtitle={`${metrics?.totalSchools ?? 0} total · DAU : ${dau7d}`}
                icon={<Building2 className="h-4 w-4" />}
                loading={metricsQuery.isLoading || !consoleYear.ready}
              />
            )}
            <StatCard
              title="Nouvelles souscriptions"
              value={revenue?.cards?.newSubscriptionsThisMonth ?? 0}
              subtitle={isPastYear && schoolYear ? `En ${monthLabel(schoolYear.referenceMonth)}` : "Ce mois-ci"}
              icon={<Users className="h-4 w-4" />}
              loading={revenueQuery.isLoading || !consoleYear.ready}
            />
            {metrics?.activityAvailable === false ? (
              <StatCard
                title="MRR au 31 août"
                value={fmt(metrics.mrrTotalFcfa)}
                subtitle={metricsComparison ? `${previousLabel} : ${fmt(metricsComparison.mrrTotalFcfa)}` : "Attendu mensuel des écoles"}
                trend={yearOverYearTrend(metrics.mrrTotalFcfa, metricsComparison?.mrrTotalFcfa, previousLabel)}
                icon={<BarChart3 className="h-4 w-4" />}
              />
            ) : (
              <>
                <StatCard
                  title="Taux de rétention"
                  value={`${retentionRate}%`}
                  subtitle="Écoles avec connexion ≤ 30j"
                  icon={<BarChart3 className="h-4 w-4" />}
                  variant={retentionRate >= 70 ? "success" : retentionRate >= 40 ? "warning" : "danger"}
                  loading={metricsQuery.isLoading || !consoleYear.ready}
                />
                <StatCard
                  title="DAU"
                  value={dau7d}
                  subtitle="Utilisateurs actifs sur 7j (dernier jour)"
                  icon={<Users className="h-4 w-4" />}
                  loading={metricsQuery.isLoading || !consoleYear.ready}
                />
              </>
            )}
          </section>
          {/* Ligne 3 - Répartition des écoles par plan personnalisé */}
          <section className="grid gap-4 sm:grid-cols-3" aria-label="Écoles par plan">
            {(metrics?.schoolsBySmsMode ?? SCHOOL_SMS_MODES.map((smsMode) => ({ smsMode, count: 0 }))).map((row) => (
              <StatCard
                key={row.smsMode}
                title={planLabel(row.smsMode)}
                value={row.count}
                subtitle={`${row.count > 1 ? "écoles" : "école"}${isPastYear ? " au 31 août" : ""} · voir la liste`}
                trend={yearOverYearTrend(row.count, metricsComparison?.schoolsBySmsMode.find((item) => item.smsMode === row.smsMode)?.count, previousLabel)}
                icon={<Building2 className="h-4 w-4" />}
                loading={metricsQuery.isLoading || !consoleYear.ready}
                onClick={() => navigate("/admin/schools")}
              />
            ))}
          </section>
        </div>
      ) : null}

      {failedDashboardQueries.length > 0 ? (
        <QueryErrorState
          message="Impossible de charger la console admin. Vérifiez la connexion API."
          onRetry={() => failedDashboardQueries.forEach((query) => void query.refetch())}
          isRetrying={failedDashboardQueries.some((query) => query.isFetching)}
        />
      ) : null}

      {!isSchoolsView ? (
        revenueQuery.isLoading || !consoleYear.ready
          ? <Skeleton className="h-[280px] w-full rounded-lg" />
          : (
            <div className={busyZoneClass(isYearSwitching)} aria-busy={isYearSwitching}>
              <RevenueChart
                title={schoolYear ? `Encaissements réels vs MRR cible - ${schoolYear.label}` : undefined}
                data={(revenue?.monthly ?? []).map((e) => ({ month: e.month, mrr_fcfa: e.mrr_fcfa, collected_fcfa: e.collected_fcfa }))}
              />
            </div>
          )
      ) : null}

      {!isSchoolsView ? (
        <section className="grid gap-4 xl:grid-cols-2 xl:items-start">
          <Card>
            <CardHeader className="space-y-1">
              <CardTitle className="text-lg">Paiements récents</CardTitle>
              <CardDescription>Historique des derniers paiements des écoles actives.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                <p className="text-sm font-medium">École</p>
                <Select value={selectedSchoolId} onValueChange={setSelectedSchoolId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Toutes les écoles actives" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_ACTIVE_SCHOOLS_VALUE}>Toutes les écoles actives</SelectItem>
                    {activeSchoolsForPayments.map((school) => (
                      <SelectItem key={school.tenantId} value={school.tenantId}>
                        {school.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {schoolPaymentsQuery.isLoading ? (
                <Skeleton className="h-28 w-full rounded-md" />
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Montant</TableHead>
                        <TableHead>Mode</TableHead>
                        <TableHead>Statut</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(schoolPaymentsQuery.data ?? []).slice(0, 5).map((payment) => (
                        <TableRow key={payment.id}>
                          <TableCell>{new Date(payment.date).toLocaleDateString("fr-FR")}</TableCell>
                          <TableCell>{fmt(payment.amountFcfa)}</TableCell>
                          <TableCell>{payment.provider}</TableCell>
                          <TableCell>{payment.status}</TableCell>
                        </TableRow>
                      ))}
                      {!schoolPaymentsQuery.isLoading && (schoolPaymentsQuery.data ?? []).length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="text-sm text-muted-foreground">
                            Aucun paiement enregistré.
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                  </Table>
                </div>
              )}
              {schoolPaymentsQuery.isError ? (
                <Alert variant="destructive">
                  <AlertDescription>Impossible de charger les paiements de l&apos;école sélectionnée.</AlertDescription>
                </Alert>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="space-y-1">
              <CardTitle className="text-lg">SMS envoyés ce mois</CardTitle>
              <CardDescription>Volume SMS mensuel pour l&apos;école sélectionnée.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {smsDashboardQuery.isLoading ? (
                <Skeleton className="h-20 w-full rounded-md" />
              ) : (
                <>
                  <p className="text-3xl font-bold">
                    {selectedSmsStats.sent}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Quota: {selectedSmsStats.quota}
                  </p>
                  {selectedSchoolId !== ALL_ACTIVE_SCHOOLS_VALUE
                    && smsDashboardQuery.data?.bySchool.find((entry) => entry.tenantId === selectedSchoolId)?.smsMode === "disabled" ? (
                    <p className="text-xs text-muted-foreground">Plan Basic : aucun SMS n’est envoyé pour cette école.</p>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </section>
      ) : null}

      <section className="rounded-lg border border-border bg-card p-4 md:p-6">
        {!isSchoolsView ? (
          <div className="mb-4 space-y-1">
            <h2 className="text-lg font-semibold">Écoles récentes</h2>
            <p className="text-sm text-muted-foreground">Les 10 dernières écoles créées.</p>
          </div>
        ) : null}
        <div className="mb-4 grid gap-3 md:grid-cols-3">
          <div className="space-y-2">
            <p className="text-sm font-medium">Recherche</p>
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher une école"
            />
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Plan</p>
            <Select value={planFilter} onValueChange={(value) => setPlanFilter(value as FilterPlan)}>
              <SelectTrigger>
                <SelectValue placeholder="Tous les plans" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous</SelectItem>
                {SCHOOL_SMS_MODES.map((mode) => (
                  <SelectItem key={mode} value={mode}>
                    {planLabel(mode)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Statut</p>
            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as FilterStatus)}>
              <SelectTrigger>
                <SelectValue placeholder="Tous les statuts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous</SelectItem>
                {STATUS_OPTIONS.map((status) => (
                  <SelectItem key={status} value={status}>
                    {status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className={busyZoneClass(isSchoolListSwitching)} aria-busy={isSchoolListSwitching}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>École</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Utilisateurs</TableHead>
              <TableHead>Dernière connexion</TableHead>
              <TableHead>MRR</TableHead>
              <TableHead>SMS</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(isSchoolsView ? schoolsQuery.isLoading : recentSchoolsQuery.isLoading) ? (
              <TableRow>
                <TableCell className="p-4 text-sm text-muted-foreground" colSpan={8}>
                  Chargement des écoles...
                </TableCell>
              </TableRow>
            ) : null}
            {!(isSchoolsView ? schoolsQuery.isLoading : recentSchoolsQuery.isLoading) && visibleSchools.length === 0 ? (
              <TableRow>
                <TableCell className="p-4 text-sm text-muted-foreground" colSpan={8}>
                  Aucune école trouvée avec ces filtres.
                </TableCell>
              </TableRow>
            ) : null}
            {visibleSchools.map((school) => (
              <AdminSchoolRow
                key={school.tenantId}
                school={{
                  id: school.tenantId,
                  name: school.name,
                  city: school.city ?? "-",
                  smsMode: school.smsMode,
                  status: school.status,
                  usersCount: school.nbUsers,
                  lastConnectionAt: school.lastConnection,
                  mrrFcfa: school.mrrFcfa,
                }}
                onOpenConfig={(target) => navigate(`/admin/schools/${target.id}`)}
              />
            ))}
          </TableBody>
        </Table>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            {pagination
              ? `Page ${pagination.page} / ${Math.max(pagination.totalPages, 1)} · ${pagination.total} école(s)`
              : ""}
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!pagination || pagination.page <= 1 || schoolsQuery.isFetching}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Précédent
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!pagination || pagination.page >= pagination.totalPages || schoolsQuery.isFetching}
              onClick={() => setPage((current) => current + 1)}
            >
              Suivant
            </Button>
          </div>
        </div>
      </section>

      <SchoolFormModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
      />
    </div>
  )
}
