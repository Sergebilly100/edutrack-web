import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { BillingMonthStatus, SchoolBillingYearResponse } from "@/modules/admin/admin.api"
import { monthLabel } from "@/modules/admin/admin-year"
import { formatDate, formatFcfa } from "@/modules/admin/admin-school-detail.helpers"
import { BILLING_CYCLE_PER, planLabel } from "@/shared/lib/school-plan"
import { EmptyState, QueryErrorState } from "@/shared/components"

const STATUS_BADGES: Record<BillingMonthStatus, { label: string; className: string }> = {
  paid: { label: "Payé", className: "bg-green-100 text-green-700" },
  partial: { label: "Non soldé", className: "bg-amber-100 text-amber-900" },
  unpaid: { label: "Impayé", className: "bg-red-100 text-red-700" },
  future: { label: "À venir", className: "bg-muted text-muted-foreground" },
  "no-due": { label: "-", className: "bg-muted text-muted-foreground" },
}

const PROVIDER_LABELS: Record<string, string> = {
  mtn_momo: "MTN MoMo",
  orange_money: "Orange Money",
  manual: "Manuel",
}

type SchoolBillingYearPanelProps = {
  data: SchoolBillingYearResponse | undefined
  isLoading: boolean
  isError: boolean
  isRetrying: boolean
  onRetry: () => void
}

/**
 * Fiche école > Facturation : calendrier mois par mois, totaux, plans en vigueur et paiements
 * d'une année scolaire. Tous les montants viennent du serveur (règle unique du montant dû).
 */
