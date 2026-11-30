import { Navigate, useNavigate } from "react-router-dom"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { AlertTriangle, BarChart3, Building2, TrendingDown, TrendingUp, Wallet } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getRevenueSummary } from "@/modules/admin/admin.api"
import { monthLabel, useConsoleSchoolYear, yearOverYearTrend } from "@/modules/admin/admin-year"
import ConsoleYearSelect from "@/modules/admin/components/ConsoleYearSelect"
import RevenueChart from "@/modules/admin/components/RevenueChart"
import { BILLING_CYCLE_PER, SMS_MODE_LABELS, planName, type SchoolSmsMode } from "@/shared/lib/school-plan"
import { EmptyState, QueryErrorState, StatCard } from "@/shared/components"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { useAuthStore } from "@/shared/store/auth.store"

const fmt = (v: number) =>
  `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(v)} FCFA`

const PLAN_BADGE_CLASSES: Record<SchoolSmsMode, string> = {
  disabled: "bg-slate-100 text-slate-700",
  free: "bg-green-50 text-green-700",
  subscription: "bg-blue-100 text-blue-700",
}

const planBadge = (mode: SchoolSmsMode) => (
  <span
    className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${PLAN_BADGE_CLASSES[mode]}`}
    title={SMS_MODE_LABELS[mode]}
  >
    {planName(mode)}
  </span>
)

const statusBadge = (s: string) => {
  if (s === "active")    return <Badge variant="outline" className="border-green-300 text-green-700 bg-green-50 text-xs">Actif</Badge>
  if (s === "trial")     return <Badge variant="outline" className="border-blue-300 text-blue-700 bg-blue-50 text-xs">Trial</Badge>
  if (s === "suspended") return <Badge variant="outline" className="border-amber-300 text-amber-900 bg-amber-50 text-xs">Suspendu</Badge>
  if (s === "cancelled") return <Badge variant="outline" className="border-slate-300 text-slate-500 text-xs">Résilié</Badge>
  return <Badge variant="outline" className="text-xs">{s}</Badge>
}

export default function AdminRevenuePage() {
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)

  const consoleYear = useConsoleSchoolYear()
  const q = useQuery({
    queryKey: ["admin", "revenue", "summary", consoleYear.schoolYear ?? "current"],
    queryFn: () => getRevenueSummary(consoleYear.schoolYear),
    enabled: consoleYear.ready,
    // Changement d'année : on garde les chiffres précédents (atténués) au lieu de repasser par des squelettes.
    placeholderData: keepPreviousData,
  })

  if (!user) return <Navigate to="/" replace />
  if (user.role !== "super_admin") {
    return (
      <Alert variant="destructive">
        <AlertDescription>Cette page est réservée au super admin.</AlertDescription>
      </Alert>
    )
  }

  const cards  = q.data?.cards
  const schools = q.data?.schools ?? []
  const monthly = q.data?.monthly ?? []

  const overdueSchools   = schools.filter((s) => s.overdueMonths > 0)
  const upToDateSchools  = schools.filter((s) => s.overdueMonths === 0 && s.effectiveMrr > 0)
  const noMrrSchools     = schools.filter((s) => s.effectiveMrr === 0)
  const mrrKnown         = schools.filter((s) => s.effectiveMrr > 0).length
  const totalOverdue     = cards?.totalOverdueFcfa ?? 0
  const collectionRate   = (cards?.mrrTotalFcfa ?? 0) > 0
    ? Math.round(((cards?.totalCollectedThisMonthFcfa ?? 0) / (cards?.mrrTotalFcfa ?? 1)) * 100)
    : null
  // Année choisie et comparaison N-1 (même période à date pour l'année en cours).
  const schoolYear = q.data?.schoolYear
  const comparison = q.data?.comparison
  const previousLabel = schoolYear?.isCurrent ? `${schoolYear.previousKey} à date` : schoolYear?.previousKey ?? "N-1"
  const isPastYear = schoolYear ? !schoolYear.isCurrent : false
  const referenceMonthLabel = schoolYear ? monthLabel(schoolYear.referenceMonth) : "ce mois"
  const isLoading = q.isLoading || !consoleYear.ready

  return (
    <div className="space-y-6 px-4 py-6 md:px-6 md:py-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Revenus des Écoles</h1>
          <p className="text-sm text-muted-foreground">
            Suivi des encaissements, retards de paiement et santé financière du portefeuille IvoirEdu.
            Année scolaire du 1er septembre au 31 août.
          </p>
        </div>
        <ConsoleYearSelect
          years={consoleYear.years}
          value={consoleYear.schoolYear}
          onChange={consoleYear.setSchoolYear}
          currentKey={consoleYear.years[0]?.key}
        />
      </header>

      <div className={`space-y-6 ${busyZoneClass(q.isPlaceholderData)}`} aria-busy={q.isPlaceholderData}>
      {isPastYear ? (
        <Alert>
          <AlertDescription>
            Année {schoolYear!.label} clôturée, lecture seule : attendu recalculé avec le plan de chaque école à l&apos;époque,
            reste dû à ce jour.
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Alerte globale retard */}
      {(cards?.schoolsWithOverdue ?? 0) > 0 && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            <strong>{cards!.schoolsWithOverdue} école{cards!.schoolsWithOverdue > 1 ? "s" : ""} en retard</strong>
            {" - "}IvoirEdu est dû <strong>{fmt(totalOverdue)}</strong> au total sur les mensualités impayées
            {schoolYear ? ` de l'année ${schoolYear.label}` : ""}.
          </AlertDescription>
        </Alert>
      )}

      {/* KPIs */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title={isPastYear ? `Encaissé en ${referenceMonthLabel}` : "Encaissé ce mois"}
          value={fmt(cards?.totalCollectedThisMonthFcfa ?? 0)}
          subtitle={collectionRate !== null ? `${collectionRate}% du MRR attendu` : "-"}
          trend={yearOverYearTrend(cards?.totalCollectedThisMonthFcfa ?? 0, comparison?.totalCollectedThisMonthFcfa, previousLabel)}
          icon={<Wallet className="h-4 w-4" />}
          variant={collectionRate !== null && collectionRate < 50 ? "warning" : "default"}
          loading={isLoading}
        />
        <StatCard
          title={isPastYear ? "Encaissé sur l'année" : "Encaissé cette année"}
          value={fmt(cards?.totalCollectedThisYearFcfa ?? 0)}
          subtitle={comparison ? `${previousLabel} : ${fmt(comparison.totalCollectedThisYearFcfa)}` : "Depuis sept (année scolaire)"}
          trend={yearOverYearTrend(cards?.totalCollectedThisYearFcfa ?? 0, comparison?.totalCollectedThisYearFcfa, previousLabel)}
          icon={<TrendingUp className="h-4 w-4" />}
          variant="success"
          loading={isLoading}
        />
        <StatCard
          title="Total impayé dû"
          value={fmt(totalOverdue)}
          subtitle={`${cards?.schoolsWithOverdue ?? 0} école(s) en retard`}
          trend={yearOverYearTrend(totalOverdue, comparison?.totalOverdueFcfa, previousLabel)}
          trendSemantic="lower-is-better"
          icon={<TrendingDown className="h-4 w-4" />}
          variant={totalOverdue > 0 ? "danger" : "default"}
          loading={isLoading}
        />
        <StatCard
          title={isPastYear ? "MRR au 31 août" : "MRR cible mensuel"}
          value={fmt(cards?.mrrTotalFcfa ?? 0)}
          subtitle={`ARR : ${fmt(cards?.arrFcfa ?? 0)} · ${mrrKnown} écoles tracées`}
          trend={yearOverYearTrend(cards?.mrrTotalFcfa ?? 0, comparison?.mrrTotalFcfa, previousLabel)}
          icon={<BarChart3 className="h-4 w-4" />}
          loading={isLoading}
        />
      </section>

      {q.isError && (
        <QueryErrorState
          message="Impossible de charger les données de revenus."
          onRetry={() => void q.refetch()}
          isRetrying={q.isFetching}
        />
      )}

      {/* Graphe encaissements réels vs MRR cible */}
      <RevenueChart
        title={schoolYear ? `Encaissements réels vs MRR cible - ${schoolYear.label}` : undefined}
        data={monthly.map((e) => ({ month: e.month, mrr_fcfa: e.mrr_fcfa, collected_fcfa: e.collected_fcfa }))}
      />

      {/* Bloc retard : vue détaillée prioritaire */}
      {overdueSchools.length > 0 && (
        <Card className="border-red-200 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              <span className="text-destructive">{overdueSchools.length} école{overdueSchools.length > 1 ? "s" : ""} en retard</span>
              <span className="ml-auto text-sm font-semibold text-destructive">{fmt(totalOverdue)} dus</span>
            </CardTitle>
            <CardDescription>
              Mois passés sans paiement rattaché (basé sur MRR configuré ou tarif plan).
              Cliquez sur une ligne pour accéder au calendrier de paiement de l&apos;école.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-md border border-red-100">
              <Table>
                <TableHeader>
                  <TableRow className="bg-red-50/50">
                    <TableHead>École</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead className="text-right">MRR/mois</TableHead>
                    <TableHead className="text-center">Mois impayés</TableHead>
                    <TableHead className="text-right font-semibold">Total dû</TableHead>
                    <TableHead>Dernier paiement</TableHead>
                    <TableHead>Mode</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overdueSchools.map((row) => (
                    <TableRow key={row.tenantId}
                      className="cursor-pointer hover:bg-red-50/60"
                      onClick={() => navigate(`/admin/schools/${row.tenantId}?tab=abonnement`)}>
                      <TableCell className="font-medium">{row.school}</TableCell>
                      <TableCell>{planBadge(row.smsMode)}</TableCell>
                      <TableCell>{statusBadge(row.status)}</TableCell>
                      <TableCell className="text-right">{fmt(row.effectiveMrr)}</TableCell>
                      <TableCell className="text-center">
                        <span className="inline-flex items-center rounded-full bg-red-100 text-red-800 font-semibold text-sm px-2.5 py-0.5">
                          {row.overdueMonths} mois
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-bold text-destructive">{fmt(row.overdueFcfa)}</TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {row.lastPaymentDate
                          ? `${new Date(row.lastPaymentDate).toLocaleDateString("fr-FR")} · ${fmt(row.lastPaymentAmount)}`
                          : <span className="italic">Jamais payé</span>}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{row.paymentMode ?? "-"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="mt-2 text-xs text-right text-muted-foreground">
              Sous-total retard : <strong className="text-destructive">{fmt(overdueSchools.reduce((s, r) => s + r.overdueFcfa, 0))}</strong>
            </p>
          </CardContent>
        </Card>
      )}

      {/* Tableau complet */}
      <Card className="shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Toutes les écoles ({schools.length})
          </CardTitle>
          <CardDescription>
            Trié par retard décroissant. Montant négocié du plan de chaque école ; MRR = son équivalent mensuel.
            {noMrrSchools.length > 0 && ` · ${noMrrSchools.length} école(s) à 0 FCFA (offerte ou montant à renseigner).`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>École</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead className="text-right">Montant négocié</TableHead>
                  <TableHead className="text-right">MRR/mois</TableHead>
                  <TableHead className="text-right">Encaissé (année)</TableHead>
                  <TableHead className="text-center">Retard</TableHead>
                  <TableHead className="text-right">Montant dû</TableHead>
                  <TableHead>Dernier versement</TableHead>
                  <TableHead>Mode</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {schools.map((row) => {
                  const isOverdue = row.overdueMonths > 0
                  return (
                    <TableRow key={row.tenantId}
                      className={`cursor-pointer hover:bg-muted/40 ${isOverdue ? "bg-red-50/30" : ""}`}
                      onClick={() => navigate(`/admin/schools/${row.tenantId}?tab=abonnement`)}>
                      <TableCell className="font-medium">{row.school}</TableCell>
                      <TableCell>{planBadge(row.smsMode)}</TableCell>
                      <TableCell>{statusBadge(row.status)}</TableCell>
                      <TableCell className="text-right">
                        {row.amountPerPeriodFcfa > 0 ? (
                          <span className="whitespace-nowrap">
                            {fmt(row.amountPerPeriodFcfa)}
                            <span className="block text-xs text-muted-foreground">{BILLING_CYCLE_PER[row.billingCycle]}</span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs italic">0 FCFA</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {row.effectiveMrr > 0 ? fmt(row.effectiveMrr) : <span className="text-muted-foreground text-xs">-</span>}
                      </TableCell>
                      <TableCell className="text-right font-medium">{fmt(row.collectedThisYearFcfa)}</TableCell>
                      <TableCell className="text-center">
                        {isOverdue ? (
                          <span className="inline-flex items-center rounded-full bg-red-100 text-red-700 text-xs px-2 py-0.5 font-medium">
                            {row.overdueMonths} mois
                          </span>
                        ) : row.effectiveMrr > 0 ? (
                          <span className="inline-flex items-center rounded-full bg-green-100 text-green-700 text-xs px-2 py-0.5 font-medium">
                            À jour
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs">-</span>
                        )}
                      </TableCell>
                      <TableCell className={`text-right font-medium ${isOverdue ? "text-destructive" : "text-muted-foreground"}`}>
                        {isOverdue ? fmt(row.overdueFcfa) : "-"}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {row.lastPaymentDate
                          ? `${new Date(row.lastPaymentDate).toLocaleDateString("fr-FR")} · ${fmt(row.lastPaymentAmount)}`
                          : <span className="italic text-xs">Jamais</span>}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{row.paymentMode ?? "-"}</TableCell>
                    </TableRow>
                  )
                })}
                {!isLoading && !q.isError && schools.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={10}>
                      <EmptyState
                        title={schoolYear ? `Aucune école sur l'année ${schoolYear.label}` : "Aucune école enregistrée"}
                        description="Aucune école n'existait encore sur cette période."
                        classNameRendu="py-6"
                      />
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {schools.length > 0 && (
            <div className="mt-2 flex justify-between text-xs text-muted-foreground">
              <span>
                {upToDateSchools.length} à jour · {overdueSchools.length} en retard · {noMrrSchools.length} sans MRR
              </span>
              <span>
                Encaissé sur l&apos;année : <strong>{fmt(schools.reduce((s, r) => s + r.collectedThisYearFcfa, 0))}</strong>
              </span>
            </div>
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  )
}
