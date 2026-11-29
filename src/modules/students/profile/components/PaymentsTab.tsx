import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Wallet } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  getStudentTuitionSchedule, listTuitionPlans, requestPaymentReceipt,
  type FinancialStatus, type TuitionScheduleStep,
} from "@/modules/finance/finance.api"
import { listClasses } from "@/modules/academic/academic.api"
import { SectionCard, TabSkeleton, ToneBadge, type Tone } from "@/modules/students/profile/components/profile-shared"
import {
  computeInstallments, formatShortDate, paymentMethodLabel, percent, todayIso, type InstallmentStatus,
} from "@/modules/students/profile/profile.helpers"
import { useYearPayments } from "@/modules/students/profile/profile.queries"
import { ChangeHistory } from "@/modules/finance/components/ChangeHistory"
import { EmptyState } from "@/shared/components/EmptyState"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { ShowAllButton } from "@/shared/components/ShowAllButton"
import { previewItems } from "@/shared/lib/preview-list"
import { usePdfExportJob } from "@/shared/hooks/usePdfExportJob"
import { formatFcfa } from "@/shared/utils/formatting"

/** Paiements affichés d'emblée (les plus récents). */
const PAYMENTS_PREVIEW_COUNT = 6

const INSTALLMENT_BADGE: Record<InstallmentStatus, { tone: Tone; label: string }> = {
  paid: { tone: "success", label: "Payé" },
  late: { tone: "danger", label: "En retard" },
  upcoming: { tone: "neutral", label: "À venir" },
}

/** Montants de l'année ; discountAmount null = remise inconnue (archives sans le détail) : Tarif et Remise sont alors masqués. */
export type PaymentsFinance = Pick<FinancialStatus, "totalDue" | "confirmedPaid" | "remainingDue"> & { discountAmount: number | null }

type PaymentsTabProps = {
  studentId: string
  classId: string | null
  schoolYearId: string
  schoolYearLabel: string
  finance: PaymentsFinance | undefined
  financeLoading: boolean
  financeError: boolean
  onRetryFinance: () => void
  /** Échéances : réservées à ceux qui peuvent consulter les plans de scolarité. */
  canViewTuition: boolean
}

/** Échéances du plan de la classe, ou de l'échéancier négocié s'il existe. */
function useInstallmentSource(input: { studentId: string; classId: string | null; schoolYearId: string; enabled: boolean }) {
  const scheduleQuery = useQuery({
    queryKey: ["students", input.studentId, "tuition-schedule", input.schoolYearId],
    queryFn: () => getStudentTuitionSchedule(input.studentId, input.schoolYearId),
    enabled: input.enabled,
  })
  const needsPlan = input.enabled && scheduleQuery.isSuccess && scheduleQuery.data.agreement === null
  const classesQuery = useQuery({
    queryKey: ["students", "profile", "classes", input.schoolYearId],
    queryFn: () => listClasses(input.schoolYearId),
    enabled: needsPlan,
    staleTime: 5 * 60_000,
  })
  const plansQuery = useQuery({
    queryKey: ["students", "profile", "tuition-plans", input.schoolYearId],
    queryFn: () => listTuitionPlans(input.schoolYearId),
    enabled: needsPlan,
    staleTime: 5 * 60_000,
  })

  const agreement = scheduleQuery.data?.agreement ?? null
  const levelId = classesQuery.data?.classes.find((item) => item.id === input.classId)?.level.id
  const plan = plansQuery.data?.find((item) => item.levelId === levelId)
  const steps: TuitionScheduleStep[] | null = agreement ? agreement.scheduleSteps : needsPlan ? (plan?.scheduleSteps ?? null) : null
  const isLoading = scheduleQuery.isLoading || (needsPlan && (classesQuery.isLoading || plansQuery.isLoading))
  const isError = scheduleQuery.isError
  return { schedule: scheduleQuery.data, agreement, steps, isLoading, isError, refetch: () => void scheduleQuery.refetch() }
}

const describeAgreement = (steps: readonly TuitionScheduleStep[]): string => {
  const amounts = steps.map((step, index) => Math.round((step.cumulativeAmountExpected - (steps[index - 1]?.cumulativeAmountExpected ?? 0)) * 100) / 100)
  const same = amounts.every((amount) => amount === amounts[0])
  return same && amounts.length > 0
    ? `${amounts.length} versement${amounts.length > 1 ? "s" : ""} de ${formatFcfa(amounts[0])}`
    : `${amounts.length} versement${amounts.length > 1 ? "s" : ""}`
}