export default function SchoolBillingYearPanel({ data, isLoading, isError, isRetrying, onRetry }: SchoolBillingYearPanelProps) {
  if (isLoading) {
    return (
      <Card className="shadow-sm" aria-busy="true">
        <CardContent className="space-y-3 pt-6">
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-48 w-full" />
        </CardContent>
      </Card>
    )
  }
  if (isError || !data) {
    return <QueryErrorState message="Impossible de charger la facturation de cette année." onRetry={onRetry} isRetrying={isRetrying} />
  }

  const { year, months, totals, plans, payments } = data
  const coveragePct = totals.expectedToDateFcfa > 0
    ? Math.min(100, Math.round((totals.coveredFcfa / totals.expectedToDateFcfa) * 100))
    : 0
  const elapsedMonths = months.filter((month) => !month.isFuture).length
  const hasBilling = totals.yearDueFcfa > 0 || payments.length > 0

  return (
    <>
      <Card className="shadow-sm">
        <CardHeader className="pb-4 border-none">
          <CardTitle className="text-base">Calendrier de paiement - {year.label}</CardTitle>
          <CardDescription>
            {months.length} mois, du {formatDate(year.startDate)} au {formatDate(year.endDate)} :{" "}
            <strong>{formatFcfa(totals.yearDueFcfa)} attendus sur l&apos;année.</strong>
            <span className="mt-1 block text-xs text-muted-foreground">
              Montant dû d&apos;un mois = équivalent mensuel du plan en vigueur ce mois-là. Un mois n&apos;est « Payé » que
              si son montant est entièrement couvert ; un paiement partiel reste non soldé.
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {plans.length > 0 ? (
            <div className="space-y-1 rounded-lg border bg-muted/30 p-3 text-sm">
              <p className="text-xs text-muted-foreground">
                {plans.length > 1 ? "Plans en vigueur pendant l'année" : "Plan en vigueur pendant l'année"}
              </p>
              <ul className="space-y-0.5">
                {plans.map((plan) => (
                  <li key={plan.effectiveFrom}>
                    <span className="font-medium">{planLabel(plan.smsMode)}</span>
                    {" · "}{formatFcfa(plan.amountFcfa)} {BILLING_CYCLE_PER[plan.billingCycle]}
                    {" "}({formatFcfa(plan.monthlyEquivalentFcfa)} / mois)
                    <span className="text-muted-foreground">
                      {" "}· depuis le {formatDate(plan.effectiveFrom)}
                      {plan.effectiveTo ? ` jusqu'au ${formatDate(plan.effectiveTo)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border bg-muted/30 p-3 text-sm">
              <p className="text-xs text-muted-foreground">Attendu à ce jour</p>
              <p className="font-semibold">{formatFcfa(totals.expectedToDateFcfa)}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{elapsedMonths} mois échus</p>
            </div>
            <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm">
              <p className="text-xs text-muted-foreground">Imputé (via périodes)</p>
              <p className="font-semibold text-green-700">{formatFcfa(totals.coveredFcfa)}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{coveragePct}% réglé</p>
            </div>
            <div className={`rounded-lg border p-3 text-sm ${totals.remainingToDateFcfa > 0 ? "border-red-300 bg-red-50" : "bg-muted/30"}`}>
              <p className="text-xs text-muted-foreground">Restant dû (mois échus)</p>
              <p className={`font-semibold ${totals.remainingToDateFcfa > 0 ? "text-red-700" : "text-green-700"}`}>
                {totals.remainingToDateFcfa > 0 ? formatFcfa(totals.remainingToDateFcfa) : "À jour"}
              </p>
              {totals.overdueMonths > 0 ? (
                <p className="mt-0.5 text-xs text-red-600">{totals.overdueMonths} mois non soldé{totals.overdueMonths > 1 ? "s" : ""}</p>
              ) : null}
            </div>
            <div className="rounded-lg border bg-muted/30 p-3 text-sm">
              <p className="text-xs text-muted-foreground">Encaissé sur l&apos;année</p>
              <p className="font-semibold">{formatFcfa(totals.collectedFcfa)}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Versements datés dans l&apos;année</p>
            </div>
          </div>

          {totals.expectedToDateFcfa > 0 ? (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Progression</span><span>{coveragePct}%</span>
              </div>
              <Progress value={coveragePct} aria-label="Part de l'attendu réglée" />
            </div>
          ) : null}

          {!hasBilling ? (
            <EmptyState
              title="Aucune facturation sur cette année"
              description="Aucun montant n'était dû et aucun versement n'a été reçu sur cette période."
              classNameRendu="py-6"
            />
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mois</TableHead>
                    <TableHead className="text-right">Attendu</TableHead>
                    <TableHead className="text-right">Imputé</TableHead>
                    <TableHead className="text-right">Reste</TableHead>
                    <TableHead>Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {months.map((month) => {
                    const badge = STATUS_BADGES[month.status]
                    return (
                      <TableRow key={month.month} className={month.isCurrent ? "bg-blue-50/50" : ""}>
                        <TableCell className="whitespace-nowrap text-sm font-medium capitalize">
                          {monthLabel(month.month)}
                          {month.isCurrent ? <span className="ml-1.5 text-xs font-normal normal-case text-brand-strong">(en cours)</span> : null}
                        </TableCell>
                        <TableCell className="text-right text-sm">{month.dueFcfa > 0 ? formatFcfa(month.dueFcfa) : "-"}</TableCell>
                        <TableCell className={`text-right text-sm font-medium ${month.coveredFcfa > 0 ? "text-green-700" : "text-muted-foreground"}`}>
                          {month.coveredFcfa > 0 ? formatFcfa(month.coveredFcfa) : month.isFuture ? "-" : "0 FCFA"}
                        </TableCell>
                        <TableCell className={`text-right text-sm ${month.remainingFcfa > 0 && !month.isFuture ? "font-medium text-red-600" : "text-muted-foreground"}`}>
                          {!month.isFuture && month.remainingFcfa > 0 ? formatFcfa(month.remainingFcfa) : "-"}
                        </TableCell>
                        <TableCell>
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>{badge.label}</span>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader className="pb-4 border-none">
          <CardTitle className="text-base">Versements de l&apos;année</CardTitle>
          <CardDescription>Versements reçus pendant l&apos;année ou rattachés à l&apos;un de ses mois.</CardDescription>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <EmptyState title="Aucun versement sur cette année" classNameRendu="py-6" />
          ) : (
            <>
              <div className="mt-2 overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date versement</TableHead>
                      <TableHead>Période couverte</TableHead>
                      <TableHead className="text-right">Montant</TableHead>
                      <TableHead>Mode</TableHead>
                      <TableHead>Référence</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="whitespace-nowrap">{formatDate(item.date)}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm capitalize">
                          {item.periodFrom && item.periodTo
                            ? `${monthLabel(item.periodFrom.slice(0, 7))} → ${monthLabel(item.periodTo.slice(0, 7))}`
                            : <span className="text-xs italic normal-case text-muted-foreground">Non rattaché</span>}
                        </TableCell>
                        <TableCell className="text-right font-medium">{formatFcfa(item.amountFcfa)}</TableCell>
                        <TableCell>{PROVIDER_LABELS[item.provider] ?? item.provider}</TableCell>
                        <TableCell className="text-muted-foreground">{item.reference ?? "-"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <p className="mt-2 text-right text-xs text-muted-foreground">
                {payments.length} versement(s) · {formatFcfa(payments.reduce((sum, item) => sum + item.amountFcfa, 0))}
                {payments.some((item) => !item.periodFrom) ? (
                  <span className="ml-2 text-amber-700">
                    · {payments.filter((item) => !item.periodFrom).length} sans période (non imputé au calendrier)
                  </span>
                ) : null}
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </>
  )
}
