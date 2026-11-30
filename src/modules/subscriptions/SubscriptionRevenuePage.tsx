import { useEffect, useMemo, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ChevronLeft, ChevronRight, Info } from "lucide-react"

import { AlertBanner, EmptyState, MonthPicker, OfflineGuard, PageLayout, QueryErrorState } from "@/shared/components"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SubscriptionsStatsCards } from "@/modules/subscriptions/components/SubscriptionsStatsCards"
import { OverdueReversalBanner } from "@/modules/subscriptions/components/OverdueReversalBanner"
import {
  exportSubscriptionsRevenue,
  getCommissionOverdueAlerts,
  getSubscriptionsRevenueHistory,
  getSubscriptionsRevenueDetails,
  getSubscriptionsRevenuePayments,
  getSubscriptionsRevenueSummary,
} from "@/modules/subscriptions/subscriptions.api"
import { usePdfExportJob } from "@/shared/hooks/usePdfExportJob"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { TourGuide } from "@/shared/components/TourGuide"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { subscriptionRevenueTourSteps } from "@/shared/lib/tour-steps"
import { useSchoolYearMonths } from "@/shared/hooks/useSchoolYearMonths"

const toMonth = (date: Date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
const monthLabel = (month: string) => {
  const [year, m] = month.split("-").map(Number)
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, (m ?? 1) - 1, 1))
  )
}
const formatFcfa = (value: number) => `${new Intl.NumberFormat("fr-FR").format(value)} FCFA`
const TABLE_PAGE_SIZE = 20