export function PaymentsTab({ studentId, classId, schoolYearId, schoolYearLabel, finance, financeLoading, financeError, onRetryFinance, canViewTuition }: PaymentsTabProps) {
  const paymentsQuery = useYearPayments(studentId, schoolYearId, true)
  const [showAllPayments, setShowAllPayments] = useState(false)
  const source = useInstallmentSource({ studentId, classId, schoolYearId, enabled: canViewTuition })
  const receipt = usePdfExportJob({ fallbackFileName: "recu-paiement.pdf", startedMessage: "Le reçu est en cours de préparation.", successMessage: "Reçu téléchargé", errorMessage: "Impossible de générer le reçu." })

  const installments = useMemo(
    () => (source.steps && source.schedule
      ? computeInstallments({ steps: source.steps, confirmedPaid: source.schedule.confirmedPaid, tuitionDue: source.schedule.totalTuitionAmount, today: todayIso() })
      : []),
    [source.steps, source.schedule],
  )

  const nextInstallment = installments.find((installment) => installment.status === "upcoming")

  if (paymentsQuery.isLoading || financeLoading) return <TabSkeleton rows={4} />
  if (paymentsQuery.isError) return <QueryErrorState title="Paiements indisponibles" message={`Impossible de charger les paiements de ${schoolYearLabel}.`} onRetry={() => void paymentsQuery.refetch()} isRetrying={paymentsQuery.isFetching} />
  if (financeError || !finance) {
    return <QueryErrorState title="Compte de scolarité indisponible" message="Impossible de charger la situation financière de l’année." onRetry={onRetryFinance} />
  }

  const payments = [...(paymentsQuery.data ?? [])].sort((left, right) => right.paymentDate.localeCompare(left.paymentDate) || right.createdAt.localeCompare(left.createdAt))
  const { visible: visiblePayments, hiddenCount: hiddenPayments } = previewItems(payments, showAllPayments, PAYMENTS_PREVIEW_COUNT)
  const confirmedPayments = payments.filter((payment) => payment.status === "confirmed")
  const discount = finance.discountAmount ?? 0
  const hasDiscount = discount > 0
  const tariff = finance.totalDue + discount
  const ratio = percent(finance.confirmedPaid, finance.totalDue)

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard title={`Compte de scolarité · ${schoolYearLabel}`}>
          {hasDiscount || source.agreement ? (
            <div className="mb-3 flex flex-wrap gap-2">
              {hasDiscount ? <ToneBadge tone="info">Remise accordée : −{formatFcfa(discount)}</ToneBadge> : null}
              {source.agreement ? <ToneBadge tone="info">Échéancier négocié : {describeAgreement(source.agreement.scheduleSteps)}</ToneBadge> : null}
            </div>
          ) : null}
          <dl className="flex flex-wrap gap-x-6 gap-y-3">
            {hasDiscount ? <div><dt className="text-sm text-muted-foreground">Tarif</dt><dd className="whitespace-nowrap text-lg font-semibold tabular-nums">{formatFcfa(tariff)}</dd></div> : null}
            {hasDiscount ? <div><dt className="text-sm text-muted-foreground">Remise</dt><dd className="whitespace-nowrap text-lg font-semibold tabular-nums">−{formatFcfa(discount)}</dd></div> : null}
            <div><dt className="text-sm text-muted-foreground">Dû</dt><dd className="whitespace-nowrap text-lg font-semibold tabular-nums">{formatFcfa(finance.totalDue)}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Payé</dt><dd className="whitespace-nowrap text-lg font-semibold tabular-nums">{formatFcfa(finance.confirmedPaid)}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Reste sur l’année</dt><dd className="whitespace-nowrap text-lg font-semibold tabular-nums">{formatFcfa(finance.remainingDue)}</dd></div>
          </dl>
          <p className="mt-4 text-sm text-muted-foreground">{ratio} % de la scolarité payée</p>
          <Progress value={ratio} className="mt-1 h-2.5" aria-label={`Scolarité payée à ${ratio} %`} />
          {/* Remises et échéanciers négociés : qui les a décidés et quand (décision du 16/11). */}
          <ChangeHistory
            className="mt-4"
            subject={{ subject: "student", studentId, schoolYearId }}
            label={`Ajustements des frais · ${schoolYearLabel}`}
          />
        </SectionCard>

        {canViewTuition ? (
          <SectionCard
            title="Échéances"
            subtitle={source.agreement ? "Échéancier négocié pour cet élève : il remplace le plan de la classe." : "Plan de la classe"}
            actions={source.agreement ? <ToneBadge tone="info">Échéancier négocié</ToneBadge> : undefined}
          >
            {source.isLoading ? <TabSkeleton rows={2} /> : source.isError ? (
              <QueryErrorState title="Échéances indisponibles" message="Impossible de charger le plan de paiement." onRetry={source.refetch} />
            ) : installments.length === 0 ? (
              <EmptyState title="Aucune échéance définie" description="Le plan de scolarité de ce niveau n’a pas d’échéancier." classNameRendu="py-6" />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Versement</TableHead><TableHead>Date limite</TableHead><TableHead>Montant</TableHead><TableHead>Statut</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {installments.map((installment) => (
                      <TableRow key={installment.dueDate}>
                        <TableCell className="whitespace-nowrap">Versement {installment.index}</TableCell>
                        <TableCell className="whitespace-nowrap">{formatShortDate(installment.dueDate)}</TableCell>
                        <TableCell className="whitespace-nowrap tabular-nums">
                          {formatFcfa(installment.amount)}
                          {installment.status !== "paid" && installment.paid > 0 ? <span className="block text-xs text-muted-foreground">payé {formatFcfa(installment.paid)} · reste {formatFcfa(installment.amount - installment.paid)}</span> : null}
                        </TableCell>
                        <TableCell>
                          <ToneBadge tone={INSTALLMENT_BADGE[installment.status].tone} className="whitespace-nowrap">{INSTALLMENT_BADGE[installment.status].label}</ToneBadge>
                          {installment.status === "late" ? <span className="mt-0.5 block text-xs text-muted-foreground">depuis {installment.daysLate} j</span> : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {nextInstallment ? (
              <p className="mt-3 text-sm text-muted-foreground">Prochaine échéance : <strong className="text-foreground">{formatShortDate(nextInstallment.dueDate)}</strong> · {formatFcfa(nextInstallment.amount - nextInstallment.paid)}</p>
            ) : null}
          </SectionCard>
        ) : null}
      </div>

      <SectionCard title="Paiements reçus">
        {payments.length === 0 ? (
          <EmptyState icon={Wallet} title="Aucun paiement enregistré" description={`Aucun paiement n’a encore été reçu pour ${schoolYearLabel}.`} classNameRendu="py-8" />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Référence</TableHead><TableHead>Mode</TableHead><TableHead>Montant</TableHead><TableHead>Statut</TableHead><TableHead><span className="sr-only">Reçu</span></TableHead></TableRow></TableHeader>
              <TableBody>
                {visiblePayments.map((payment) => (
                  <TableRow key={payment.id} className={payment.status === "cancelled" ? "text-muted-foreground" : undefined}>
                    <TableCell className="whitespace-nowrap">{formatShortDate(payment.paymentDate)}</TableCell>
                    <TableCell>{payment.providerReference ?? payment.schoolReceiptReference ?? payment.receiptNumber}</TableCell>
                    <TableCell>{paymentMethodLabel(payment.method)}</TableCell>
                    <TableCell className="whitespace-nowrap font-semibold tabular-nums">{formatFcfa(payment.amount)}</TableCell>
                    <TableCell>
                      <ToneBadge tone={payment.status === "confirmed" ? "success" : "neutral"}>{payment.status === "confirmed" ? "Confirmé" : "Annulé"}</ToneBadge>
                      {payment.cancellationReason ? <span className="mt-0.5 block max-w-48 text-xs">Motif : {payment.cancellationReason}</span> : null}
                    </TableCell>
                    <TableCell>
                      {payment.status === "confirmed" ? (
                        <Button type="button" variant="link" className="min-h-11 px-1" disabled={receipt.isRunning} onClick={() => void receipt.launch(() => requestPaymentReceipt(payment.id))}>Reçu PDF</Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <ShowAllButton showAll={showAllPayments} hiddenCount={hiddenPayments} onToggle={() => setShowAllPayments((current) => !current)} className="mt-2" />
        {confirmedPayments.length > 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{confirmedPayments.length} paiement{confirmedPayments.length > 1 ? "s" : ""} confirmé{confirmedPayments.length > 1 ? "s" : ""} · <strong className="text-foreground">{formatFcfa(confirmedPayments.reduce((sum, payment) => sum + payment.amount, 0))}</strong></p>
        ) : null}
      </SectionCard>
    </div>
  )
}