export default function SubscriptionRevenuePage() {
  const studentLabels = useStudentLabels()
  const tour = useTourGuide("subscription-revenue", true)
  const schoolYear = useSchoolYearMonths()

  const [monthCursor, setMonthCursor] = useState<Date>(new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)))
  const [exportOpen, setExportOpen] = useState(false)
  const [exportFromMonth, setExportFromMonth] = useState(toMonth(new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 2, 1))))
  const [exportToMonth, setExportToMonth] = useState(toMonth(new Date()))
  const [exportChiefBox, setExportChiefBox] = useState(false)
  const [subscriptionsPage, setSubscriptionsPage] = useState(1)
  const [paymentsPage, setPaymentsPage] = useState(1)

  const month = useMemo(() => toMonth(monthCursor), [monthCursor])

  const revenueExport = usePdfExportJob({
    fallbackFileName: "bilan-reversements.pdf",
    startedMessage: "Le bilan des reversements (PDF) est en cours de génération.",
    successMessage: "Bilan des reversements téléchargé",
    errorMessage: "Impossible d'exporter le bilan des reversements.",
  })

  const summaryQuery = useQuery({
    queryKey: ["subscriptions", "revenue", "summary", month],
    queryFn: () => getSubscriptionsRevenueSummary(month),
    // Changement de mois : on garde le mois précédent (atténué) au lieu de repasser par un état vide.
    placeholderData: keepPreviousData,
  })

  const historyQuery = useQuery({
    queryKey: ["subscriptions", "revenue", "history"],
    queryFn: () => getSubscriptionsRevenueHistory(12),
  })
  const monthSubscriptionsQuery = useQuery({
    queryKey: ["subscriptions", "revenue", "details", month],
    queryFn: () => getSubscriptionsRevenueDetails(month),
    // Changement de mois : on garde le mois précédent (atténué) au lieu de repasser par un état vide.
    placeholderData: keepPreviousData,
  })
  const paymentsQuery = useQuery({
    queryKey: ["subscriptions", "revenue", "payments", month],
    queryFn: () => getSubscriptionsRevenuePayments(month),
    // Changement de mois : on garde le mois précédent (atténué) au lieu de repasser par un état vide.
    placeholderData: keepPreviousData,
  })

  const commissionOverdueQuery = useQuery({
    queryKey: ["subscriptions", "revenue", "commission-overdue"],
    queryFn: getCommissionOverdueAlerts,
    staleTime: 5 * 60 * 1000,
  })

  // Vrai tant que les données affichées sont celles du mois précédent.
  const isMonthSwitching =
    summaryQuery.isPlaceholderData || monthSubscriptionsQuery.isPlaceholderData || paymentsQuery.isPlaceholderData
  const summary = summaryQuery.data
  const history = historyQuery.data ?? []
  const monthSubscriptions = monthSubscriptionsQuery.data ?? []
  const payments = paymentsQuery.data ?? []
  const monthSubscriptionsCollected = monthSubscriptions.reduce((sum, item) => sum + item.amount_fcfa, 0)
  const subscriptionsTotalPages = Math.max(1, Math.ceil(monthSubscriptions.length / TABLE_PAGE_SIZE))
  const paymentsTotalPages = Math.max(1, Math.ceil(payments.length / TABLE_PAGE_SIZE))
  const monthSubscriptionRows = useMemo(
    () =>
      monthSubscriptions.slice(
        (subscriptionsPage - 1) * TABLE_PAGE_SIZE,
        subscriptionsPage * TABLE_PAGE_SIZE
      ),
    [monthSubscriptions, subscriptionsPage]
  )
  const paymentRows = useMemo(
    () =>
      payments.slice(
        (paymentsPage - 1) * TABLE_PAGE_SIZE,
        paymentsPage * TABLE_PAGE_SIZE
      ),
    [payments, paymentsPage]
  )

  useEffect(() => {
    setSubscriptionsPage(1)
    setPaymentsPage(1)
  }, [month])

  useEffect(() => {
    setSubscriptionsPage((current) => Math.min(current, subscriptionsTotalPages))
  }, [subscriptionsTotalPages])

  useEffect(() => {
    setPaymentsPage((current) => Math.min(current, paymentsTotalPages))
  }, [paymentsTotalPages])

  const renderPagination = (
    totalItems: number,
    currentPage: number,
    totalPages: number,
    onPageChange: (updater: (page: number) => number) => void
  ) => {
    if (totalItems <= TABLE_PAGE_SIZE) return null

    const start = (currentPage - 1) * TABLE_PAGE_SIZE + 1
    const end = Math.min(currentPage * TABLE_PAGE_SIZE, totalItems)
    return (
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          Affichant {start}-{end} sur {totalItems} résultats
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={currentPage <= 1}
            onClick={() => onPageChange((page) => Math.max(1, page - 1))}
          >
            Précédent
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange((page) => Math.min(totalPages, page + 1))}
          >
            Suivant
          </Button>
        </div>
      </div>
    )
  }

  const today = toMonth(new Date())
  const canGoPrev = !schoolYear.bounds || month > schoolYear.bounds.minMonth
  const canGoNext = toMonth(new Date(Date.UTC(monthCursor.getUTCFullYear(), monthCursor.getUTCMonth() + 1, 1))) <= today

  return (
    <>
      <TourGuide
        steps={subscriptionRevenueTourSteps}
        run={tour.run}
        stepIndex={tour.stepIndex}
        onStepChange={tour.setStepIndex}
        onFinish={tour.markDone}
      />
    <PageLayout
      title="Revenus abonnements"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          
          <div className="flex items-center gap-1" data-tour="revenue-nav">
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={!canGoPrev}
              onClick={() => setMonthCursor((prev) => new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() - 1, 1)))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <MonthPicker
              value={month}
              onChange={(m) => {
                const [y, mo] = m.split("-").map(Number)
                setMonthCursor(new Date(Date.UTC(y, (mo ?? 1) - 1, 1)))
              }}
              months={schoolYear.monthsInYear}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={!canGoNext}
              onClick={() => setMonthCursor((prev) => new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() + 1, 1)))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <OfflineGuard>
            <Button type="button" variant="outline" data-tour="revenue-export" onClick={() => setExportOpen(true)}>
              Exporter bilan
            </Button>
          </OfflineGuard>
        </div>
      }
    >

      <SubscriptionsStatsCards month={month} />

      {(commissionOverdueQuery.data?.count ?? 0) > 0 ? (
        <OverdueReversalBanner overdueMonths={(commissionOverdueQuery.data?.months ?? []).map((m) => ({
          month: monthLabel(m.month),
          amount: m.remainingFcfa,
          dueDate: `${m.month}-15`,
          daysPastDue: 0,
        }))} />
      ) : null}

      {/* Audit T11 : états de chargement et d'erreur distincts d'un mois sans revenu. */}
      {summaryQuery.isError && !summary ? (
        <QueryErrorState
          title="Commission indisponible"
          message="Le récapitulatif du mois n'a pas pu être chargé."
          onRetry={() => void summaryQuery.refetch()}
          isRetrying={summaryQuery.isFetching}
        />
      ) : null}
      {summary ? (
        <section
          className={cn("space-y-3 rounded-lg border p-4", busyZoneClass(isMonthSwitching))}
          aria-busy={isMonthSwitching}
          data-tour="revenue-commission"
        >
          <div>
            <h2 className="text-sm font-semibold">Commission IvoirEdu</h2>
            <p className="text-sm text-muted-foreground">
              {Number(summary.commission_pct) === 0
                ? "Votre plan actuel ne prévoit aucune commission : aucun reversement à IvoirEdu."
                : `Commission de ${summary.commission_pct}% sur les revenus de ce mois (plan de l’école).`}
            </p>
          </div>

          {/* Le message nomme le mois affiché : jamais avec les montants du mois précédent. */}
          {!isMonthSwitching && summary.commission_remaining_fcfa > 0 && summary.total_collected_fcfa > 0 ? (
            <AlertBanner
              type="warning"
              title="Reversement en attente"
              message={`Il reste ${formatFcfa(summary.commission_remaining_fcfa)} à reverser à IvoirEdu pour ${monthLabel(month)}. Contactez IvoirEdu pour effectuer le versement.`}
            />
          ) : null}
        </section>
      ) : null}

      <Tabs defaultValue="subscriptions" className={cn("space-y-3", busyZoneClass(isMonthSwitching))} aria-busy={isMonthSwitching}>
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="subscriptions" data-tour="revenue-tab-subscriptions" className="min-h-12">Détail abonnements du mois ({monthSubscriptions.length})</TabsTrigger>
          <TabsTrigger value="payments" data-tour="revenue-tab-payments"  className="min-h-12">Historique des reversements du mois</TabsTrigger>
        </TabsList>
        <TabsContent value="subscriptions" className="rounded-lg border p-4">
          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md border p-3 text-sm">
              <p className="text-muted-foreground">Total abonnements</p>
              <p className="text-lg font-semibold">{monthSubscriptions.length}</p>
            </div>
            <div className="rounded-md border p-3 text-sm">
              <p className="text-muted-foreground">Total encaissé (détail)</p>
              <p className="text-lg font-semibold">{formatFcfa(monthSubscriptionsCollected)}</p>
            </div>
            <div className="rounded-md border p-3 text-sm">
              <p className="text-muted-foreground">Parents uniques</p>
              <p className="text-lg font-semibold">{new Set(monthSubscriptions.map((item) => item.parent_id)).size}</p>
            </div>
          </div>
          {monthSubscriptionsQuery.isLoading ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : monthSubscriptionsQuery.isError && !monthSubscriptionsQuery.data ? (
            <QueryErrorState
              title="Abonnements indisponibles"
              message="Les abonnements de ce mois n'ont pas pu être chargés."
              onRetry={() => void monthSubscriptionsQuery.refetch()}
              isRetrying={monthSubscriptionsQuery.isFetching}
            />
          ) : monthSubscriptions.length === 0 ? (
            <EmptyState title="Aucun abonnement" message="Aucun abonnement trouvé pour ce mois." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Parent</TableHead>
                  <TableHead>Téléphone</TableHead>
                  <TableHead>{studentLabels.plural}</TableHead>
	                  <TableHead>Date encaissement</TableHead>
                  <TableHead>Durée</TableHead>
                  <TableHead>Montant</TableHead>
                  <TableHead>Fin abonnement</TableHead>
	                  <TableHead>Moyen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
	                {monthSubscriptionRows.map((item) => (
	                  <TableRow key={item.payment_id}>
	                    <TableCell>{item.full_name}</TableCell>
	                    <TableCell>{item.phone}</TableCell>
	                    <TableCell>{item.students_count}</TableCell>
	                    <TableCell>{item.paid_at.slice(0, 10)}</TableCell>
	                    <TableCell>{item.duration_months} mois</TableCell>
	                    <TableCell>{formatFcfa(item.amount_fcfa)}</TableCell>
	                    <TableCell>{item.ends_at}</TableCell>
	                    <TableCell>{item.payment_method}</TableCell>
	                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {renderPagination(
            monthSubscriptions.length,
            subscriptionsPage,
            subscriptionsTotalPages,
            setSubscriptionsPage
          )}
        </TabsContent>
        <TabsContent value="payments" className="rounded-lg border p-4">
          <h2 className="mb-3 text-sm font-semibold">Historique des reversements du mois</h2>
          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-md border p-3 text-sm">
              <p className="text-muted-foreground">Nombre de reversements</p>
              <p className="text-lg font-semibold">{payments.length}</p>
            </div>
            <div className="rounded-md border p-3 text-sm">
              <p className="text-muted-foreground">Total reversé sur le mois</p>
              <p className="text-lg font-semibold">
                {formatFcfa(payments.reduce((acc, item) => acc + item.amount_fcfa, 0))}
              </p>
            </div>
          </div>
          {paymentsQuery.isLoading ? (
            <Skeleton className="h-24 w-full rounded-lg" />
          ) : paymentsQuery.isError && !paymentsQuery.data ? (
            <QueryErrorState
              title="Reversements indisponibles"
              message="Les reversements de ce mois n'ont pas pu être chargés."
              onRetry={() => void paymentsQuery.refetch()}
              isRetrying={paymentsQuery.isFetching}
            />
          ) : payments.length === 0 ? (
            <EmptyState title="Aucun reversement" message="Aucun reversement enregistré sur ce mois." />
          ) : (
            <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Montant</TableHead>
                <TableHead>Période</TableHead>
                <TableHead>Moyen</TableHead>
                <TableHead>Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paymentRows.map((item) => {
                return (
                  <TableRow key={item.id}>
                    <TableCell>{new Date(item.created_at).toLocaleString("fr-FR")}</TableCell>
                    <TableCell>{formatFcfa(item.amount_fcfa)}</TableCell>
                    <TableCell>{item.period_month}</TableCell>
                    <TableCell>{item.payment_method || "-"}</TableCell>
                    <TableCell>{item.notes || "-"}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
            </Table>
          )}
          {renderPagination(payments.length, paymentsPage, paymentsTotalPages, setPaymentsPage)}
        </TabsContent>
      </Tabs>

      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Exporter le bilan des reversements</DialogTitle>
            <DialogDescription>Sélectionnez la période d’export.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Du mois</Label>
              <MonthPicker value={exportFromMonth} onChange={setExportFromMonth} months={schoolYear.monthsInYear} />
            </div>
            <div className="space-y-1">
              <Label>Au mois</Label>
              <MonthPicker value={exportToMonth} onChange={setExportToMonth} months={schoolYear.monthsInYear} />
            </div>
          </div>
          <div className="flex min-h-12 items-center gap-3">
            <Checkbox id="revenue-export-chief-box" checked={exportChiefBox} onCheckedChange={(checked) => setExportChiefBox(checked === true)} />
            <Label htmlFor="revenue-export-chief-box" className="cursor-pointer">Ajouter le visa du chef de l’établissement</Label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setExportOpen(false)}>Annuler</Button>
            <Button
              type="button"
              disabled={revenueExport.isRunning}
              onClick={() => {
                setExportOpen(false)
                void revenueExport.launch(() =>
                  exportSubscriptionsRevenue({
                    periodFrom: exportFromMonth,
                    periodTo: exportToMonth,
                    includeChiefBox: exportChiefBox,
                  })
                )
              }}
            >
              {revenueExport.isRunning ? "Génération du PDF..." : "Exporter"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageLayout>
    </>
  )
}
